import { FieldValue, Filter } from "firebase-admin/firestore";
import { db } from "../admin";
import { DELETED_DISPLAY_NAME } from "../common/accountDeletionHelpers";

export async function anonymizeGroupMemberships(uid: string, anonId: string, nowIso: string) {
  const groupsSnap = await db.collection("groups").where(Filter.or(
    Filter.where("memberUids", "array-contains", uid),
    Filter.where("dismissedMemberUids", "array-contains", uid),
    Filter.where("deletedBy", "==", uid),
  )).get();
  for (const gDoc of groupsSnap.docs) {
    await db.runTransaction(async (tx) => {
      const current = await tx.get(gDoc.ref);
      if (!current.exists) return;
      const members = gDoc.ref.collection("members");
      const linked = await tx.get(members.where("uid", "==", uid));
      const active = await tx.get(members.where("status", "==", "active"));
      for (const member of linked.docs) {
        const data = member.data();
        // A claimed guest keeps its original person ID in historical rows.
        const personId = member.id === uid ? anonId : member.id;
        tx.set(members.doc(personId), {
          personId,
          kind: "guest",
          uid: null,
          displayName: DELETED_DISPLAY_NAME,
          username: null,
          status: "former",
          joinedAt: String(data.joinedAt ?? nowIso),
          leftAt: String(data.leftAt ?? nowIso),
          addedBy: data.addedBy === uid ? anonId : String(data.addedBy ?? anonId),
        });
        if (member.id !== personId) tx.delete(member.ref);
      }
      const remaining = current.get("memberUids") as string[];
      const activeCount = active.docs.filter((member) => member.get("uid") !== uid).length;
      const purge = current.get("deletedAt") && remaining.every((id) => id === uid);
      tx.update(gDoc.ref, {
        memberUids: FieldValue.arrayRemove(uid),
        dismissedMemberUids: FieldValue.arrayRemove(uid),
        activeMemberUids: FieldValue.arrayRemove(uid),
        memberCount: current.get("deletedAt") ? 0 : Math.max(1, activeCount),
        ...(purge ? { purgeRequestedAt: current.get("purgeRequestedAt") ?? nowIso } : {}),
        ...(current.get("deletedBy") === uid ? { deletedBy: anonId } : {}),
        ...(current.get("createdBy") === uid ? { createdBy: anonId } : {}),
        updatedAt: nowIso,
      });
    });
  }
  return groupsSnap.size;
}
