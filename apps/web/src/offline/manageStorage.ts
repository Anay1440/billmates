import { offlineDb as db, type StoredHistory } from "./db";
import { accountFor, byteSize, newUsage, sumUsage, trimHistory, type Usage } from "../common/storageUsage";
import { rowDate } from "../common/historyStore";
import type { LedgerTarget } from "../common/ledgerQuery";
import { clearCachedHistory } from "../common/ledgerHistoryCache";
import {
  clearAvatarCache,
  measureAvatarCache,
  PROFILE_PICTURES_SNAPSHOT_KEY,
} from "../common/avatarCache";
import { resetPictureSnapshot } from "../common/usePictures";
import { measureAppFiles } from "./appStorage";

export type SavedLedger = { key: string; target: LedgerTarget; usage: Usage };
export type PictureStorage = {
  readonly bytes: number;
  readonly count: number;
  readonly metadataBytes: number;
  readonly hasOpaque: boolean;
  readonly available: boolean;
};
const activityKeys = ["activity_expenses", "activity_settlements", "activity_importActivity"];
const changed = () => new Error("Saved history changed. Refresh storage and try again.");

async function measure(meta: StoredHistory) {
  const usage = newUsage();
  if (meta.usage?.zone === usage.zone) return meta.usage;
  // Existing installations and time zone changes only. Stream one scope at
  // a time so old caches never need to be materialized in memory.
  await db.entries.where("scope").equals(meta.key).each(entry => {
    if (entry.uid !== meta.uid) throw changed();
    accountFor(usage, entry.row, 1);
  });
  return usage;
}

export async function inspectStorage(uid: string) {
  const histories = await db.histories.where("uid").equals(uid).toArray();
  const ledgers: SavedLedger[] = [];
  const zone = newUsage().zone;
  for (const meta of histories) {
    const [owner, serialized] = JSON.parse(meta.key);
    if (owner !== uid) continue;
    let usage = meta.usage;
    if (usage?.zone !== zone) {
      usage = await db.transaction("r", db.entries, () => measure(meta));
      const measured = usage;
      // A full disk must not prevent inspecting or clearing saved history.
      await db.transaction("rw", db.histories, async () => {
        if ((await db.histories.get(meta.key))?.revision === meta.revision)
          await db.histories.update(meta.key, { usage: measured });
      }).catch(() => undefined);
    }
    if (sumUsage([usage]).bytes) ledgers.push({ key: meta.key, target: JSON.parse(serialized), usage });
  }
  let activity = 0;
  let pictureMetadata = 0;
  let other = 0;
  await db.snapshots.where("uid").equals(uid).each(snapshot => {
    if (activityKeys.includes(snapshot.key)) activity += byteSize(snapshot.data);
    else if (snapshot.key === PROFILE_PICTURES_SNAPSHOT_KEY) pictureMetadata += byteSize(snapshot.data);
    else other += byteSize(snapshot.data);
  });
  await db.unfinished.where("uid").equals(uid).each(form => { other += byteSize(form.data); });
  const [site, appFiles, avatarCache] = await Promise.all([
    navigator.storage?.estimate?.().then(r => r.usage).catch(() => undefined),
    measureAppFiles(window, location.origin + "/"),
    measureAvatarCache(window),
  ]);
  const pictures: PictureStorage = {
    bytes: (avatarCache?.bytes ?? 0) + pictureMetadata,
    count: avatarCache?.count ?? 0,
    metadataBytes: pictureMetadata,
    hasOpaque: avatarCache?.hasOpaque ?? false,
    available: avatarCache !== undefined || pictureMetadata > 0,
  };
  return { ledgers, activity, pictures, other, site, appFiles, now: new Date() };
}

export async function clearStorage(uid: string, selection:
  | { activity: number }
  | { pictures: true }
  | { ledgers: SavedLedger[]; before: string | null }) {
  if ("pictures" in selection) {
    resetPictureSnapshot();
    await db.snapshots.delete(uid + "::" + PROFILE_PICTURES_SNAPSHOT_KEY);
    await clearAvatarCache(window);
    return;
  }
  await db.transaction("rw", db.historyEpochs, db.histories, db.entries, db.snapshots, async () => {
    const state = await db.historyEpochs.get(uid) ?? { uid, epoch: "" };
    const cleared = { ...state.cleared };
    const generation = crypto.randomUUID();
    if ("activity" in selection) {
      const ids = activityKeys.map(key => uid + "::" + key);
      const records = await db.snapshots.bulkGet(ids);
      if (records.some(r => r && r.uid !== uid) ||
          records.reduce((n, r) => n + (r ? byteSize(r.data) : 0), 0) !== selection.activity) throw changed();
      await db.snapshots.bulkDelete(ids);
      cleared.activity = generation;
    } else {
      const { ledgers, before } = selection;
      for (const ledger of ledgers) {
        const { key } = ledger;
        const meta = await db.histories.get(key);
        if (!meta || meta.uid !== uid || JSON.parse(key)[0] !== uid) throw changed();
        const usage = await measure(meta);
        const preview = sumUsage([ledger.usage], before);
        if (!preview.bytes) continue;
        if (JSON.stringify(sumUsage([usage], before)) !== JSON.stringify(preview)) throw changed();
        const entries = db.entries.where("scope").equals(key);
        const removed = await entries.filter(e => e.uid === uid && (!before || rowDate(e.row) < before)).delete();
        if (removed !== preview.expenses + preview.repayments) throw changed();
        const retained = before && trimHistory(meta, usage, before);
        if (retained) await db.histories.put(retained);
        else await db.histories.delete(key);
        if (!retained && ledger.target.kind !== "friend") {
          // Discard legacy fallback snapshots so a reset stays empty offline.
          const gid = ledger.target.gid;
          await db.snapshots.bulkDelete(["expenses", "settlements"].map(name =>
            uid + "::group_" + name + "_" + gid));
        }
        cleared[key] = generation;
      }
    }
    await db.historyEpochs.put({ ...state, cleared });
  });
  if ("activity" in selection) clearCachedHistory(uid);
}
