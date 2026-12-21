import { logLedgerChange } from "../common/ledgerChanges";
import { db, getReceiptBucket } from "../admin";
import {
  DELETED_DISPLAY_NAME,
  deleteSubcollectionDocs,
  filterAuthorizedWithoutUid,
  remapId,
  remapIdList,
  remapPairAllocation,
  remapParticipants,
  remapSplitDetails,
} from "../common/accountDeletionHelpers";

export async function cleanupAccountExpenses({
  uid,
  anonId,
  nowIso,
}: {
  uid: string;
  anonId: string;
  nowIso: string;
}) {
  const bucket = getReceiptBucket();
  let deletedPersonalExpenses = 0,
    anonymizedSharedRecords = 0; // 1. Delete or anonymize expenses & their nested revisions, comments and attachments.
  const [expAuthSnap, expPartSnap, expCreatorSnap] = await Promise.all([
    db.collection("expenses").where("authorizedUids", "array-contains", uid).get(),
    db.collection("expenses").where("participantIds", "array-contains", uid).get(),
    db.collection("expenses").where("createdBy", "==", uid).get(),
  ]);

  const seenExpenseIds = new Set<string>();
  const allExpenseDocs = [...expAuthSnap.docs, ...expPartSnap.docs, ...expCreatorSnap.docs].filter(
    (docSnap) => {
      if (seenExpenseIds.has(docSnap.id)) return false;
      seenExpenseIds.add(docSnap.id);
      return true;
    },
  );

  for (const expDoc of allExpenseDocs) {
    const exp = expDoc.data() as Record<string, unknown>;
    if (exp.scopeType === "personal" && exp.createdBy === uid) {
      await deleteSubcollectionDocs(expDoc.ref, "revisions");
      await deleteSubcollectionDocs(expDoc.ref, "comments");
      await deleteSubcollectionDocs(expDoc.ref, "attachments", async (attDoc) => {
        const storagePath = attDoc.data()?.storagePath;
        if (typeof storagePath === "string" && storagePath) {
          await bucket
            .file(storagePath)
            .delete({ ignoreNotFound: true })
            .catch(() => undefined);
        }
      });
      await expDoc.ref.delete();
      deletedPersonalExpenses += 1;
      continue;
    }

    // Shared expense: anonymize participant, creator, deleter, revisions, comments & uploader metadata.
    const nextSplitDetails = remapSplitDetails(exp.splitDetails, uid, anonId);
    const nextPairAllocations = Array.isArray(exp.pairAllocations)
      ? (exp.pairAllocations as Array<Record<string, unknown>>).map((pair) => {
          const remapped = remapPairAllocation(pair, uid, anonId);
          return {
            pairKey: remapped.pairKey,
            personLow: remapped.personLow,
            personHigh: remapped.personHigh,
            deltaMinor: remapped.deltaMinor,
          };
        })
      : [];

    const batch = db.batch();
    logLedgerChange(batch, expDoc.data());
    batch.update(expDoc.ref, {
      participants: remapParticipants(exp.participants, uid, anonId),
      participantIds: remapIdList(exp.participantIds, uid, anonId),
      ...(exp.scopeType === "standalone"
        ? { scopeId: "standalone_" + remapIdList(exp.participantIds, uid, anonId).sort().join("__") }
        : {}),
      ...(exp.importedNet ? { importedNet: anonymizeNet(exp.importedNet, uid, anonId) } : {}),
      pairAllocations: nextPairAllocations,
      ...(nextSplitDetails ? { splitDetails: nextSplitDetails } : {}),
      createdBy: remapId(String(exp.createdBy ?? ""), uid, anonId),
      createdByName: exp.createdBy === uid ? DELETED_DISPLAY_NAME : exp.createdByName,
      deletedBy: typeof exp.deletedBy === "string" ? remapId(exp.deletedBy, uid, anonId) : null,
      deletedByName: exp.deletedBy === uid ? DELETED_DISPLAY_NAME : (exp.deletedByName ?? null),
      authorizedUids: filterAuthorizedWithoutUid(exp.authorizedUids, anonId, uid),
      updatedAt: nowIso,
    });
    await batch.commit();
    anonymizedSharedRecords += 1;

    const [revsSnap, commentsSnap, attachmentsSnap] = await Promise.all([
      expDoc.ref.collection("revisions").get(),
      expDoc.ref.collection("comments").get(),
      expDoc.ref.collection("attachments").get(),
    ]);

    for (const revDoc of revsSnap.docs) {
      const rev = revDoc.data() as Record<string, unknown>;
      const nextBefore = anonymizeSnapshot(rev.before, uid, anonId);
      const nextAfter = anonymizeSnapshot(rev.after, uid, anonId);
      await revDoc.ref.update({
        actorUid: remapId(String(rev.actorUid ?? ""), uid, anonId),
        actorName: rev.actorUid === uid ? DELETED_DISPLAY_NAME : rev.actorName,
        ...(nextBefore ? { before: nextBefore } : {}),
        ...(nextAfter ? { after: nextAfter } : {}),
        ...(Array.isArray(rev.authorizedUids)
          ? {
              authorizedUids: filterAuthorizedWithoutUid(rev.authorizedUids, anonId, uid),
            }
          : {}),
      });
    }

    for (const cDoc of commentsSnap.docs) {
      const c = cDoc.data() as Record<string, unknown>;
      await cDoc.ref.update({
        ...(c.authorId === uid
          ? {
              authorId: anonId,
              authorName: DELETED_DISPLAY_NAME,
              isDeletedAuthor: true,
            }
          : {}),
        authorizedUids: filterAuthorizedWithoutUid(c.authorizedUids, anonId, uid),
      });
    }

    for (const aDoc of attachmentsSnap.docs) {
      const a = aDoc.data() as Record<string, unknown>;
      await aDoc.ref.update({
        ...(a.uploadedBy === uid
          ? {
              uploadedBy: anonId,
              uploadedByName: DELETED_DISPLAY_NAME,
              isDeletedUploader: true,
            }
          : {}),
        authorizedUids: filterAuthorizedWithoutUid(a.authorizedUids, anonId, uid),
      });
    }
  }

  return { deletedPersonalExpenses, anonymizedSharedRecords };
}

function anonymizeSnapshot(raw: unknown, uid: string, anonId: string) {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  const details = remapSplitDetails(value.splitDetails, uid, anonId);
  return {
    ...value,
    participants: remapParticipants(value.participants, uid, anonId),
    ...(details ? { splitDetails: details } : {}),
    ...(Array.isArray(value.pairAllocations)
      ? {
          pairAllocations: value.pairAllocations.map((pair) => {
            const { pairKey, personLow, personHigh, deltaMinor } = remapPairAllocation(pair, uid, anonId);
            return { pairKey, personLow, personHigh, deltaMinor };
          }),
        }
      : {}),
  };
}

function anonymizeNet(raw: unknown, uid: string, anonId: string) {
  const net = raw as Record<string, unknown>;
  if (!Array.isArray(net.netAllocations)) return net;
  return { ...net, netAllocations: remapParticipants(net.netAllocations, uid, anonId) };
}
