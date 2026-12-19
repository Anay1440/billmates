import { groupSummarySchema, importJobSummarySchema, legacyImportIdsSchema } from "@billmates/schemas";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../admin";
import { getActiveMemberUids } from "../common/members";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";

// Only the old web-channel imports lack a compact activity document.
// Project a bounded set of summaries without transferring the private plans.
export const getLegacyImportActivity = onCall({ invoker: "public" }, async (request) => {
  const { uid } = requireVerifiedUser(request);
  const ids = parseInput(legacyImportIdsSchema, request.data);
  const user = await db.collection("users").doc(uid).get();
  if (!user.exists) throw new HttpsError("permission-denied", "Account unavailable.");
  assertAccountNotClosing(user.data()!);
  const snapshots = await db.getAll(...ids.map((id) => db.collection("importJobs").doc(id)), {
    fieldMask: Object.keys(importJobSummarySchema.shape),
  });
  const summaries = snapshots.filter((d) => d.exists).map((d) => importJobSummarySchema.parse(d.data()));
  const groupIds = [...new Set(summaries.map((j) => j.groupId))];
  if (!groupIds.length) return [];
  const groups = await db.getAll(...groupIds.map((id) => db.collection("groups").doc(id)));
  const active = new Set(
    groups
      .filter(
        (d) =>
          d.exists &&
          getActiveMemberUids(groupSummarySchema.parse({ ...d.data(), groupId: d.id })).includes(uid),
      )
      .map((d) => d.id),
  );
  return summaries.filter((j) => active.has(j.groupId)).map((j) => ({ ...j, fileName: null }));
});
