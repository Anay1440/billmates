import { normalizeUsername } from "@billmates/core";
import {
  completeOnboardingInputSchema,
  discoverProfileInputSchema,
  discoverProfileResultSchema,
  publicProfileSchema,
  updateProfileInputSchema,
  userAccountSchema,
  type PublicProfile,
} from "@billmates/schemas";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db, adminAuth } from "../admin";
import { buildDeletedParticipantId } from "../common/accountDeletionHelpers";
import { assertAccountNotClosing, parseInput, requireVerifiedUser } from "../common/auth";
export { cleanupDeletedAccount } from "./accountCleanup";
export * from "./accountDeletion";
export { buildDeletedParticipantId };

function toPublicProfile(data: Record<string, unknown> | undefined): PublicProfile | null {
  if (!data) return null;
  const parsed = publicProfileSchema.safeParse({
    uid: data.uid,
    displayName: data.displayName,
    username: data.username,
    avatarUrl: data.avatarUrl ?? null,
  });
  return parsed.success ? parsed.data : null;
}

export const completeOnboarding = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  const input = parseInput(completeOnboardingInputSchema, request.data);
  // A cached ID token can outlive deletion of its Auth identity.
  const identity = await adminAuth.getUser(actor.uid).catch((error: unknown) => {
    if (error && typeof error === "object" && "code" in error && error.code === "auth/user-not-found")
      return null;
    throw error;
  });
  if (!identity || identity.disabled || !identity.emailVerified)
    throw new HttpsError("permission-denied", "Sign in with an active verified account.");
  const usernameLower = normalizeUsername(input.username);
  const now = new Date().toISOString();

  const account = await db.runTransaction(async (tx) => {
    const userRef = db.collection("users").doc(actor.uid);
    const usernameRef = db.collection("usernames").doc(usernameLower);
    const profileRef = db.collection("profiles").doc(actor.uid);

    const [userSnap, usernameSnap] = await Promise.all([tx.get(userRef), tx.get(usernameRef)]);

    if (userSnap.exists && userSnap.data()?.onboardingCompleted === true) {
      throw new HttpsError("failed-precondition", "Onboarding is already completed.");
    }

    if (usernameSnap.exists && usernameSnap.data()?.uid !== actor.uid) {
      throw new HttpsError("already-exists", "That username is already taken.");
    }

    const savedAccount = userAccountSchema.parse({
      uid: actor.uid,
      email: actor.email,
      displayName: input.displayName,
      username: usernameLower,
      defaultCurrency: input.defaultCurrency,
      themeAccent: input.themeAccent,
      appearanceMode: input.appearanceMode,
      avatarUrl: actor.avatarUrl,
      onboardingCompleted: true,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(usernameRef, {
      uid: actor.uid,
      username: usernameLower,
      createdAt: now,
    });

    tx.set(userRef, {
      ...savedAccount,
      emailLower: actor.email ? actor.email.trim().toLowerCase() : null,
      usernameLower,
    });

    // Keep discoverable profiles strictly free of email and private data.
    tx.set(profileRef, {
      uid: actor.uid,
      displayName: input.displayName,
      username: usernameLower,
      usernameLower,
      avatarUrl: actor.avatarUrl,
      updatedAt: now,
    });

    return savedAccount;
  });

  return account;
});

export async function executeUpdateProfile(args: {
  actorUid: string;
  actorEmail: string | null;
  actorAvatarUrl: string | null;
  rawInput: unknown;
}) {
  const input = parseInput(updateProfileInputSchema, args.rawInput);
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const userRef = db.collection("users").doc(args.actorUid);
    const profileRef = db.collection("profiles").doc(args.actorUid);
    const userSnap = await tx.get(userRef);

    if (!userSnap.exists || userSnap.data()?.onboardingCompleted !== true) {
      throw new HttpsError("failed-precondition", "Complete onboarding before updating your profile.");
    }

    const current = userSnap.data() as Record<string, unknown>;
    assertAccountNotClosing(current);
    const currentUsername = String(current.usernameLower ?? current.username);
    const nextUsername = input.username ? normalizeUsername(input.username) : currentUsername;
    const usernameChanged = nextUsername !== currentUsername;

    const nextUsernameRef = db.collection("usernames").doc(nextUsername);
    if (usernameChanged) {
      const nextUsernameSnap = await tx.get(nextUsernameRef);
      if (nextUsernameSnap.exists && nextUsernameSnap.data()?.uid !== args.actorUid) {
        throw new HttpsError("already-exists", "That username is already taken.");
      }
    }

    const updatedAccount = userAccountSchema.parse({
      uid: args.actorUid,
      email: (current.email as string | null | undefined) ?? args.actorEmail,
      pushOptIn: current.pushOptIn,
      displayName: input.displayName ?? current.displayName,
      username: nextUsername,
      defaultCurrency: input.defaultCurrency ?? current.defaultCurrency,
      themeAccent: input.themeAccent ?? current.themeAccent,
      appearanceMode: input.appearanceMode ?? current.appearanceMode,
      avatarUrl: current.avatarUrl === undefined ? args.actorAvatarUrl : current.avatarUrl,
      onboardingCompleted: true,
      customCategories: Array.isArray(current.customCategories) ? current.customCategories : [],
      claimedGuestIds: Array.isArray(current.claimedGuestIds) ? current.claimedGuestIds : [],
      createdAt: String(current.createdAt ?? now),
      updatedAt: now,
    });

    if (usernameChanged) {
      tx.delete(db.collection("usernames").doc(currentUsername));
      tx.set(nextUsernameRef, {
        uid: args.actorUid,
        username: nextUsername,
        createdAt: now,
      });
    }

    tx.update(userRef, {
      displayName: updatedAccount.displayName,
      username: updatedAccount.username,
      usernameLower: nextUsername,
      defaultCurrency: updatedAccount.defaultCurrency,
      themeAccent: updatedAccount.themeAccent,
      appearanceMode: updatedAccount.appearanceMode,
      updatedAt: now,
    });

    tx.set(profileRef, {
      uid: args.actorUid,
      displayName: updatedAccount.displayName,
      username: updatedAccount.username,
      usernameLower: nextUsername,
      avatarUrl: updatedAccount.avatarUrl,
      updatedAt: now,
    });

    return updatedAccount;
  });
}

export const updateProfile = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  return executeUpdateProfile({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorAvatarUrl: actor.avatarUrl,
    rawInput: request.data,
  });
});

export const discoverProfile = onCall({ invoker: "public" }, async (request) => {
  requireVerifiedUser(request);
  const { query } = parseInput(discoverProfileInputSchema, request.data);
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();

  if (trimmed.includes("@") && !trimmed.startsWith("@")) {
    const usersSnap = await db.collection("users").where("emailLower", "==", lower).limit(1).get();
    const matchedUid = usersSnap.docs[0]?.id;
    if (!matchedUid) {
      return discoverProfileResultSchema.parse({ profile: null });
    }
    const profileSnap = await db.collection("profiles").doc(matchedUid).get();
    return discoverProfileResultSchema.parse({
      profile: toPublicProfile(profileSnap.data()),
    });
  }

  const usernameLower = normalizeUsername(trimmed);
  if (!usernameLower) {
    return discoverProfileResultSchema.parse({ profile: null });
  }
  const usernameSnap = await db.collection("usernames").doc(usernameLower).get();
  const matchedUid = usernameSnap.data()?.uid;
  if (typeof matchedUid !== "string") {
    return discoverProfileResultSchema.parse({ profile: null });
  }
  const profileSnap = await db.collection("profiles").doc(matchedUid).get();
  return discoverProfileResultSchema.parse({
    profile: toPublicProfile(profileSnap.data()),
  });
});
