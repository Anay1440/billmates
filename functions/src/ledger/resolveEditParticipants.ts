import { loadStandalonePeople } from "../common/standalonePeople";
import type { EditExpenseInput, ExpenseRecord, GroupSummary } from "@billmates/schemas";
import { groupMemberSchema, groupSummarySchema } from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import {
  buildPeopleMapsFromMembers,
  collectRawParticipantIds,
  type ExpenseSource,
} from "../common/operationsShared";
import { resolvePersonInMap, type LedgerPerson } from "../common/helpers";

export async function resolveEditParticipants({
  args,
  existing,
  tx,
  actorDisplayName,
  claimedGuestIds,
  input,
}: {
  args: { actorUid: string; rawInput: unknown; source: ExpenseSource };
  existing: ExpenseRecord;
  tx: FirebaseFirestore.Transaction;
  actorDisplayName: string;
  claimedGuestIds: string[];
  input: EditExpenseInput;
}) {
  let group: GroupSummary | null = null;
  let activeMemberUids: string[] = [args.actorUid];
  let actorPersonId = args.actorUid;
  const peopleByPersonId = new Map<string, LedgerPerson>();
  const peopleByUid = new Map<string, LedgerPerson>();

  if (existing.scopeType === "group" && existing.groupId) {
    const groupRef = db.collection("groups").doc(existing.groupId);
    const [groupSnap, membersSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(groupRef.collection("members")),
    ]);
    if (!groupSnap.exists) {
      throw new HttpsError("not-found", "Group not found.");
    }
    group = groupSummarySchema.parse({
      ...groupSnap.data(),
      groupId: groupSnap.id,
    });
    activeMemberUids = getActiveMemberUids(group);
    if (!activeMemberUids.includes(args.actorUid)) {
      throw new HttpsError("permission-denied", "Only active group members can edit group expenses.");
    }
    if (group.archived) {
      throw new HttpsError("failed-precondition", "This group is archived and read-only.");
    }
    const parsedMembers = membersSnap.docs.map((d) => groupMemberSchema.parse(d.data()));
    const maps = buildPeopleMapsFromMembers(parsedMembers);
    maps.peopleByPersonId.forEach((v, k) => peopleByPersonId.set(k, v));
    maps.peopleByUid.forEach((v, k) => peopleByUid.set(k, v));
    actorPersonId = peopleByUid.get(args.actorUid)?.personId ?? args.actorUid;
  } else if (existing.scopeType === "personal") {
    if (existing.createdBy !== args.actorUid) {
      throw new HttpsError("permission-denied", "Only the owner can edit a personal expense.");
    }
    const self: LedgerPerson = {
      personId: args.actorUid,
      uid: args.actorUid,
      displayName: actorDisplayName,
      status: "active",
    };
    peopleByPersonId.set(args.actorUid, self);
    peopleByUid.set(args.actorUid, self);
  } else {
    // Standalone: any involved participant can edit.
    const involved =
      existing.authorizedUids.includes(args.actorUid) ||
      existing.participantIds.some((pid) => pid === args.actorUid || claimedGuestIds.includes(pid));
    if (!involved) {
      throw new HttpsError("permission-denied", "Only participants in a standalone expense can edit it.");
    }
    await loadStandalonePeople(tx, peopleByPersonId, existing.participants);
    for (const person of peopleByPersonId.values()) {
      if (person.uid) peopleByUid.set(person.uid, person);
      if (person.uid === args.actorUid) actorPersonId = person.personId;
    }
    // Also allow extra registered profiles/guests referenced in updated split.
    const extraIds = collectRawParticipantIds(input).filter(
      (id) => !resolvePersonInMap(peopleByPersonId, peopleByUid, id),
    );
    if (extraIds.length > 0) {
      const [profSnaps, guestSnaps] = await Promise.all([
        Promise.all(extraIds.map((id) => tx.get(db.collection("profiles").doc(id)))),
        Promise.all(extraIds.map((id) => tx.get(db.collection("guests").doc(id)))),
      ]);
      for (let i = 0; i < extraIds.length; i += 1) {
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
          if (gData.createdBy !== args.actorUid && claimedUid !== args.actorUid)
            throw new HttpsError("permission-denied", "You can only add guests you created or claimed.");
          const person: LedgerPerson = {
            personId: gs.id,
            uid: claimedUid,
            displayName: String(gData.displayName ?? "Guest"),
            status: "active",
          };
          peopleByPersonId.set(person.personId, person);
          if (claimedUid) peopleByUid.set(claimedUid, person);
        }
      }
    }
  }
  return { group, activeMemberUids, actorPersonId, peopleByPersonId, peopleByUid };
}
