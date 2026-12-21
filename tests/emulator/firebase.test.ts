import { beforeAll, afterAll, describe, it, expect } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  documentId,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { healthResponse } from "../../packages/schemas/src";

const projectId = "demo-billmates";
const authBase = "http://127.0.0.1:9099";
const functionsBase = `http://127.0.0.1:5001/${projectId}/asia-south1`;

interface SyntheticUser {
  uid: string;
  email: string;
  idToken: string;
}

async function createSyntheticAuthUser(
  email: string,
  verified: boolean,
): Promise<SyntheticUser> {
  const password = "TestPassword123!";
  const signUpRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  if (!signUpRes.ok) {
    throw new Error(`Auth signUp failed: ${await signUpRes.text()}`);
  }
  const signUpData = (await signUpRes.json()) as {
    localId: string;
    idToken: string;
  };

  if (!verified) {
    return {
      uid: signUpData.localId,
      email,
      idToken: signUpData.idToken,
    };
  }

  const sendRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestType: "VERIFY_EMAIL",
        idToken: signUpData.idToken,
      }),
    },
  );
  if (!sendRes.ok) {
    throw new Error(`sendOobCode failed: ${await sendRes.text()}`);
  }

  const oobRes = await fetch(
    `${authBase}/emulator/v1/projects/${projectId}/oobCodes`,
  );
  const oobData = (await oobRes.json()) as {
    oobCodes: Array<{ email: string; oobCode: string; requestType: string }>;
  };
  const match = [...oobData.oobCodes]
    .reverse()
    .find(
      (entry) =>
        entry.email.toLowerCase() === email.toLowerCase() &&
        entry.requestType === "VERIFY_EMAIL",
    );
  if (!match) {
    throw new Error(`Missing verification code for ${email}`);
  }

  const verifyRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: match.oobCode }),
    },
  );
  if (!verifyRes.ok) {
    throw new Error(`accounts:update failed: ${await verifyRes.text()}`);
  }

  const signInRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  if (!signInRes.ok) {
    throw new Error(`signInWithPassword failed: ${await signInRes.text()}`);
  }
  const signedIn = (await signInRes.json()) as {
    localId: string;
    idToken: string;
  };
  return {
    uid: signedIn.localId,
    email,
    idToken: signedIn.idToken,
  };
}

async function callFunction<TInput, TResult>(
  name: string,
  idToken: string | null,
  data: TInput,
): Promise<
  | { ok: true; result: TResult }
  | { ok: false; status: number; code: string; message: string }
> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const response = await fetch(`${functionsBase}/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify({ data }),
  });
  const payload = (await response.json()) as {
    result?: TResult;
    error?: { status?: string; message?: string };
  };
  if (response.ok && payload.result !== undefined) {
    return { ok: true, result: payload.result };
  }
  return {
    ok: false,
    status: response.status,
    code: payload.error?.status ?? "UNKNOWN",
    message: payload.error?.message ?? "Request failed",
  };
}

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { host: "127.0.0.1", port: 8080 },
    storage: { host: "127.0.0.1", port: 9199 },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "expenses/lunch"), { totalMinor: 90000 });
    await uploadBytes(
      ref(ctx.storage(), "receipts/lunch.pdf"),
      new Uint8Array([1, 2]),
    );
  });
}, 30000);

afterAll(async () => {
  await env?.cleanup();
});

it.each(["anonymous", "verified"])(
  "denies %s direct database and file access to locked ledger paths",
  async (role) => {
    const ctx =
      role === "anonymous"
        ? env.unauthenticatedContext()
        : env.authenticatedContext("demo-user", { email_verified: true });
    const lunch = doc(ctx.firestore(), "expenses/lunch");
    const receipt = ref(ctx.storage(), "receipts/lunch.pdf");
    await assertFails(getDoc(lunch));
    await assertFails(setDoc(lunch, { totalMinor: 0 }));
    await assertFails(getBytes(receipt));
    await assertFails(uploadBytes(receipt, new Uint8Array([3])));
  },
  20000,
);

it("routes Hosting requests to the health function", async () => {
  const response = await fetch("http://127.0.0.1:5000/api/health");
  expect(response.status).toBe(200);
  expect(healthResponse.parse(await response.json()).ok).toBe(true);
}, 30000);

describe("Phase 2 identity, onboarding, discovery and groups", () => {
  const runId = Date.now().toString(36);
  let unverifiedUser: SyntheticUser;
  let anay: SyntheticUser;
  let priya: SyntheticUser;
  let outsider: SyntheticUser;
  let createdGroupId: string;

  beforeAll(async () => {
    [unverifiedUser, anay, priya, outsider] = await Promise.all([
      createSyntheticAuthUser(`unverified.${runId}@example.com`, false),
      createSyntheticAuthUser(`anay.${runId}@example.com`, true),
      createSyntheticAuthUser(`priya.${runId}@example.com`, true),
      createSyntheticAuthUser(`outsider.${runId}@example.com`, true),
    ]);
  }, 30000);

  it("blocks unverified accounts from onboarding, discovery, groups and direct reads", async () => {
    const callRes = await callFunction(
      "completeOnboarding",
      unverifiedUser.idToken,
      {
        displayName: "Unverified",
        username: `unverified_${runId}`,
        defaultCurrency: "INR",
        themeAccent: "Graphite",
        appearanceMode: "system",
      },
    );
    expect(callRes.ok).toBe(false);
    if (!callRes.ok) {
      expect(callRes.code).toBe("PERMISSION_DENIED");
    }

    const unverifiedCtx = env.authenticatedContext(unverifiedUser.uid, {
      email: unverifiedUser.email,
      email_verified: false,
    });
    await assertFails(
      getDoc(doc(unverifiedCtx.firestore(), "users", unverifiedUser.uid)),
    );
    await assertFails(
      getDoc(doc(unverifiedCtx.firestore(), "profiles", unverifiedUser.uid)),
    );
  });

  it("completes onboarding, rejects duplicate usernames and persists currency & theme", async () => {
    const anayUsername = `anay_${runId}`;
    const priyaUsername = `priya_${runId}`;

    const onboardAnay = await callFunction<
      Record<string, unknown>,
      {
        uid: string;
        username: string;
        defaultCurrency: string;
        themeAccent: string;
        appearanceMode: string;
      }
    >("completeOnboarding", anay.idToken, {
      displayName: "Anay",
      username: anayUsername,
      defaultCurrency: "INR",
      themeAccent: "Teal",
      appearanceMode: "dark",
    });
    expect(onboardAnay.ok).toBe(true);
    if (onboardAnay.ok) {
      expect(onboardAnay.result.defaultCurrency).toBe("INR");
      expect(onboardAnay.result.themeAccent).toBe("Teal");
      expect(onboardAnay.result.appearanceMode).toBe("dark");
    }

    // Duplicate username (case-insensitive) is rejected.
    const dupRes = await callFunction("completeOnboarding", priya.idToken, {
      displayName: "Priya",
      username: anayUsername.toUpperCase(),
      defaultCurrency: "EUR",
      themeAccent: "Graphite",
      appearanceMode: "system",
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.code).toBe("ALREADY_EXISTS");
    }

    // Priya picks manual EUR and completes onboarding.
    const onboardPriya = await callFunction<
      Record<string, unknown>,
      { defaultCurrency: string }
    >("completeOnboarding", priya.idToken, {
      displayName: "Priya",
      username: priyaUsername,
      defaultCurrency: "EUR",
      themeAccent: "Indigo",
      appearanceMode: "light",
    });
    expect(onboardPriya.ok).toBe(true);

    // Security Rules: Anay can read own user doc, Priya cannot read Anay's user doc.
    const anayDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    const priyaDb = env
      .authenticatedContext(priya.uid, { email_verified: true })
      .firestore();

    const priyaUserSnap = await assertSucceeds(
      getDoc(doc(priyaDb, "users", priya.uid)),
    );
    expect(priyaUserSnap.data()?.defaultCurrency).toBe("EUR");
    await assertFails(getDoc(doc(priyaDb, "users", anay.uid)));

    // Direct writes to users, profiles and usernames are always denied.
    await assertFails(
      setDoc(doc(anayDb, "users", anay.uid), { defaultCurrency: "USD" }),
    );
    await assertFails(
      setDoc(doc(anayDb, "profiles", anay.uid), { displayName: "Tampered" }),
    );
    await assertFails(
      setDoc(doc(anayDb, "usernames", anayUsername), { uid: "other" }),
    );

    // Public profile document never exposes email.
    const anayPublicSnap = await assertSucceeds(
      getDoc(doc(priyaDb, "profiles", anay.uid)),
    );
    expect(anayPublicSnap.data()?.email).toBeUndefined();
    expect(anayPublicSnap.data()?.emailLower).toBeUndefined();
  });

  it("discovers profiles by username or exact email without leaking email", async () => {
    const priyaUsername = `priya_${runId}`;
    const byUsername = await callFunction<
      { query: string },
      { profile: Record<string, unknown> | null }
    >("discoverProfile", anay.idToken, {
      query: `@${priyaUsername.toUpperCase()}`,
    });
    expect(byUsername.ok).toBe(true);
    if (byUsername.ok) {
      expect(byUsername.result.profile).toEqual({
        uid: priya.uid,
        displayName: "Priya",
        username: priyaUsername,
        avatarUrl: null,
      });
      expect("email" in (byUsername.result.profile ?? {})).toBe(false);
    }

    const byEmail = await callFunction<
      { query: string },
      { profile: Record<string, unknown> | null }
    >("discoverProfile", anay.idToken, {
      query: priya.email.toUpperCase(),
    });
    expect(byEmail.ok).toBe(true);
    if (byEmail.ok) {
      expect(byEmail.result.profile?.uid).toBe(priya.uid);
      expect("email" in (byEmail.result.profile ?? {})).toBe(false);
    }
  });

  it("creates a minimal group with registered and test members and enforces read boundaries", async () => {
    const fr = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      anay.idToken,
      { targetUid: priya.uid },
    );
    expect(fr.ok).toBe(true);
    if (fr.ok) {
      expect(
        (
          await callFunction("respondFriendRequest", priya.idToken, {
            pairId: fr.result.pairId,
            decision: "accept",
          })
        ).ok,
      ).toBe(true);
    }
    const createRes = await callFunction<
      Record<string, unknown>,
      {
        group: { groupId: string; name: string; defaultCurrency: string };
        members: Array<{ personId: string; kind: string; displayName: string }>;
      }
    >("createGroup", anay.idToken, {
      name: "Goa trip",
      defaultCurrency: "INR",
      simplifyDebts: true,
      members: [
        { kind: "user", uid: priya.uid },
        { kind: "guest", displayName: "Dev" },
      ],
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    createdGroupId = createRes.result.group.groupId;
    expect(createRes.result.members).toHaveLength(3);
    expect(
      createRes.result.members.some(
        (m) => m.kind === "guest" && m.displayName === "Dev",
      ),
    ).toBe(true);

    // Members (Anay & Priya) can query groups and read group members directly.
    const priyaDb = env
      .authenticatedContext(priya.uid, { email_verified: true })
      .firestore();
    const priyaGroups = await assertSucceeds(
      getDocs(
        query(
          collection(priyaDb, "groups"),
          where("memberUids", "array-contains", priya.uid),
          orderBy("updatedAt", "desc"),
        ),
      ),
    );
    expect(priyaGroups.docs.some((d) => d.id === createdGroupId)).toBe(true);

    const membersSnap = await assertSucceeds(
      getDocs(collection(priyaDb, "groups", createdGroupId, "members")),
    );
    expect(membersSnap.size).toBe(3);

    // Outsider cannot read group or its members, and creator cannot write directly.
    const outsiderDb = env
      .authenticatedContext(outsider.uid, { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(outsiderDb, "groups", createdGroupId)));
    await assertFails(
      getDocs(collection(outsiderDb, "groups", createdGroupId, "members")),
    );

    const anayDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(anayDb, "groups", createdGroupId), { name: "Tampered" }),
    );
  });

  it("validates picture content, access and retry keys", async () => {
    const input = {
      groupId: createdGroupId,
      retryKey: crypto.randomUUID(),
      jpeg: null,
    };
    const save = (user: SyntheticUser, data: Record<string, unknown>) =>
      callFunction("setPicture", user.idToken, data);
    expect((await save(unverifiedUser, input)).ok).toBe(false);
    expect((await save(anay, { ...input, jpeg: "/9j/AAAA" })).ok).toBe(false);

    // Upload a real 128x128 JPEG and verify it is stored in Cloud Storage, not inline in Firestore.
    const { default: sharp } = await import("sharp");
    const validJpegBase64 = (
      await sharp({
        create: { width: 128, height: 128, channels: 3, background: { r: 180, g: 180, b: 180 } },
      })
        .jpeg({ quality: 80 })
        .toBuffer()
    ).toString("base64");
    const uploadKey = crypto.randomUUID();
    const uploadRes = await save(priya, {
      groupId: createdGroupId,
      retryKey: uploadKey,
      jpeg: validJpegBase64,
    });
    expect(uploadRes.ok).toBe(true);
    const client = env
      .authenticatedContext(priya.uid, { email_verified: true })
      .firestore();
    const groupAfterUpload = await getDoc(doc(client, "groups", createdGroupId));
    const uploadedUrl = groupAfterUpload.get("avatarUrl") as string;
    expect(typeof uploadedUrl).toBe("string");
    expect(uploadedUrl.startsWith("data:")).toBe(false);
    expect(uploadedUrl).toContain("/v0/b/");
    expect(uploadedUrl).toContain("avatars%2Fgroups%2F");
    expect(groupAfterUpload.get("avatarStoragePath")).toMatch(/^avatars\/groups\//);

    // Removing the picture clears both URL and storage path.
    expect((await save(priya, input)).ok).toBe(true);
    expect((await save(priya, input)).ok).toBe(true);
    expect(
      (await save(priya, { retryKey: input.retryKey, jpeg: null })).ok,
    ).toBe(false);
    expect((await save(anay, { ...input, groupId: "missing" })).ok).toBe(false);
    const groupAfterRemove = await getDoc(doc(client, "groups", createdGroupId));
    expect(groupAfterRemove.get("avatarUrl")).toBeNull();
    expect(groupAfterRemove.get("avatarStoragePath")).toBeNull();
    await assertSucceeds(
      getDocs(
        query(
          collection(client, "profiles"),
          where(documentId(), "in", [anay.uid, priya.uid]),
        ),
      ),
    );
    expect(
      (
        await callFunction("archiveGroup", anay.idToken, {
          groupId: createdGroupId,
        })
      ).ok,
    ).toBe(true);
    expect((await save(priya, input)).ok).toBe(false);
  }, 30000);
});
