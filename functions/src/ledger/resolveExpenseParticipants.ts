import { canonicalPairKey, type CurrencyCode } from "@billmates/core";
import type { CreateExpenseInput, GroupSummary } from "@billmates/schemas";
import { groupMemberSchema, groupSummarySchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers } from "../common/operationsShared";
import { computeExpenseFromSpec, type LedgerPerson } from "../common/helpers";

export async function resolveExpenseParticipants({
  groupRef,
  tx,
  standaloneRawIds,
  actorUid,
  input,
  groupSnap,
  actorDisplayName,
  userData,
}: {
  groupRef: FirebaseFirestore.DocumentReference | null;
  tx: FirebaseFirestore.Transaction;
  standaloneRawIds: string[];
  actorUid: string;
  input: CreateExpenseInput;
  groupSnap: FirebaseFirestore.DocumentSnapshot | null;
  actorDisplayName: string;
  userData: Record<string, unknown>;
}) {
  const [membersSnap, standaloneProfileSnaps, standaloneGuestSnaps] = await Promise.all([
    groupRef ? tx.get(groupRef.collection("members")) : Promise.resolve(null),
    standaloneRawIds.length > 0
      ? Promise.all(standaloneRawIds.map((id) => tx.get(db.collection("profiles").doc(id))))
      : Promise.resolve([]),
    standaloneRawIds.length > 0
      ? Promise.all(standaloneRawIds.map((id) => tx.get(db.collection("guests").doc(id))))
      : Promise.resolve([]),
  ]);

  let scopeId: string;
  let group: GroupSummary | null = null;
  let activeMemberUids: string[] = [actorUid];
  let actorPersonId = actorUid;
  const peopleByPersonId = new Map<string, LedgerPerson>();
  const peopleByUid = new Map<string, LedgerPerson>();

  if (input.scopeType === "group") {
    if (!groupSnap?.exists || !membersSnap) {
      throw new HttpsError("not-found", "Group not found.");
    }
    group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    activeMemberUids = getActiveMemberUids(group);
    if (!activeMemberUids.includes(actorUid)) {
      throw new HttpsError("permission-denied", "You are not an active member of this group.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    scopeId = group.groupId;
    const parsedMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const maps = buildPeopleMapsFromMembers(parsedMembers);
    maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
    maps.peopleByUid.forEach((v, k) => peopleByUid.set(k, v));
    const actorMember = peopleByUid.get(actorUid);
    if (!actorMember || actorMember.status !== "active") {
      throw new HttpsError("permission-denied", "You are not an active member of this group.");
    }
    actorPersonId = actorMember.personId;
  } else if (input.scopeType === "personal") {
    scopeId = `personal_${actorUid}`;
    const selfPerson: LedgerPerson = {
      personId: actorUid,
      uid: actorUid,
      displayName: actorDisplayName,
      status: "active",
    };
    peopleByPersonId.set(actorUid, selfPerson);
    peopleByUid.set(actorUid, selfPerson);
  } else {
    const selfPerson: LedgerPerson = {
      personId: actorUid,
      uid: actorUid,
      displayName: actorDisplayName,
      status: "active",
    };
    peopleByPersonId.set(actorUid, selfPerson);
    peopleByUid.set(actorUid, selfPerson);

    for (let i = 0; i < standaloneRawIds.length; i += 1) {
      const id = standaloneRawIds[i]!;
      const profSnap = standaloneProfileSnaps[i]!;
      const guestSnap = standaloneGuestSnaps[i]!;
      if (profSnap.exists) {
        const pData = profSnap.data() as Record<string, unknown>;
        const person: LedgerPerson = {
          personId: profSnap.id,
          uid: profSnap.id,
          displayName: String(pData.displayName ?? "Member"),
          status: "active",
        };
        peopleByPersonId.set(person.personId, person);
        peopleByUid.set(person.personId, person);
      } else if (guestSnap.exists) {
        const gData = guestSnap.data() as Record<string, unknown>;
        const claimedUid = typeof gData.claimedByUid === "string" ? gData.claimedByUid : null;
        if (gData.createdBy !== actorUid && claimedUid !== actorUid) {
          throw new HttpsError("permission-denied", "You can only include guests you created or claimed.");
        }
        const person: LedgerPerson = {
          personId: guestSnap.id,
          uid: claimedUid,
          displayName: String(gData.displayName ?? "Guest"),
          status: "active",
        };
        peopleByPersonId.set(person.personId, person);
        if (claimedUid) {
          peopleByUid.set(claimedUid, person);
        }
      } else {
        throw new HttpsError("not-found", `Participant ${id} could not be found.`);
      }
    }
    scopeId = "standalone_pending";
  }

  const currency = (input.currency ?? group?.defaultCurrency ?? userData.defaultCurrency) as
    CurrencyCode | undefined;
  if (!currency) {
    throw new HttpsError("failed-precondition", "Specify a currency for this expense.");
  }

  const splitSpec =
    input.scopeType === "personal"
      ? {
          splitMethod: "equal" as const,
          amountMinor: input.amountMinor,
          payerId: actorPersonId,
          participantIds: [actorPersonId],
        }
      : {
          splitMethod: input.splitMethod,
          amountMinor: input.amountMinor,
          payerId: input.payerId,
          contributions: input.contributions,
          participantIds: input.participantIds,
          exactShares: input.exactShares,
          percentageShares: input.percentageShares,
          weightedShares: input.weightedShares,
          itemized: input.itemized,
        };

  const computed = computeExpenseFromSpec({
    spec: splitSpec,
    defaultPayerPersonId: actorPersonId,
    peopleByPersonId,
    peopleByUid,
    requireActiveStatus: input.scopeType === "group",
  });

  if (input.scopeType === "standalone") {
    if (!computed.participantIds.includes(actorPersonId)) {
      throw new HttpsError("invalid-argument", "You must participate in a standalone expense you record.");
    }
    if (computed.participantIds.length < 2) {
      throw new HttpsError(
        "invalid-argument",
        "Standalone expenses require at least one other person. Use personal scope for solo expenses.",
      );
    }
    if (computed.participantIds.length === 2) {
      const { pairKey } = canonicalPairKey(computed.participantIds[0]!, computed.participantIds[1]!);
      scopeId = `standalone_${pairKey}`;
    } else {
      scopeId = `standalone_${[...computed.participantIds].sort().join("__")}`;
    }
  }

  const authorizedUids =
    input.scopeType === "group"
      ? activeMemberUids
      : input.scopeType === "personal"
        ? [actorUid]
        : Array.from(
            new Set(
              computed.participantIds
                .map((pid) => peopleByPersonId.get(pid)?.uid)
                .filter((u): u is string => typeof u === "string"),
            ),
          );
  if (!authorizedUids.includes(actorUid)) {
    authorizedUids.push(actorUid);
  }
  return {
    scopeId,
    group,
    activeMemberUids,
    actorPersonId,
    peopleByPersonId,
    currency,
    computed,
    authorizedUids,
  };
}
