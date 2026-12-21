import { createHash } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { decode, encode } from "jpeg-js";
import { isPersonalGroupId, personalGroupId } from "@billmates/core";
import { PICTURE_SIZE, setPictureInputSchema } from "@billmates/schemas";
import { db } from "../admin";
import {
  assertAccountNotClosing,
  parseInput,
  requireVerifiedUser,
} from "../common/auth";
import {
  buildAvatarStoragePath,
  deleteAvatarObject,
  stripJpegMetadata,
  uploadAvatarBytes,
} from "../common/avatarStorage";

function validateAndSanitizeThumbnail(jpeg: string): Buffer {
  try {
    const raw = Buffer.from(jpeg, "base64");
    const { width, height, data } = decode(raw, {
      maxResolutionInMP: 0.02,
      maxMemoryUsageInMB: 4,
      tolerantDecoding: false,
    });
    if (width === PICTURE_SIZE && height === PICTURE_SIZE) {
      // Strip EXIF, comments, and trailing bytes losslessly first to avoid double lossy compression.
      const stripped = stripJpegMetadata(raw);
      if (stripped) return stripped;
      // Fallback: re-encode only raw pixels if segment structure was unexpected.
      return Buffer.from(encode({ width, height, data }, 82).data);
    }
  } catch {
    // Use the same validation error for malformed or oversized images.
  }
  throw new HttpsError("invalid-argument", "Choose a valid square picture.");
}

export const setPicture = onCall({ invoker: "public" }, async (request) => {
  const { uid } = requireVerifiedUser(request);
  const input = parseInput(setPictureInputSchema, request.data);
  const { groupId, retryKey, jpeg } = input;
  const digest = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const user = db.collection("users").doc(uid);
  const operation = user.collection("pictureOperations").doc(retryKey);
  const isPersonalGroup = isPersonalGroupId(groupId);
  if (isPersonalGroup && groupId !== personalGroupId(uid)) {
    throw new HttpsError(
      "permission-denied",
      "You can only update your own Personal group icon.",
    );
  }
  const group = groupId && !isPersonalGroup ? db.collection("groups").doc(groupId) : null;
  const bytes = jpeg === null ? null : validateAndSanitizeThumbnail(jpeg);

  let uploaded: { storagePath: string; downloadUrl: string } | null = null;
  let previousStoragePath: string | null = null;

  try {
    const result = await db.runTransaction(async (tx) => {
      const account = (await tx.get(user)).data();
      assertAccountNotClosing(account);
      if (!account?.onboardingCompleted) {
        throw new HttpsError("failed-precondition", "Complete onboarding first.");
      }
      let groupRecord: Record<string, unknown> | undefined;
      if (group) {
        groupRecord = (await tx.get(group)).data();
        const activeUids = (groupRecord?.activeMemberUids ?? groupRecord?.memberUids) as
          | string[]
          | undefined;
        if (!activeUids?.includes(uid)) {
          throw new HttpsError(
            "permission-denied",
            "Active membership required.",
          );
        }
        if (groupRecord?.archived) {
          throw new HttpsError(
            "failed-precondition",
            "Archived groups are read-only.",
          );
        }
      }
      const previous = await tx.get(operation);
      if (previous.exists) {
        if (previous.get("digest") !== digest) {
          throw new HttpsError(
            "already-exists",
            "Picture retry key already used.",
          );
        }
        return { replayed: true as const };
      }

      if (bytes !== null && uploaded === null) {
        const kind = isPersonalGroup ? "personal" : group ? "group" : "user";
        const ownerId = group ? groupId! : uid;
        const storagePath = buildAvatarStoragePath(kind, ownerId, "jpg");
        uploaded = await uploadAvatarBytes({
          storagePath,
          bytes,
          contentType: "image/jpeg",
        });
      }

      const oldPath = isPersonalGroup
        ? account?.personalGroupAvatarStoragePath
        : group
          ? groupRecord?.avatarStoragePath
          : account?.avatarStoragePath;
      previousStoragePath = typeof oldPath === "string" ? oldPath : null;

      const updatedAt = new Date().toISOString();
      const avatarUrl = uploaded ? uploaded.downloadUrl : null;
      const avatarStoragePath = uploaded ? uploaded.storagePath : null;

      if (isPersonalGroup) {
        tx.update(user, {
          personalGroupAvatarUrl: avatarUrl,
          personalGroupAvatarStoragePath: avatarStoragePath,
          updatedAt,
        });
      } else if (group) {
        tx.update(group, {
          avatarUrl,
          avatarStoragePath,
          updatedAt,
        });
      } else {
        tx.update(user, {
          avatarUrl,
          avatarStoragePath,
          updatedAt,
        });
        tx.update(db.collection("profiles").doc(uid), {
          avatarUrl,
          updatedAt,
        });
      }
      tx.create(operation, { digest, updatedAt });
      return { replayed: false as const, avatarUrl };
    });

    if (result.replayed) {
      if (uploaded) {
        await deleteAvatarObject((uploaded as { storagePath: string }).storagePath);
      }
      return { saved: true };
    }

    if (previousStoragePath && previousStoragePath !== (uploaded as { storagePath: string } | null)?.storagePath) {
      await deleteAvatarObject(previousStoragePath);
    }
    return { saved: true, avatarUrl: result.avatarUrl };
  } catch (err) {
    if (uploaded) {
      await deleteAvatarObject((uploaded as { storagePath: string }).storagePath);
    }
    throw err;
  }
});
