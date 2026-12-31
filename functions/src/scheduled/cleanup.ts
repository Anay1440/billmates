import * as logger from "firebase-functions/logger";
import { db } from "../admin";
import { cleanupDeletedRecords } from "./cleanupDeletedRecords";
import { cleanupEphemeralDocs } from "./cleanupEphemeralDocs";
import { cleanupOrphanStorage } from "./cleanupOrphanStorage";
import { cleanupAbandonedUploads } from "./cleanupUploads";

const DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_STATE_PATH = "maintenance/cleanupState";

export interface CleanupRunResult {
  ran: boolean;
  uploads?: Awaited<ReturnType<typeof cleanupAbandonedUploads>>;
  deletedRecords?: Awaited<ReturnType<typeof cleanupDeletedRecords>>;
  orphanStorage?: Awaited<ReturnType<typeof cleanupOrphanStorage>>;
  ephemeral?: Awaited<ReturnType<typeof cleanupEphemeralDocs>>;
}

/**
 * Reuses the existing hourly `pruneLedgerChanges` scheduler job (staying within
 * GCP's 3 free Cloud Scheduler jobs) while running the heavier sweep at most once
 * every 24 hours.
 */
export async function maybeRunDailyCleanup(
  nowMs: number = Date.now(),
  options: { force?: boolean } = {},
): Promise<CleanupRunResult> {
  const stateRef = db.doc(CLEANUP_STATE_PATH);
  // Recover from a timed-out invocation after the 9-minute function deadline.
  const claim = await db.runTransaction(async (tx) => {
    const state = await tx.get(stateRef);
    const last = state.get("lastRunAtMs");
    if (state.get("leaseUntilMs") > nowMs ||
        (!options.force && typeof last === "number" && nowMs - last < DAY_MS)) return null;
    tx.set(stateRef, { leaseUntilMs: nowMs + 10 * 60 * 1000 }, { merge: true });
    const token = state.get("storagePageToken");
    return { token: typeof token === "string" ? token : null };
  });
  if (!claim) return { ran: false };

  const [uploads, deletedRecords, orphanStorage, ephemeral] = await Promise.all([
    cleanupAbandonedUploads(nowMs),
    cleanupDeletedRecords(nowMs),
    cleanupOrphanStorage(claim.token, nowMs),
    cleanupEphemeralDocs(nowMs),
  ]);

  await stateRef.set(
    {
      leaseUntilMs: 0,
      lastRunAtMs: nowMs,
      lastRunAt: new Date(nowMs).toISOString(),
      storagePageToken: orphanStorage.nextPageToken,
    },
    { merge: true },
  );

  const result: CleanupRunResult = { ran: true, uploads, deletedRecords, orphanStorage, ephemeral };
  logger.info("cleanup.completed", result);
  return result;
}
