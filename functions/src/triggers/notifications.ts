import { notificationRecordSchema, type NotificationRecord } from "@billmates/schemas";
import type { Transaction } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { adminMessaging, db } from "../admin";

export type NotificationKind = NotificationRecord["kind"];

export interface PendingNotificationPayload {
  readonly recipientUid: string;
  readonly kind: NotificationKind;
  readonly title: string;
  readonly body: string;
  readonly scopeId: string | null;
  readonly relatedId: string | null;
  readonly eventOccurredAt: string;
  readonly notificationId?: string;
}

export function isNotificationSuppressedForUser(
  userData: Record<string, unknown> | undefined,
  eventOccurredAt: string,
): boolean {
  if (!userData) return true;
  if (userData.accountStatus === "closing") return true;
  const guestClaimedAt = typeof userData.guestClaimedAt === "string" ? userData.guestClaimedAt : null;
  if (guestClaimedAt && eventOccurredAt <= guestClaimedAt) {
    return true;
  }
  return false;
}

/**
 * Create an in-app notification inside a Firestore transaction if the recipient
 * is active and the event occurred after any guest claim timestamp.
 */
export function writeNotificationInTx(args: {
  tx: Transaction;
  recipientUserData: Record<string, unknown> | undefined;
  payload: PendingNotificationPayload;
  nowIso: string;
}): NotificationRecord | null {
  if (isNotificationSuppressedForUser(args.recipientUserData, args.payload.eventOccurredAt)) {
    return null;
  }

  const notifRef = args.payload.notificationId
    ? db.collection("notifications").doc(args.payload.notificationId)
    : db.collection("notifications").doc();

  const record = notificationRecordSchema.parse({
    notificationId: notifRef.id,
    recipientUid: args.payload.recipientUid,
    kind: args.payload.kind,
    title: args.payload.title,
    body: args.payload.body,
    scopeId: args.payload.scopeId,
    relatedId: args.payload.relatedId,
    eventOccurredAt: args.payload.eventOccurredAt,
    read: false,
    createdAt: args.nowIso,
  });

  args.tx.set(notifRef, record);
  return record;
}

/**
 * Dispatch minimal lock-screen Web Push messages to opted-in devices for a list of
 * already-committed notifications. Never throws if messaging is unavailable in emulators.
 */
export async function dispatchWebPushNotifications(
  notifications: readonly NotificationRecord[],
): Promise<number> {
  if (notifications.length === 0) return 0;

  let sentCount = 0;
  const byUid = new Map<string, NotificationRecord[]>();
  for (const n of notifications) {
    const list = byUid.get(n.recipientUid) ?? [];
    list.push(n);
    byUid.set(n.recipientUid, list);
  }

  for (const [uid, list] of byUid.entries()) {
    const userSnap = await db.collection("users").doc(uid).get();
    const userData = userSnap.data() as Record<string, unknown> | undefined;
    if (!userData || userData.accountStatus === "closing" || userData.pushOptIn !== true) {
      continue;
    }

    const devicesSnap = await db.collection("users").doc(uid).collection("devices").orderBy("updatedAt", "desc").limit(10).get();
    const tokens = devicesSnap.docs
      .map((d) => ({
        ref: d.ref,
        lastUpdateTime: d.updateTime,
        token: typeof d.data()?.token === "string" ? d.data().token : "",
      }))
      .filter((d) => d.token.length > 0);

    if (tokens.length === 0) continue;

    for (const notif of list) {
      const eventAt = notif.eventOccurredAt ?? notif.createdAt;
      if (isNotificationSuppressedForUser(userData, eventAt)) {
        continue;
      }

      // Minimal lock-screen payload: omit amounts and private details.
      const minimalBody =
        notif.kind === "repayment"
          ? "A repayment was recorded."
          : notif.kind === "comment"
            ? "New comment on an expense."
            : notif.kind === "recurring_posted"
              ? "A recurring expense was posted."
              : notif.kind === "recurring_paused"
                ? "A recurring schedule was paused."
                : notif.kind === "friend_request"
                  ? "You have a new friend request."
                  : "You have new activity in BillMates.";

      try {
        const res = await adminMessaging.sendEachForMulticast({
          tokens: tokens.map((t) => t.token),
          webpush: { headers: { Urgency: "high" } },
          notification: {
            title: "BillMates",
            body: minimalBody,
          },
          data: {
            kind: notif.kind,
            notificationId: notif.notificationId,
            ...(notif.scopeId ? { scopeId: notif.scopeId } : {}),
            ...(notif.relatedId ? { relatedId: notif.relatedId } : {}),
          },
        });
        sentCount += res.successCount;

        // Prune permanently invalid tokens.
        const cleanup: Promise<unknown>[] = [];
        res.responses.forEach((r, idx) => {
          const code = r.error?.code;
          if (!r.success) console.warn("Web Push rejected", { code, kind: notif.kind });
          if (
            !r.success &&
            (code === "messaging/registration-token-not-registered" ||
              code === "messaging/invalid-registration-token")
          ) {
            const target = tokens[idx];
            if (target) cleanup.push(target.ref.delete({ lastUpdateTime: target.lastUpdateTime }));
          }
        });
        if (cleanup.length > 0) await Promise.allSettled(cleanup);
      } catch (error) {
        // SDK error messages may contain registration tokens.
        const code = (error as { code?: string } | null)?.code ?? "unknown";
        console.warn("Web Push send failed", { code, kind: notif.kind });
      }
    }
  }

  return sentCount;
}

/**
 * Queue a delayed notification event (e.g. targeting a guest or user) and process
 * pending outbox deliveries while suppressing any event whose timestamp predates a guest claim.
 */
export async function queueNotificationOutboxEvent(args: {
  targetGuestId?: string | null;
  recipientUid?: string | null;
  kind: NotificationKind;
  title: string;
  body: string;
  scopeId: string | null;
  relatedId: string | null;
  eventOccurredAt: string;
}): Promise<string> {
  const outboxRef = db
    .collection("notificationOutbox")
    .doc(`out_${randomUUID().replace(/-/g, "").slice(0, 16)}`);
  await outboxRef.set({
    outboxId: outboxRef.id,
    targetGuestId: args.targetGuestId ?? null,
    recipientUid: args.recipientUid ?? null,
    kind: args.kind,
    title: args.title,
    body: args.body,
    scopeId: args.scopeId,
    relatedId: args.relatedId,
    eventOccurredAt: args.eventOccurredAt,
    status: "pending",
    suppressedReason: null,
    createdAt: new Date().toISOString(),
    processedAt: null,
  });
  return outboxRef.id;
}

export async function processNotificationOutboxItem(
  outboxId: string,
): Promise<{ status: "delivered" | "suppressed" | "deferred" }> {
  const outboxRef = db.collection("notificationOutbox").doc(outboxId);
  const nowIso = new Date().toISOString();

  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(outboxRef);
    if (!snap.exists) {
      return { status: "suppressed" as const, notification: null };
    }
    const data = snap.data() as Record<string, unknown>;
    if (data.status === "delivered" || data.status === "suppressed") {
      return { status: data.status as "delivered" | "suppressed", notification: null };
    }

    let recipientUid = typeof data.recipientUid === "string" ? data.recipientUid : null;
    let guestClaimedAt: string | null = null;

    if (!recipientUid && typeof data.targetGuestId === "string") {
      const guestSnap = await tx.get(db.collection("guests").doc(data.targetGuestId));
      if (!guestSnap.exists) {
        tx.update(outboxRef, {
          status: "suppressed",
          suppressedReason: "guest_not_found",
          processedAt: nowIso,
        });
        return { status: "suppressed" as const, notification: null };
      }
      const gData = guestSnap.data() as Record<string, unknown>;
      recipientUid = typeof gData.claimedByUid === "string" ? gData.claimedByUid : null;
      guestClaimedAt = typeof gData.claimedAt === "string" ? gData.claimedAt : null;

      if (!recipientUid) {
        return { status: "deferred" as const, notification: null };
      }
    }

    if (!recipientUid) {
      tx.update(outboxRef, {
        status: "suppressed",
        suppressedReason: "missing_recipient",
        processedAt: nowIso,
      });
      return { status: "suppressed" as const, notification: null };
    }

    const userSnap = await tx.get(db.collection("users").doc(recipientUid));
    const userData = userSnap.data() as Record<string, unknown> | undefined;
    const eventOccurredAt = String(data.eventOccurredAt ?? nowIso);

    if (
      (guestClaimedAt && eventOccurredAt <= guestClaimedAt) ||
      isNotificationSuppressedForUser(userData, eventOccurredAt)
    ) {
      tx.update(outboxRef, {
        status: "suppressed",
        suppressedReason: "pre_claim_or_inactive_account",
        processedAt: nowIso,
      });
      return { status: "suppressed" as const, notification: null };
    }

    const notif = writeNotificationInTx({
      tx,
      recipientUserData: userData,
      payload: {
        recipientUid,
        kind: data.kind as NotificationKind,
        title: String(data.title),
        body: String(data.body),
        scopeId: typeof data.scopeId === "string" ? data.scopeId : null,
        relatedId: typeof data.relatedId === "string" ? data.relatedId : null,
        eventOccurredAt,
        notificationId: `notif_${outboxId}`,
      },
      nowIso,
    });

    tx.update(outboxRef, {
      status: notif ? "delivered" : "suppressed",
      suppressedReason: notif ? null : "suppressed",
      processedAt: nowIso,
    });

    return {
      status: notif ? ("delivered" as const) : ("suppressed" as const),
      notification: notif,
    };
  });

  if (outcome.notification) {
    await dispatchWebPushNotifications([outcome.notification]);
  }
  return { status: outcome.status };
}
