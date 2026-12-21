import type { NotificationRecord } from "@billmates/schemas";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "../admin";
import { dispatchWebPushNotifications, writeNotificationInTx } from "../triggers/notifications";
import { logger } from "./logger";

type Change = Pick<NotificationRecord, "kind" | "scopeId" | "relatedId" | "title" | "body"> & {
  actorUid: string;
  recipientUids: readonly string[];
  nowIso: string;
};

export type Notify = (change: Change) => Promise<void>;

// Call notify while the transaction can still read. Only its successful
// attempt returns records for delivery, and a replay queues nothing.
export async function runNotifyingTransaction<T>(
  operation: (tx: Transaction, notify: Notify) => Promise<T>,
): Promise<T> {
  const start = Date.now();
  let attempts = 0;
  const { result, records } = await db.runTransaction(async (tx) => {
    attempts++;
    const pending = new Map<string, () => NotificationRecord | null>();
    const notify: Notify = async ({ actorUid, recipientUids, nowIso, ...event }) => {
      const recipients = [...new Set(recipientUids)].filter((uid) => uid && uid !== actorUid);
      if (!recipients.length) return;
      const users = await tx.getAll(...recipients.map((uid) => db.collection("users").doc(uid)));
      for (const user of users) {
        const key = JSON.stringify([user.id, event.kind, event.scopeId, event.relatedId]);
        pending.set(key, () => writeNotificationInTx({
          tx,
          recipientUserData: user.data(),
          payload: { ...event, recipientUid: user.id, eventOccurredAt: nowIso },
          nowIso,
        }));
      }
    };
    const result = await operation(tx, notify);
    const records = Array.from(pending.values(), (write) => write()).filter((record) => record !== null);
    return { result, records };
  }).catch((error: unknown) => {
    logger.warn("transaction_failed", { attempts, durationMs: Date.now() - start });
    throw error;
  });
  logger.info("transaction_completed", { attempts, durationMs: Date.now() - start,
    replayed: !!result && typeof result === "object" && "replayed" in result && result.replayed === true });
  if (records.length) {
    try {
      await dispatchWebPushNotifications(records);
    } catch {
      // A transient delivery failure must not turn a committed write into an error.
      logger.warn("Notification delivery failed after commit", { count: records.length });
    }
  }
  return result;
}
