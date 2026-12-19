import { type CurrencyCode } from "@billmates/core";
import type { CreateScheduleInput, GroupSummary } from "@billmates/schemas";
import { groupMemberSchema, groupSummarySchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { computeExpenseFromSpec, type LedgerPerson } from "../common/helpers";
import { type ExpenseSource } from "../ledger/operations";

export function resolveScheduleParticipants({
  args,
  input,
  groupSnap,
  membersSnap,
  actorDisplayName,
  standaloneIds,
  profSnaps,
  guestSnaps,
  userData,
}: {
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource };
  input: CreateScheduleInput;
  groupSnap: FirebaseFirestore.DocumentSnapshot | null;
  membersSnap: FirebaseFirestore.QuerySnapshot | null;
  actorDisplayName: string;
  standaloneIds: string[];
  profSnaps: FirebaseFirestore.DocumentSnapshot[];
  guestSnaps: FirebaseFirestore.DocumentSnapshot[];
  userData: Record<string, unknown>;
}) {
  const peopleByPersonId = new Map<string, LedgerPerson>();
  const peopleByUid = new Map<string, LedgerPerson>();
  let group: GroupSummary | null = null;
  let activeMemberUids: string[] = [args.actorUid];
  let actorPersonId = args.actorUid;
  let scopeId = `personal_${args.actorUid}`;

  if (input.scopeType === "group") {
    if (!groupSnap?.exists || !membersSnap) {
      throw new HttpsError("not-found", "Group not found.");
    }
    group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    activeMemberUids = group.activeMemberUids ?? group.memberUids;
    if (!activeMemberUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "You are not an active member of this group.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    scopeId = group.groupId;
    for (const mDoc of membersSnap.docs) {
      const m = groupMemberSchema.parse(mDoc.data());
      const p: LedgerPerson = {
        personId: m.personId,
        uid: m.uid,
        displayName: m.displayName,
        status: m.status,
      };
      peopleByPersonId.set(p.personId, p);
      if (m.uid) peopleByUid.set(m.uid, p);
    }
    actorPersonId = peopleByUid.get(args.actorUid)?.personId ?? args.actorUid;
  } else if (input.scopeType === "personal") {
    const self: LedgerPerson = {
      personId: args.actorUid,
      uid: args.actorUid,
      displayName: actorDisplayName,
      status: "active",
    };
    peopleByPersonId.set(args.actorUid, self);
    peopleByUid.set(args.actorUid, self);
  } else {
    const self: LedgerPerson = {
      personId: args.actorUid,
      uid: args.actorUid,
      displayName: actorDisplayName,
      status: "active",
    };
    peopleByPersonId.set(args.actorUid, self);
    peopleByUid.set(args.actorUid, self);

    for (let i = 0; i < standaloneIds.length; i += 1) {
      const id = standaloneIds[i]!;
      const ps = profSnaps[i]!;
      const gs = guestSnaps[i]!;
      if (ps.exists) {
        const pData = ps.data() as Record<string, unknown>;
        const person: LedgerPerson = {
          personId: ps.id,
          uid: ps.id,
          displayName: String(pData.displayName ?? "Member"),
          status: "active",
        };
        peopleByPersonId.set(person.personId, person);
        peopleByUid.set(person.personId, person);
      } else if (gs.exists) {
        const gData = gs.data() as Record<string, unknown>;
        const claimedUid = typeof gData.claimedByUid === "string" ? gData.claimedByUid : null;
        if (gData.createdBy !== args.actorUid && claimedUid !== args.actorUid) {
          throw new HttpsError("permission-denied", "You can only include guests you created or claimed.");
        }
        const person: LedgerPerson = {
          personId: gs.id,
          uid: claimedUid,
          displayName: String(gData.displayName ?? "Guest"),
          status: "active",
        };
        peopleByPersonId.set(person.personId, person);
        if (claimedUid) peopleByUid.set(claimedUid, person);
      } else {
        throw new HttpsError("not-found", `Participant ${id} could not be found.`);
      }
    }
    scopeId = "standalone_pending";
  }

  const currency = (input.currency ?? group?.defaultCurrency ?? userData.defaultCurrency) as
    CurrencyCode | undefined;
  if (!currency) {
    throw new HttpsError("failed-precondition", "Specify a currency for this recurring expense.");
  }

  const computed = computeExpenseFromSpec({
    spec:
      input.scopeType === "personal"
        ? {
            splitMethod: "equal",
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
          },
    defaultPayerPersonId: actorPersonId,
    peopleByPersonId,
    peopleByUid,
    requireActiveStatus: input.scopeType === "group",
  });

  if (input.scopeType === "standalone") {
    if (!computed.participantIds.includes(actorPersonId))
      throw new HttpsError("invalid-argument", "You must participate in a standalone schedule.");
    if (computed.participantIds.length < 2) {
      throw new HttpsError(
        "invalid-argument",
        "Standalone recurring expenses require at least one other person.",
      );
    }
    scopeId = `standalone_${[...computed.participantIds].sort().join("__")}`;
  }

  const authorizedUids =
    input.scopeType === "group"
      ? activeMemberUids
      : input.scopeType === "personal"
        ? [args.actorUid]
        : Array.from(
            new Set(
              computed.participantIds
                .map((pid) => peopleByPersonId.get(pid)?.uid)
                .filter((u): u is string => typeof u === "string"),
            ),
          );
  if (!authorizedUids.includes(args.actorUid)) {
    authorizedUids.push(args.actorUid);
  }

  return {
    peopleByPersonId,
    peopleByUid,
    group,
    activeMemberUids,
    actorPersonId,
    scopeId,
    currency,
    computed,
    authorizedUids,
  };
}
