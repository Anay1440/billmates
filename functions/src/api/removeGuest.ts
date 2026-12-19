import {
  guestRecordSchema,
  removeGuestInputSchema,
  removeGuestResultSchema,
  type RemoveGuestResult,
} from "@billmates/schemas";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../admin";
import { parseInput } from "../common/auth";

export async function executeRemoveGuest(args: {
  actorUid: string;
  rawInput: unknown;
}): Promise<RemoveGuestResult> {
  const input = parseInput(removeGuestInputSchema, args.rawInput);
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const guestRef = db.collection("guests").doc(input.guestId);
    const invitationsQuery = db
      .collection("invitations")
      .where("guestId", "==", input.guestId);

    const [guestSnap, invitationsSnap] = await Promise.all([
      tx.get(guestRef),
      tx.get(invitationsQuery),
    ]);

    if (!guestSnap.exists) {
      throw new HttpsError("not-found", "Guest not found.");
    }
    const existing = guestRecordSchema.parse(guestSnap.data());
    if (existing.createdBy !== args.actorUid) {
      throw new HttpsError(
        "permission-denied",
        "Only the creator can remove this guest.",
      );
    }
    if (existing.claimedByUid) {
      throw new HttpsError(
        "failed-precondition",
        "A claimed guest cannot be removed.",
      );
    }

    for (const invDoc of invitationsSnap.docs) {
      if (invDoc.data().status === "pending") {
        tx.update(invDoc.ref, {
          status: "revoked",
          updatedAt: now,
        });
      }
    }

    tx.delete(guestRef);
    return removeGuestResultSchema.parse({
      guestId: input.guestId,
      removed: true,
    });
  });
}
