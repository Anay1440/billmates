import { logLedgerChange } from "../common/ledgerChanges";
import { canonicalPairKey, normalizeUsername } from "@billmates/core";
import { FieldValue, Filter } from "firebase-admin/firestore";
import { adminAuth, db } from "../admin";
import {
  buildDeletedParticipantId,
  DELETED_DISPLAY_NAME,
  deleteSubcollectionDocs,
  filterAuthorizedWithoutUid,
  remapId,
} from "../common/accountDeletionHelpers";
import { clearPrivateRecords } from "./clearPrivateRecords";
import { cleanupAccountExpenses } from "./cleanupAccountExpenses";
import { deleteAvatarObject } from "../common/avatarStorage";

export async function cleanupDeletedAccount(
  uid: string,
  providedAnonId?: string,
): Promise<{
  anonymizedParticipantId: string;
  deletedPersonalExpenses: number;
  anonymizedSharedRecords: number;
}> {
  const anonId = providedAnonId ?? buildDeletedParticipantId(uid);
  const nowIso = new Date().toISOString();

  const userSnap = await db.collection("users").doc(uid).get();
  const usernameLower =
    typeof userSnap.data()?.usernameLower === "string"
      ? (userSnap.data()?.usernameLower as string)
      : typeof userSnap.data()?.username === "string"
        ? normalizeUsername(String(userSnap.data()?.username))
        : null;

  const { deletedPersonalExpenses, anonymizedSharedRecords: sharedExpenses } = await cleanupAccountExpenses({
    uid,
    anonId,
    nowIso,
  });

  let anonymizedSharedRecords = sharedExpenses;
  // 2. Anonymize shared settlements.
  const [setAuthSnap, setFromSnap, setToSnap] = await Promise.all([
    db.collection("settlements").where("authorizedUids", "array-contains", uid).get(),
    db.collection("settlements").where("fromPersonId", "==", uid).get(),
    db.collection("settlements").where("toPersonId", "==", uid).get(),
  ]);
  const seenSettlements = new Set<string>();
  for (const sDoc of [...setAuthSnap.docs, ...setFromSnap.docs, ...setToSnap.docs]) {
    if (seenSettlements.has(sDoc.id)) continue;
    seenSettlements.add(sDoc.id);
    const s = sDoc.data() as Record<string, unknown>;
    const batch = db.batch();
    logLedgerChange(batch, sDoc.data());
    batch.update(sDoc.ref, {
      ...(s.scopeType === "standalone"
        ? {
            scopeId:
              "standalone_" +
              canonicalPairKey(
                remapId(String(s.fromPersonId), uid, anonId),
                remapId(String(s.toPersonId), uid, anonId),
              ).pairKey,
          }
        : {}),
      fromPersonId: remapId(String(s.fromPersonId ?? ""), uid, anonId),
      fromName: s.fromPersonId === uid ? DELETED_DISPLAY_NAME : s.fromName,
      toPersonId: remapId(String(s.toPersonId ?? ""), uid, anonId),
      toName: s.toPersonId === uid ? DELETED_DISPLAY_NAME : s.toName,
      createdBy: remapId(String(s.createdBy ?? ""), uid, anonId),
      createdByName: s.createdBy === uid ? DELETED_DISPLAY_NAME : s.createdByName,
      deletedBy: typeof s.deletedBy === "string" ? remapId(s.deletedBy, uid, anonId) : null,
      authorizedUids: filterAuthorizedWithoutUid(s.authorizedUids, anonId, uid),
      updatedAt: nowIso,
    });
    await batch.commit();
    anonymizedSharedRecords += 1;
  }

  // 3. Anonymize balances & pairBalances while keeping counterparties' read access.
  const [pairAuthSnap, pairLowSnap, pairHighSnap] = await Promise.all([
    db.collection("pairBalances").where("authorizedUids", "array-contains", uid).get(),
    db.collection("pairBalances").where("personLow", "==", uid).get(),
    db.collection("pairBalances").where("personHigh", "==", uid).get(),
  ]);
  const scopes = new Map<string, string>();
  for (const doc of [...pairLowSnap.docs, ...pairHighSnap.docs]) {
    const p = doc.data();
    if (p.scopeType === "standalone") {
      const { pairKey } = canonicalPairKey(
        remapId(p.personLow, uid, anonId),
        remapId(p.personHigh, uid, anonId),
      );
      scopes.set(p.scopeId, "standalone_" + pairKey);
    }
  }
  const [balAuthSnap, balPersonSnap] = await Promise.all([
    db.collection("balances").where("authorizedUids", "array-contains", uid).get(),
    db.collection("balances").where("personId", "==", uid).get(),
  ]);
  const seenBalances = new Set<string>();
  for (const bDoc of [...balAuthSnap.docs, ...balPersonSnap.docs]) {
    if (seenBalances.has(bDoc.id)) continue;
    seenBalances.add(bDoc.id);
    const b = bDoc.data() as Record<string, unknown>;
    const nextAuth = filterAuthorizedWithoutUid(b.authorizedUids, anonId, uid);
    if (b.personId === uid || scopes.has(String(b.scopeId))) {
      const currency = String(b.currency);
      const scopeId = scopes.get(String(b.scopeId)) ?? String(b.scopeId);
      const personId = remapId(String(b.personId), uid, anonId);
      const newBalanceId = scopeId + "_" + currency + "_" + personId;
      const targetRef = db.collection("balances").doc(newBalanceId);
      await targetRef.set({
        ...b,
        balanceId: newBalanceId,
        scopeId,
        personId,
        uid: b.uid === uid ? null : (b.uid ?? null),
        displayName: b.personId === uid ? DELETED_DISPLAY_NAME : b.displayName,
        authorizedUids: nextAuth,
        updatedAt: nowIso,
      });
      if (newBalanceId !== bDoc.id) {
        await bDoc.ref.delete();
      }
      anonymizedSharedRecords += 1;
    } else {
      await bDoc.ref.update({ authorizedUids: nextAuth });
    }
  }

  const seenPairs = new Set<string>();
  for (const pDoc of [...pairAuthSnap.docs, ...pairLowSnap.docs, ...pairHighSnap.docs]) {
    if (seenPairs.has(pDoc.id)) continue;
    seenPairs.add(pDoc.id);
    const p = pDoc.data() as Record<string, unknown>;
    const nextAuth = filterAuthorizedWithoutUid(p.authorizedUids, anonId, uid);
    if (p.personLow === uid || p.personHigh === uid) {
      const oldLow = String(p.personLow);
      const oldHigh = String(p.personHigh);
      const lowName = oldLow === uid ? DELETED_DISPLAY_NAME : String(p.personLowName ?? oldLow);
      const highName = oldHigh === uid ? DELETED_DISPLAY_NAME : String(p.personHighName ?? oldHigh);
      const newA = remapId(oldLow, uid, anonId);
      const newB = remapId(oldHigh, uid, anonId);
      const { pairKey, personLow, personHigh } = canonicalPairKey(newA, newB);
      const swapped = personLow !== newA;
      const rawAmt = typeof p.amountMinor === "number" ? p.amountMinor : 0;
      const currency = String(p.currency);
      const scopeType = String(p.scopeType);
      const scopePrefix = scopeType === "group" ? String(p.groupId) : "standalone";
      const newPairDocId = `${scopePrefix}_${currency}_${pairKey}`;
      await db
        .collection("pairBalances")
        .doc(newPairDocId)
        .set({
          ...p,
          pairId: newPairDocId,
          scopeId: scopes.get(String(p.scopeId)) ?? p.scopeId,
          personLow,
          personHigh,
          personLowName: swapped ? highName : lowName,
          personHighName: swapped ? lowName : highName,
          amountMinor: swapped ? -rawAmt : rawAmt,
          authorizedUids: nextAuth,
          updatedAt: nowIso,
        });
      if (newPairDocId !== pDoc.id) {
        await pDoc.ref.delete();
      }
      anonymizedSharedRecords += 1;
    } else {
      await pDoc.ref.update({ authorizedUids: nextAuth });
    }
  }

  // 4. Anonymize group membership records and pause affected recurring schedules.
  const groupsSnap = await db.collection("groups").where(Filter.or(
    Filter.where("memberUids", "array-contains", uid),
    Filter.where("deletedBy", "==", uid),
  )).get();
  for (const gDoc of groupsSnap.docs) {
    const memberRef = gDoc.ref.collection("members").doc(uid);
    const memberSnap = await memberRef.get();
    if (memberSnap.exists) {
      const mData = memberSnap.data() as Record<string, unknown>;
      await gDoc.ref
        .collection("members")
        .doc(anonId)
        .set({
          personId: anonId,
          kind: "guest",
          uid: null,
          displayName: DELETED_DISPLAY_NAME,
          username: null,
          status: "former",
          joinedAt: String(mData.joinedAt ?? nowIso),
          leftAt: String(mData.leftAt ?? nowIso),
          addedBy: mData.addedBy === uid ? anonId : String(mData.addedBy ?? anonId),
        });
      await memberRef.delete();
    }
    const allMembers = await gDoc.ref.collection("members").get();
    const activeCount = allMembers.docs.filter((d) => d.data().status === "active").length;
    await gDoc.ref.update({
      memberUids: FieldValue.arrayRemove(uid),
      activeMemberUids: FieldValue.arrayRemove(uid),
      memberCount: gDoc.get("deletedAt") ? 0 : Math.max(1, activeCount),
      ...(gDoc.get("deletedBy") === uid ? { deletedBy: anonId } : {}),
      ...(gDoc.get("createdBy") === uid ? { createdBy: anonId } : {}),
      updatedAt: nowIso,
    });
    anonymizedSharedRecords += 1;
  }

  const [schedAuthSnap, schedCreatorSnap] = await Promise.all([
    db.collection("recurringExpenses").where("authorizedUids", "array-contains", uid).get(),
    db.collection("recurringExpenses").where("createdBy", "==", uid).get(),
  ]);
  const seenScheds = new Set<string>();
  for (const sDoc of [...schedAuthSnap.docs, ...schedCreatorSnap.docs]) {
    if (seenScheds.has(sDoc.id)) continue;
    seenScheds.add(sDoc.id);
    const s = sDoc.data() as Record<string, unknown>;
    const involves =
      s.createdBy === uid ||
      (Array.isArray(s.participantIds) && s.participantIds.includes(uid)) ||
      s.payerId === uid;
    if (s.scopeType === "personal" && s.createdBy === uid) {
      await sDoc.ref.delete();
    } else if (involves) {
      await sDoc.ref.update({
        status: "paused",
        pausedReason: "account_closing",
        nextRunAt: null,
        createdBy: remapId(String(s.createdBy ?? ""), uid, anonId),
        createdByName: s.createdBy === uid ? DELETED_DISPLAY_NAME : s.createdByName,
        authorizedUids: filterAuthorizedWithoutUid(s.authorizedUids, anonId, uid),
        updatedAt: nowIso,
      });
    } else {
      await sDoc.ref.update({
        authorizedUids: FieldValue.arrayRemove(uid),
      });
    }
  }

  await clearPrivateRecords(uid);
  // 5. Delete friendships, invitations created by user, notifications, approvals, import jobs, rate limits, profile & credentials.
  const [friendSnap, inviteSnap, notifSnap, approvalSnap, importJobSnap, connSnap, rtSnap, atSnap] =
    await Promise.all([
      db.collection("friendships").where("pairUids", "array-contains", uid).get(),
      db.collection("invitations").where("createdBy", "==", uid).get(),
      db.collection("notifications").where("recipientUid", "==", uid).get(),
      db.collection("mcpApprovals").where("uid", "==", uid).get(),
      db.collection("importJobs").where("ownerUid", "==", uid).get(),
      db.collection("mcpConnections").where("uid", "==", uid).get(),
      db.collection("oauthRefreshTokens").where("uid", "==", uid).get(),
      db.collection("oauthAccessTokens").where("uid", "==", uid).get(),
    ]);

  for (const d of [
    ...friendSnap.docs,
    ...inviteSnap.docs,
    ...notifSnap.docs,
    ...approvalSnap.docs,
    ...importJobSnap.docs,
    ...connSnap.docs,
    ...rtSnap.docs,
    ...atSnap.docs,
  ]) {
    await d.ref.delete();
  }

  await db
    .collection("rateLimits")
    .doc(`account_${uid}`)
    .delete()
    .catch(() => undefined);

  const userRef = db.collection("users").doc(uid);
  const userAvatarPaths = await userRef.get().then((snap) => {
    const data = snap.data();
    return [data?.avatarStoragePath, data?.personalGroupAvatarStoragePath];
  });
  await deleteSubcollectionDocs(userRef, "devices");
  await deleteSubcollectionDocs(userRef, "pictureOperations");
  await db.runTransaction(async (tx) => {
    const usernameRef = usernameLower ? db.collection("usernames").doc(usernameLower) : null;
    if (usernameRef && (await tx.get(usernameRef)).get("uid") === uid) tx.delete(usernameRef);
    tx.delete(db.collection("profiles").doc(uid));
  });
  for (const avatarPath of userAvatarPaths) {
    await deleteAvatarObject(avatarPath);
  }

  try {
    await adminAuth.deleteUser(uid);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code !== "auth/user-not-found") {
      throw err;
    }
  }

  await userRef.delete();
  return {
    anonymizedParticipantId: anonId,
    deletedPersonalExpenses,
    anonymizedSharedRecords,
  };
}
