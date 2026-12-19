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

function thumbnail(jpeg: string) {
  try {
    const { width, height, data } = decode(Buffer.from(jpeg, "base64"), {
      maxResolutionInMP: 0.02,
      maxMemoryUsageInMB: 4,
      tolerantDecoding: false,
    });
    if (width === PICTURE_SIZE && height === PICTURE_SIZE) {
      // Re-encode only pixels, excluding EXIF, comments and trailing data.
      const image = encode({ width, height, data }, 80);
      return "data:image/jpeg;base64," + image.data.toString("base64");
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
  const avatarUrl = jpeg === null ? null : thumbnail(jpeg);
  await db.runTransaction(async (tx) => {
    const account = (await tx.get(user)).data();
    assertAccountNotClosing(account);
    if (!account?.onboardingCompleted) {
      throw new HttpsError("failed-precondition", "Complete onboarding first.");
    }
    if (group) {
      const record = (await tx.get(group)).data();
      if (!(record?.activeMemberUids ?? record?.memberUids)?.includes(uid)) {
        throw new HttpsError(
          "permission-denied",
          "Active membership required.",
        );
      }
      if (record?.archived) {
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
      return;
    }
    const updatedAt = new Date().toISOString();
    const patch = { avatarUrl, updatedAt };
    if (isPersonalGroup) tx.update(user, { personalGroupAvatarUrl: avatarUrl, updatedAt });
    else if (group) tx.update(group, patch);
    else {
      tx.update(user, patch);
      tx.update(db.collection("profiles").doc(uid), patch);
    }
    tx.create(operation, { digest, updatedAt });
  });
  return { saved: true };
});
