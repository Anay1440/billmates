import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  registerPushDeviceInputSchema,
  unregisterPushDeviceInputSchema,
} from "@billmates/schemas";
import { db } from "../admin";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";

export const registerPushDevice = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(registerPushDeviceInputSchema, request.data);
    const nowIso = new Date().toISOString();

    return db.runTransaction(async (tx) => {
      const userRef = db.collection("users").doc(actor.uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) throw new HttpsError("failed-precondition", "Account required.");
      assertAccountNotClosing(userSnap.data() as Record<string, unknown>);

      const device = userRef.collection("devices").doc(input.deviceId);
      if (input.refreshOnly) {
        // A delayed refresh must never undo a concurrent opt-out.
        const optedIn = userSnap.get("pushOptIn") === true;
        if (!optedIn || !(await tx.get(device)).exists) {
          return { registered: false, pushOptIn: optedIn };
        }
        tx.update(device, { token: input.token, updatedAt: nowIso });
        return { registered: true, pushOptIn: true };
      }
      tx.set(
        device,
        {
          deviceId: input.deviceId,
          token: input.token,
          platform: input.platform,
          updatedAt: nowIso,
        },
        { merge: true },
      );
      tx.update(userRef, {
        pushOptIn: input.pushOptIn,
        updatedAt: nowIso,
      });
      return { registered: true, pushOptIn: input.pushOptIn };
    });
  },
);

export const unregisterPushDevice = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(unregisterPushDeviceInputSchema, request.data);
    const nowIso = new Date().toISOString();

    await db.runTransaction(async (tx) => {
      const userRef = db.collection("users").doc(actor.uid);
      const userSnap = await tx.get(userRef);
      tx.delete(userRef.collection("devices").doc(input.deviceId));
      if (userSnap.exists && input.disablePushOptIn) {
        tx.update(userRef, {
          pushOptIn: false,
          updatedAt: nowIso,
        });
      }
    });

    return { unregistered: true };
  },
);
