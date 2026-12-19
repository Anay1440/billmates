import type { GroupSummary, RecordSettlementInput } from "@billmates/schemas";
import { groupMemberSchema, groupSummarySchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { getActiveMemberUids } from "../common/members";
import { buildPeopleMapsFromMembers, type ExpenseSource } from "../common/operationsShared";
import { resolvePersonInMap, type LedgerPerson } from "../common/helpers";

export function resolveSettlementParties({
  args,
  input,
  groupSnap,
  membersSnap,
  actorDisplayName,
  standaloneIds,
  standaloneProfSnaps,
  standaloneGuestSnaps,
}: {
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource };
  input: RecordSettlementInput;
  groupSnap: FirebaseFirestore.DocumentSnapshot | null;
  membersSnap: FirebaseFirestore.QuerySnapshot | null;
  actorDisplayName: string;
  standaloneIds: string[];
  standaloneProfSnaps: FirebaseFirestore.DocumentSnapshot[];
  standaloneGuestSnaps: FirebaseFirestore.DocumentSnapshot[];
}) {
  const peopleByPersonId = new Map<string, LedgerPerson>();
  const peopleByUid = new Map<string, LedgerPerson>();
  let group: GroupSummary | null = null;
  let activeMemberUids: string[] = [args.actorUid];

  if (input.scopeType === "group") {
    if (!groupSnap?.exists || !membersSnap) {
      throw new HttpsError("not-found", "Group not found.");
    }
    group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    activeMemberUids = getActiveMemberUids(group);
    if (!activeMemberUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "You are no longer an active member of this group.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    const parsedMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const maps = buildPeopleMapsFromMembers(parsedMembers);
    maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
    maps.peopleByUid.forEach((v, k) => peopleByUid.set(k, v));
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
      const ps = standaloneProfSnaps[i]!;
      const gs = standaloneGuestSnaps[i]!;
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
          throw new HttpsError(
            "permission-denied",
            "You can only settle with guests you created or claimed.",
          );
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
  }

  const fromPerson = resolvePersonInMap(peopleByPersonId, peopleByUid, input.fromPersonId);
  const toPerson = resolvePersonInMap(peopleByPersonId, peopleByUid, input.toPersonId);
  if (!fromPerson || !toPerson) {
    throw new HttpsError("invalid-argument", "Both repayment participants must belong to this ledger.");
  }
  if (fromPerson.personId === toPerson.personId) {
    throw new HttpsError("invalid-argument", "Payer and recipient must be different people.");
  }

  // Reject a third member attempting to record a repayment between two other people.
  if (fromPerson.uid !== args.actorUid && toPerson.uid !== args.actorUid) {
    throw new HttpsError("permission-denied", "Only the payer or recipient can record a repayment.");
  }
  return { group, activeMemberUids, peopleByPersonId, peopleByUid, fromPerson, toPerson };
}
