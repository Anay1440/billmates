import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import type { LedgerPerson } from "./expenseMath";

// A claimed guest keeps the original person ID. Resolve its current owner before rebuilding access.
export async function loadStandalonePeople(
  tx: FirebaseFirestore.Transaction,
  people: Map<string, LedgerPerson>,
  participants: readonly { personId: string; displayName: string }[],
) {
  const missing = participants.filter((p) => !people.has(p.personId));
  const guestRefs = missing
    .filter((p) => p.personId.startsWith("guest_"))
    .map((p) => db.collection("guests").doc(p.personId));
  const guests = guestRefs.length ? await tx.getAll(...guestRefs) : [];
  const owners = new Map(guests.map((g) => [g.id, g.get("claimedByUid")]));
  for (const { personId, displayName } of missing) {
    const owner = personId.startsWith("guest_") ? owners.get(personId) : personId;
    const uid = typeof owner === "string" && !personId.startsWith("deleted_") ? owner : null;
    people.set(personId, { personId, displayName, uid, status: "active" });
  }
}

export function standaloneAccess(ids: readonly string[], people: ReadonlyMap<string, LedgerPerson>) {
  return {
    scopeId: "standalone_" + [...ids].sort().join("__"),
    authorizedUids: [...new Set(ids.flatMap((id) => people.get(id)?.uid ?? []))],
  };
}

/**
 * Enforce standalone participant and payer invariants so multi-friend expenses
 * outside a group only ever create bilateral debts directly with the actor.
 */
export function assertStandalonePayerRule(args: {
  actorPersonId: string;
  participantIds: readonly string[];
  participants: readonly { personId: string; paidMinor: number }[];
}) {
  const { actorPersonId, participantIds, participants } = args;
  if (!participantIds.includes(actorPersonId)) {
    throw new HttpsError("invalid-argument", "You must participate in a standalone expense you record.");
  }
  if (participantIds.length < 2) {
    throw new HttpsError(
      "invalid-argument",
      "Standalone expenses require at least one other person. Use personal scope for solo expenses.",
    );
  }
  if (participantIds.length > 2) {
    const payers = participants.filter((p) => p.paidMinor > 0);
    if (payers.length !== 1 || payers[0]?.personId !== actorPersonId) {
      throw new HttpsError(
        "invalid-argument",
        "When splitting with multiple friends outside a group, you must be the sole payer.",
      );
    }
  }
}
