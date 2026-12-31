import { logLedgerChange } from "../common/ledgerChanges";
import {
  claimInvitationInputSchema,
  claimInvitationResultSchema,
  groupMemberSchema,
  groupSummarySchema,
  guestRecordSchema,
  type ClaimInvitationResult,
} from "@billmates/schemas";
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput } from "../common/auth";
import { runNotifyingTransaction } from "../common/notify";
import { claimFriendInvitation } from "./claimFriendInvitation";
export * from "./createInvitations";
export { executeRemoveGuest } from "./removeGuest";

export async function executeClaimInvitation(args: {
  actorUid: string;
  actorEmail: string | null;
  rawInput: unknown;
}): Promise<ClaimInvitationResult> {
  const input = parseInput(claimInvitationInputSchema, args.rawInput);
  const now = new Date().toISOString();

  return runNotifyingTransaction(async (tx, notify) => {
    const inviteRef = db.collection("invitations").doc(input.inviteId);
    const userRef = db.collection("users").doc(args.actorUid);

    const [inviteSnap, userSnap] = await Promise.all([tx.get(inviteRef), tx.get(userRef)]);

    if (!inviteSnap.exists) {
      throw new HttpsError("not-found", "Invitation not found.");
    }
    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before claiming an invitation.");
    }
    assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

    const invite = inviteSnap.data() as Record<string, unknown>;
    if (invite.status === "revoked") {
      throw new HttpsError("failed-precondition", "This invitation has been revoked.");
    }

    const userData = userSnap.data() as Record<string, unknown>;

    if (invite.kind === "friend") {
      return await claimFriendInvitation({ invite, args, tx, input, now, notify });
    }

    // Guest claim invitation: verify matching verified email strictly before reading/exposing history.
    const invitedEmailLower = typeof invite.invitedEmailLower === "string" ? invite.invitedEmailLower : null;
    const actorEmailLower = args.actorEmail?.trim().toLowerCase() ?? null;
    if (!actorEmailLower || !invitedEmailLower || actorEmailLower !== invitedEmailLower) {
      throw new HttpsError(
        "permission-denied",
        "Sign in with the verified email address specified on this guest invitation.",
      );
    }

    if (invite.status === "claimed") {
      if (invite.claimedByUid === args.actorUid) {
        return claimInvitationResultSchema.parse({
          inviteId: input.inviteId,
          kind: "guest_claim",
          guestId: String(invite.guestId),
          friendship: null,
          alreadyClaimed: true,
          message: "You have already claimed this guest history.",
        });
      }
      throw new HttpsError(
        "already-exists",
        "This guest invitation has already been claimed by another account.",
      );
    }

    const guestId = String(invite.guestId);
    const guestRef = db.collection("guests").doc(guestId);
    const guestSnap = await tx.get(guestRef);
    if (!guestSnap.exists) {
      throw new HttpsError("not-found", "Guest record not found.");
    }
    const guest = guestRecordSchema.parse(guestSnap.data());
    if (guest.claimedByUid && guest.claimedByUid !== args.actorUid) {
      throw new HttpsError(
        "already-exists",
        "This guest history has already been claimed by another account.",
      );
    }

    const groupIds = Array.from(
      new Set([...guest.groupIds, ...(typeof invite.groupId === "string" ? [invite.groupId] : [])]),
    );

    const groupSnaps = await Promise.all(groupIds.map((gid) => tx.get(db.collection("groups").doc(gid))));
    const memberSnaps = await Promise.all(
      groupIds.map((gid) => tx.get(db.collection("groups").doc(gid).collection("members").doc(guestId))),
    );
    const expensesSnap = await tx.get(
      db.collection("expenses").where("participantIds", "array-contains", guestId),
    );
    const settlementsFromSnap = await tx.get(
      db.collection("settlements").where("fromPersonId", "==", guestId),
    );
    const settlementsToSnap = await tx.get(db.collection("settlements").where("toPersonId", "==", guestId));
    const balancesSnap = await tx.get(db.collection("balances").where("personId", "==", guestId));
    const pairLowSnap = await tx.get(db.collection("pairBalances").where("personLow", "==", guestId));
    const pairHighSnap = await tx.get(db.collection("pairBalances").where("personHigh", "==", guestId));

    const revisionSnaps = await Promise.all(
      expensesSnap.docs.map((expDoc) => tx.get(expDoc.ref.collection("revisions"))),
    );
    const commentSnaps = await Promise.all(
      expensesSnap.docs.map((expDoc) => tx.get(expDoc.ref.collection("comments"))),
    );
    const attachmentSnaps = await Promise.all(
      expensesSnap.docs.map((expDoc) => tx.get(expDoc.ref.collection("attachments"))),
    );
    const schedulesSnap = await tx.get(
      db.collection("recurringExpenses").where("participantIds", "array-contains", guestId),
    );

    // Only the new claim is an event. Never replay the guest's ledger into the inbox.
    const claim = {
      actorUid: args.actorUid,
      kind: "guest_claimed" as const,
      title: "Guest history claimed",
      relatedId: guestId,
      nowIso: now,
    };
    if (!groupIds.length) {
      await notify({
        ...claim,
        recipientUids: [String(invite.createdBy)],
        body: `${guest.displayName} claimed your guest invitation.`,
        scopeId: null,
      });
    }
    for (const [index, snap] of groupSnaps.entries()) {
      if (!snap.exists || !memberSnaps[index]?.exists) continue;
      const group = groupSummarySchema.parse({ ...snap.data(), groupId: snap.id });
      await notify({
        ...claim,
        recipientUids: group.activeMemberUids ?? group.memberUids,
        body: `${guest.displayName} claimed their guest history in ${group.name}.`,
        scopeId: group.groupId,
      });
    }
    for (let i = 0; i < groupIds.length; i += 1) {
      const gSnap = groupSnaps[i]!;
      const mSnap = memberSnaps[i]!;
      if (!gSnap.exists) continue;
      const group = groupSummarySchema.parse({
        ...gSnap.data(),
        groupId: gSnap.id,
      });
      if (group.archived) {
        throw new HttpsError(
          "failed-precondition",
          `Group "${group.name}" is archived and cannot be updated until unarchived.`,
        );
      }
      if (group.memberUids.includes(args.actorUid) || group.dismissedMemberUids?.includes(args.actorUid)) {
        throw new HttpsError("already-exists", `Your account is already a member of "${group.name}".`);
      }
      if (mSnap.exists) {
        const member = groupMemberSchema.parse(mSnap.data());
        const updatedMember = groupMemberSchema.parse({
          ...member,
          kind: "user",
          uid: args.actorUid,
          username: String(userData.username ?? ""),
          displayName: String(userData.displayName ?? member.displayName),
        });
        tx.set(mSnap.ref, updatedMember);
        const activeUids = group.activeMemberUids ?? group.memberUids;
        tx.update(gSnap.ref, {
          memberUids: FieldValue.arrayUnion(args.actorUid),
          ...(member.status === "active"
            ? { activeMemberUids: Array.from(new Set([...activeUids, args.actorUid])) }
            : {}),
          updatedAt: now,
        });
      }
    }

    const touched = new Set<string>();
    // Grant access in-place on existing ledger entries without copying or notifying.
    for (const expDoc of expensesSnap.docs) {
      logLedgerChange(tx, { ...expDoc.data(), authorizedUids: [...expDoc.get("authorizedUids"), args.actorUid] }, [], touched);
      tx.update(expDoc.ref, {
        authorizedUids: FieldValue.arrayUnion(args.actorUid),
      });
    }
    for (const revSnap of revisionSnaps) {
      for (const revDoc of revSnap.docs) {
        tx.update(revDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(args.actorUid),
        });
      }
    }
    for (const cSnap of commentSnaps) {
      for (const cDoc of cSnap.docs) {
        tx.update(cDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(args.actorUid),
        });
      }
    }
    for (const aSnap of attachmentSnaps) {
      for (const aDoc of aSnap.docs) {
        tx.update(aDoc.ref, {
          authorizedUids: FieldValue.arrayUnion(args.actorUid),
        });
      }
    }
    for (const schedDoc of schedulesSnap.docs) {
      tx.update(schedDoc.ref, {
        authorizedUids: FieldValue.arrayUnion(args.actorUid),
      });
    }
    const seenSettlementIds = new Set<string>();
    for (const setDoc of [...settlementsFromSnap.docs, ...settlementsToSnap.docs]) {
      if (seenSettlementIds.has(setDoc.id)) continue;
      seenSettlementIds.add(setDoc.id);
      logLedgerChange(tx, { ...setDoc.data(), authorizedUids: [...setDoc.get("authorizedUids"), args.actorUid] }, [], touched);
      tx.update(setDoc.ref, {
        authorizedUids: FieldValue.arrayUnion(args.actorUid),
      });
    }
    for (const balDoc of balancesSnap.docs) {
      tx.update(balDoc.ref, {
        uid: args.actorUid,
        authorizedUids: FieldValue.arrayUnion(args.actorUid),
      });
    }
    const seenPairIds = new Set<string>();
    for (const pairDoc of [...pairLowSnap.docs, ...pairHighSnap.docs]) {
      if (seenPairIds.has(pairDoc.id)) continue;
      seenPairIds.add(pairDoc.id);
      tx.update(pairDoc.ref, {
        authorizedUids: FieldValue.arrayUnion(args.actorUid),
      });
    }

    tx.update(inviteRef, {
      status: "claimed",
      claimedByUid: args.actorUid,
      claimedAt: now,
    });
    tx.update(guestRef, {
      claimedByUid: args.actorUid,
      claimedAt: now,
      updatedAt: now,
    });
    tx.update(userRef, {
      claimedGuestIds: FieldValue.arrayUnion(guestId),
      guestClaimedAt: now,
      updatedAt: now,
    });

    return claimInvitationResultSchema.parse({
      inviteId: input.inviteId,
      kind: "guest_claim",
      guestId,
      friendship: null,
      alreadyClaimed: false,
      message: `Claimed guest history for ${guest.displayName}.`,
    });
  });
}
