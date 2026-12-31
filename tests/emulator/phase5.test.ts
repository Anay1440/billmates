process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
process.env.GCLOUD_PROJECT ??= "demo-billmates";

import { createHash, randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { cleanupDeletedAccount } from "../../functions/src/api/accountCleanup";
import { executeStageReceipt } from "../../functions/src/api/stagedReceipts";
import { executeCreateExpense } from "../../functions/src/ledger/createExpenseCommand";
import { adminMessaging, db as adminDb } from "../../functions/src/admin";
import { runRecurringExpensesJob } from "../../functions/src/scheduled/recurring";
import {
  processNotificationOutboxItem,
  queueNotificationOutboxEvent,
} from "../../functions/src/triggers/notifications";

const projectId = "demo-billmates";
const authBase = "http://127.0.0.1:9099";
const hostingBase = "http://127.0.0.1:5000";
const functionsBase = `http://127.0.0.1:5001/${projectId}/asia-south1`;

// Minimal valid 1x1 PNG and minimal valid PDF buffers for magic-byte verification.
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const VALID_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "utf8",
);

interface SyntheticUser {
  uid: string;
  email: string;
  idToken: string;
}

async function createUser(
  email: string,
  verify = true,
): Promise<SyntheticUser> {
  const password = "TestPassword123!";
  const signUpRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!signUpRes.ok) {
    throw new Error(`signUp failed: ${await signUpRes.text()}`);
  }
  const signUpData = (await signUpRes.json()) as {
    localId: string;
    idToken: string;
  };
  if (!verify) {
    return { uid: signUpData.localId, email, idToken: signUpData.idToken };
  }

  await fetch(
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
  if (!match) throw new Error(`Missing verification code for ${email}`);

  await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: match.oobCode }),
    },
  );

  const signInRes = await fetch(
    `${authBase}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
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
  idToken: string,
  data: TInput,
): Promise<
  | { ok: true; result: TResult }
  | { ok: false; status: number; code: string; message: string }
> {
  const response = await fetch(`${functionsBase}/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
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

async function issueMcpTokens(args: {
  idToken: string;
  clientName: string;
  accessMode: "read" | "read_write";
  groupAccessMode: "all" | "selected";
  allowedGroupIds?: string[];
}): Promise<{ accessToken: string }> {
  const redirectUri = "http://127.0.0.1:4321/callback";
  const regRes = await fetch(`${hostingBase}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: args.clientName,
      redirect_uris: [redirectUri],
    }),
  });
  const regData = (await regRes.json()) as { client_id: string };
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const consentRes = await callFunction<
    Record<string, unknown>,
    { redirectTo: string }
  >("approveMcpConsent", args.idToken, {
    clientId: regData.client_id,
    redirectUri,
    codeChallenge,
    codeChallengeMethod: "S256",
    accessMode: args.accessMode,
    groupAccessMode: args.groupAccessMode,
    allowedGroupIds: args.allowedGroupIds ?? [],
    state: "p5",
  });
  if (!consentRes.ok) throw new Error(consentRes.message);
  const code = new URL(consentRes.result.redirectTo).searchParams.get("code");

  const tokenRes = await fetch(`${hostingBase}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: regData.client_id,
      code_verifier: codeVerifier,
    }),
  });
  const tokenData = (await tokenRes.json()) as { access_token: string };
  return { accessToken: tokenData.access_token };
}

async function withMcpClient<T>(
  accessToken: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const transport = new StreamableHTTPClientTransport(
    new URL(`${hostingBase}/mcp`),
    {
      requestInit: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    },
  );
  const client = new Client({ name: "p5-test-client", version: "1.0.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

describe("Phase 5 recurring schedules, receipts, comments, guest suppression & account deletion", () => {
  let env: RulesTestEnvironment;
  const runId = Date.now().toString(36);

  let anay: SyntheticUser;
  let priya: SyntheticUser;
  let outsider: SyntheticUser;
  let devUser: SyntheticUser;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId,
      firestore: { host: "127.0.0.1", port: 8080 },
      storage: { host: "127.0.0.1", port: 9199 },
    });

    [anay, priya, outsider, devUser] = await Promise.all([
      createUser(`p5.anay.${runId}@example.com`, true),
      createUser(`p5.priya.${runId}@example.com`, true),
      createUser(`p5.outsider.${runId}@example.com`, true),
      createUser(`p5.dev.${runId}@example.com`, true),
    ]);

    await Promise.all([
      callFunction("completeOnboarding", anay.idToken, {
        displayName: "Anay",
        username: `p5anay_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", priya.idToken, {
        displayName: "Priya",
        username: `p5priya_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", outsider.idToken, {
        displayName: "Outsider",
        username: `p5out_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", devUser.idToken, {
        displayName: "Dev",
        username: `p5dev_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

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

    // Sanity check adminDb shares emulator connection.
    expect(adminDb).toBeDefined();
  });

  it("anonymizes membership even after the user deleted the group", async () => {
    const owner = await createUser(`solo.${runId}@example.com`, true);
    await callFunction("completeOnboarding", owner.idToken, {
      displayName: "Mira", username: "solo_" + runId, defaultCurrency: "INR",
    });
    const created = await callFunction<object, { group: { groupId: string } }>(
      "createGroup", owner.idToken, { name: "Solo" },
    );
    if (!created.ok) throw new Error(created.message);
    const { groupId } = created.result.group;
    expect((await callFunction("deleteGroup", owner.idToken, { groupId })).ok).toBe(true);
    const { anonymizedParticipantId } = await cleanupDeletedAccount(owner.uid);
    const ref = adminDb.collection("groups").doc(groupId);
    expect((await ref.get()).data()).toMatchObject({
      memberCount: 0, deletedBy: anonymizedParticipantId, createdBy: anonymizedParticipantId,
    });
    expect((await ref.collection("members").doc(owner.uid).get()).exists).toBe(false);
  }, 30_000);

  it("sends one shared expense to both devices, respects token changes and device opt-out", async () => {
    const group = await callFunction<Record<string, unknown>, { group: { groupId: string } }>(
      "createGroup", anay.idToken, {
        name: "Push test", defaultCurrency: "INR", members: [{ kind: "user", uid: priya.uid }],
      },
    );
    if (!group.ok) throw new Error("Group creation failed");
    const register = (deviceId: string, token: string, refreshOnly = false) =>
      callFunction("registerPushDevice", priya.idToken, { deviceId, token, refreshOnly });
    expect((await register("android", "old")).ok).toBe(true);
    expect((await register("ios", "apple")).ok).toBe(true);
    expect((await register("android", "new", true)).ok).toBe(true);
    const path = "users/" + priya.uid + "/devices/android";
    const owner = env.authenticatedContext(priya.uid, { email_verified: true }).firestore();
    const other = env.authenticatedContext(anay.uid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(owner, path)));
    await assertFails(getDoc(doc(other, path)));
    const send = vi.spyOn(adminMessaging, "sendEachForMulticast").mockResolvedValue({
      responses: [], successCount: 2, failureCount: 0,
    });
    const create = (retryKey: string) => executeCreateExpense({
      actorUid: anay.uid,
      source: { channel: "web", clientName: "Web", grantId: null },
      rawInput: {
        scopeType: "group", groupId: group.result.group.groupId, description: "Private dinner",
        amountMinor: 120000, currency: "INR", splitMethod: "equal", payerId: anay.uid,
        participantIds: [anay.uid, priya.uid], retryKey,
      },
    });
    try {
      await create("push-first-" + runId);
      await create("push-first-" + runId);
      expect(send).toHaveBeenCalledTimes(1);
      const message = send.mock.calls[0]![0];
      expect(message.tokens.sort()).toEqual(["apple", "new"]);
      expect(message.webpush?.headers?.Urgency).toBe("high");
      expect(message.notification?.title).toBe("New expense added");
      expect(message.notification?.body).toContain("Private dinner");
      expect(message.notification?.body).toContain("1,200");
      expect(message.notification?.body).toContain("added");
      expect(message.data?.kind).toBe("expense");
      expect(JSON.stringify(message.notification).toLowerCase()).not.toContain("billmates");
      await callFunction("unregisterPushDevice", priya.idToken, { deviceId: "android" });
      await register("android", "late", true);
      await create("push-next-" + runId);
      expect(send.mock.calls[1]![0].tokens).toEqual(["apple"]);
    } finally {
      send.mockRestore();
      for (const deviceId of ["android", "ios"]) {
        await callFunction("unregisterPushDevice", priya.idToken, { deviceId, disablePushOptIn: true });
      }
    }
  }, 30000);

  it(
    "posts recurring expenses once on overlapping runs, respects archive/unarchive, and pauses on member departure",
    async () => {
    const groupRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string }; members: Array<{ personId: string }> }
    >("createGroup", anay.idToken, {
      name: `Flat ${runId}`,
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: priya.uid }],
    });
    expect(groupRes.ok).toBe(true);
    if (!groupRes.ok) return;
    const groupId = groupRes.result.group.groupId;

    // Create a schedule starting in the future ("2026-01-31" anchor tested via admin/past or future).
    const futureSchedRes = await callFunction<
      Record<string, unknown>,
      {
        schedule: { scheduleId: string; status: string; nextOccurrenceDate: string };
        initialExpense: null;
      }
    >("createSchedule", anay.idToken, {
      scopeType: "group",
      groupId,
      description: "Internet bill",
      amountMinor: 100000,
      currency: "INR",
      splitMethod: "equal",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      frequency: "monthly",
      firstDate: "2099-01-31",
      timeZone: "UTC",
      retryKey: `sched-future-${runId}`,
    });
    expect(futureSchedRes.ok).toBe(true);
    if (!futureSchedRes.ok) return;
    expect(futureSchedRes.result.initialExpense).toBeNull();
    expect(futureSchedRes.result.schedule.status).toBe("active");
    const schedId = futureSchedRes.result.schedule.scheduleId;

    // Create a second manual-paused schedule to verify unarchive keeps manual pauses paused.
    const manualSchedRes = await callFunction<
      Record<string, unknown>,
      { schedule: { scheduleId: string } }
    >("createSchedule", anay.idToken, {
      scopeType: "group",
      groupId,
      description: "Manual paused maid",
      amountMinor: 50000,
      currency: "INR",
      splitMethod: "equal",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      frequency: "monthly",
      firstDate: "2099-02-01",
      timeZone: "UTC",
      retryKey: `sched-manual-${runId}`,
    });
    expect(manualSchedRes.ok).toBe(true);
    if (!manualSchedRes.ok) return;
    const manualSchedId = manualSchedRes.result.schedule.scheduleId;
    await callFunction("pauseSchedule", anay.idToken, {
      scheduleId: manualSchedId,
    });

    // Backdate futureSched to 2026-01-31 so occurrence 0 (2026-01-31) and occurrence 1 (2026-02-28) are due at 2026-03-01.
    const firestore = getFirestore();
    await firestore.collection("recurringExpenses").doc(schedId).update({
      anchorDate: "2026-01-31",
      nextOccurrenceIndex: 0,
      nextOccurrenceDate: "2026-01-31",
      nextRunAt: "2026-01-31T09:00:00.000Z",
    });

    // Run TWO overlapping recurring jobs concurrently at 2026-02-01T10:00:00Z (only occ 0 due).
    const runAtFeb1 = new Date("2026-02-01T10:00:00.000Z");
    await Promise.all([
      runRecurringExpensesJob(runAtFeb1),
      runRecurringExpensesJob(runAtFeb1),
    ]);

    const afterFeb1Snap = await firestore
      .collection("expenses")
      .where("groupId", "==", groupId)
      .get();
    expect(afterFeb1Snap.size).toBe(1);
    const schedAfterFeb1 = (
      await firestore.collection("recurringExpenses").doc(schedId).get()
    ).data() as Record<string, unknown>;
    expect(schedAfterFeb1.postedCount).toBe(1);
    expect(schedAfterFeb1.nextOccurrenceDate).toBe("2026-02-28");

    // Archive group -> active schedule pauses as "archived", manual schedule stays "manual".
    const archRes = await callFunction("archiveGroup", anay.idToken, {
      groupId,
    });
    expect(archRes.ok).toBe(true);

    const schedWhileArchived = (
      await firestore.collection("recurringExpenses").doc(schedId).get()
    ).data() as Record<string, unknown>;
    expect(schedWhileArchived.status).toBe("paused");
    expect(schedWhileArchived.pausedReason).toBe("archived");

    // Running job during archive posts nothing.
    const archivedRun = await runRecurringExpensesJob(
      new Date("2026-03-05T10:00:00.000Z"),
    );
    expect(archivedRun.postedOccurrences).toBe(0);

    // Unarchive group -> active schedule resumes at the next future date (skipping archived dates!),
    // while manually paused schedule remains paused.
    const unarchRes = await callFunction("unarchiveGroup", priya.idToken, {
      groupId,
    });
    expect(unarchRes.ok).toBe(true);

    const schedAfterUnarch = (
      await firestore.collection("recurringExpenses").doc(schedId).get()
    ).data() as Record<string, unknown>;
    const manualAfterUnarch = (
      await firestore.collection("recurringExpenses").doc(manualSchedId).get()
    ).data() as Record<string, unknown>;
    expect(schedAfterUnarch.status).toBe("active");
    expect(schedAfterUnarch.pausedReason).toBeNull();
    expect(String(schedAfterUnarch.nextOccurrenceDate) > "2026-03-01").toBe(
      true,
    );
    expect(manualAfterUnarch.status).toBe("paused");
    expect(manualAfterUnarch.pausedReason).toBe("manual");

    // Make the schedule due again, then remove Priya -> schedule pauses with "member_left" and notifies creator.
    await callFunction("leaveGroup", priya.idToken, { groupId });
    const schedAfterLeave = (
      await firestore.collection("recurringExpenses").doc(schedId).get()
    ).data() as Record<string, unknown>;
    expect(schedAfterLeave.status).toBe("paused");
    expect(schedAfterLeave.pausedReason).toBe("member_left");

    const anayNotifs = await firestore
      .collection("notifications")
      .where("recipientUid", "==", anay.uid)
      .where("kind", "==", "recurring_paused")
      .get();
    expect(anayNotifs.size).toBeGreaterThanOrEqual(1);

    expect((await callFunction("deleteGroup", priya.idToken, { groupId })).ok).toBe(false);
    expect((await callFunction("deleteGroup", anay.idToken, { groupId })).ok).toBe(true);
    const retained = await firestore.collection("groups").doc(groupId).get();
    expect(retained.data()).toMatchObject({
      archived: true, memberCount: 0, activeMemberUids: [], memberUids: [priya.uid],
    });
    const schedules = await firestore.collection("recurringExpenses").where("groupId", "==", groupId).get();
    expect(schedules.empty).toBe(true);
  }, 30_000);

  it(
    "enforces receipt magic bytes, MCP upload links, SSRF protection, comments & departure cutoff",
    async () => {
    const groupRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", anay.idToken, {
      name: `Receipts ${runId}`,
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: priya.uid }],
    });
    expect(groupRes.ok).toBe(true);
    if (!groupRes.ok) return;
    const groupId = groupRes.result.group.groupId;

    const expRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string } }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId,
      description: "Team dinner",
      amountMinor: 120000,
      currency: "INR",
      splitMethod: "equal",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      retryKey: `rec-exp-${runId}`,
    });
    expect(expRes.ok).toBe(true);
    if (!expRes.ok) return;
    const expenseId = expRes.result.expense.expenseId;

    // 1. Web upload session + invalid magic bytes rejected, valid PNG succeeds.
    const sessRes = await callFunction<
      Record<string, unknown>,
      {
        attachment: { attachmentId: string; status: string };
        uploadToken: string;
        uploadPath: string;
      }
    >("createAttachmentUpload", anay.idToken, {
      expenseId,
      fileName: "dinner.png",
      contentType: "image/png",
      sizeBytes: VALID_PNG_BYTES.length,
      uploadId: `up-png-${runId}`,
    });
    expect(sessRes.ok).toBe(true);
    if (!sessRes.ok) return;
    expect(sessRes.result.attachment.status).toBe("pending");

    const badUpload = await fetch(
      `${hostingBase}${sessRes.result.uploadPath}?token=${encodeURIComponent(sessRes.result.uploadToken)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${anay.idToken}`,
          "Content-Type": "image/png",
        },
        body: Buffer.from("not-actually-a-png"),
      },
    );
    expect(badUpload.status).toBe(400);

    const goodUpload = await fetch(
      `${hostingBase}${sessRes.result.uploadPath}?token=${encodeURIComponent(sessRes.result.uploadToken)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${anay.idToken}`,
          "Content-Type": "image/png",
        },
        body: VALID_PNG_BYTES,
      },
    );
    expect(goodUpload.status).toBe(200);

    // Priya (member) can download receipt; outsider is denied (403).
    const priyaRead = await fetch(
      `${hostingBase}/api/attachments/${expenseId}/${sessRes.result.attachment.attachmentId}`,
      { headers: { Authorization: `Bearer ${priya.idToken}` } },
    );
    expect(priyaRead.status).toBe(200);
    const outsiderRead = await fetch(
      `${hostingBase}/api/attachments/${expenseId}/${sessRes.result.attachment.attachmentId}`,
      { headers: { Authorization: `Bearer ${outsider.idToken}` } },
    );
    expect(outsiderRead.status).toBe(403);

    // 2. MCP add_attachment fallback link & SSRF rejection + PDF upload.
    const { accessToken } = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "ChatGPT",
      accessMode: "read_write",
      groupAccessMode: "all",
    });

    await withMcpClient(accessToken, async (client) => {
      const ssrfRes = await client.callTool({
        name: "add_attachment",
        arguments: {
          expenseId,
          fileName: "ssrf.pdf",
          contentType: "application/pdf",
          fileUrl: "http://169.254.169.254/latest/meta-data",
        },
      });
      expect(ssrfRes.isError).toBe(true);
      expect(ssrfRes.structuredContent).toMatchObject({
        status: "failed",
        reason: "FILE_URL_NOT_TRUSTED",
      });

      const pendingRes = await client.callTool({
        name: "add_attachment",
        arguments: {
          expenseId,
          fileName: "invoice.pdf",
          contentType: "application/pdf",
        },
      });
      expect(pendingRes.isError).not.toBe(true);
      const sc = pendingRes.structuredContent as {
        status: string;
        uploadUrl: string;
        attachment: { attachmentId: string };
      };
      expect(sc.status).toBe("pending");
      expect(sc).toMatchObject({
        reason: "FILE_CONTENT_NOT_PROVIDED",
        requiresUserAction: true,
      });
      const token = new URL(sc.uploadUrl).searchParams.get("token")!;
      const pdfUp = await fetch(
        `${hostingBase}/api/attachments/upload?token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${anay.idToken}`,
            "Content-Type": "application/pdf",
          },
          body: VALID_PDF_BYTES,
        },
      );
      expect(pdfUp.status).toBe(200);

      // MCP can download PDF with MCP bearer token.
      const mcpPdfGet = await fetch(
        `${hostingBase}/api/attachments/${expenseId}/${sc.attachment.attachmentId}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      expect(mcpPdfGet.status).toBe(200);

      // Pre-departure comment via MCP.
      const cmt1 = await client.callTool({
        name: "add_comment",
        arguments: {
          expenseId,
          body: "Before Priya left",
        },
      });
      expect(cmt1.isError).not.toBe(true);
    });

    // Priya leaves group, then Anay adds a post-departure comment & receipt.
    await callFunction("leaveGroup", priya.idToken, { groupId });

    const postLeaveCmt = await callFunction("addComment", anay.idToken, {
      expenseId,
      body: "Secret post-departure note",
    });
    expect(postLeaveCmt.ok).toBe(true);

    const postLeaveSess = await callFunction<
      Record<string, unknown>,
      {
        attachment: { attachmentId: string };
        uploadToken: string;
        uploadPath: string;
      }
    >("createAttachmentUpload", anay.idToken, {
      expenseId,
      fileName: "after-leave.png",
      contentType: "image/png",
      sizeBytes: VALID_PNG_BYTES.length,
      uploadId: `up-after-${runId}`,
    });
    expect(postLeaveSess.ok).toBe(true);
    if (!postLeaveSess.ok) return;
    await fetch(
      `${hostingBase}${postLeaveSess.result.uploadPath}?token=${encodeURIComponent(postLeaveSess.result.uploadToken)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${anay.idToken}`,
          "Content-Type": "image/png",
        },
        body: VALID_PNG_BYTES,
      },
    );

    // Former member Priya cannot read post-departure receipt bytes or post-departure comments.
    const priyaBlockedFile = await fetch(
      `${hostingBase}/api/attachments/${expenseId}/${postLeaveSess.result.attachment.attachmentId}`,
      { headers: { Authorization: `Bearer ${priya.idToken}` } },
    );
    expect(priyaBlockedFile.status).toBe(403);

    const priyaFs = env.authenticatedContext(priya.uid, {
      email: priya.email,
      email_verified: true,
    }).firestore();

    await assertSucceeds(
      getDocs(
        query(
          collection(priyaFs, "expenses", expenseId, "comments"),
          where("authorizedUids", "array-contains", priya.uid),
          orderBy("createdAt", "asc"),
        ),
      ),
    ).then((snap) => {
      const bodies = snap.docs.map((d) => d.data().body);
      expect(bodies).toContain("Before Priya left");
      expect(bodies).not.toContain("Secret post-departure note");
    });

    // Former member cannot add new comments; archived group blocks comments too.
    const priyaPostCmt = await callFunction("addComment", priya.idToken, {
      expenseId,
      body: "Former member trying to comment",
    });
    expect(priyaPostCmt.ok).toBe(false);

    await callFunction("archiveGroup", anay.idToken, { groupId });
    const archivedCmt = await callFunction("addComment", anay.idToken, {
      expenseId,
      body: "Should fail when archived",
    });
    expect(archivedCmt.ok).toBe(false);
  }, 30_000);

  it(
    "keeps delayed guest notifications suppressed after claiming while delivering post-claim events",
    async () => {
    const guestRes = await callFunction<
      Record<string, unknown>,
      { guestId: string }
    >("createGuest", anay.idToken, {
      displayName: "Dev Guest",
    });
    expect(guestRes.ok).toBe(true);
    if (!guestRes.ok) return;
    const guestId = guestRes.result.guestId;

    // Queue a delayed notification event that occurred BEFORE Dev claims the guest.
    const preClaimTime = new Date(Date.now() - 60_000).toISOString();
    const delayedOutboxId = await queueNotificationOutboxEvent({
      targetGuestId: guestId,
      kind: "expense",
      title: "Historical lunch",
      body: "Should stay suppressed after claim",
      scopeId: "standalone_test",
      relatedId: "exp_preclaim",
      eventOccurredAt: preClaimTime,
    });

    // Invite & claim Dev's guest history.
    const invRes = await callFunction<
      Record<string, unknown>,
      { inviteId: string }
    >("createInvitation", anay.idToken, {
      kind: "guest_claim",
      guestId,
      invitedEmail: devUser.email,
    });
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;

    const claimRes = await callFunction("claimInvitation", devUser.idToken, {
      inviteId: invRes.result.inviteId,
    });
    expect(claimRes.ok).toBe(true);

    // Process the delayed notification AFTER claim -> must stay suppressed!
    const delayedOutcome = await processNotificationOutboxItem(delayedOutboxId);
    expect(delayedOutcome.status).toBe("suppressed");

    const postClaimTime = new Date(Date.now() + 5_000).toISOString();
    const postOutboxId = await queueNotificationOutboxEvent({
      recipientUid: devUser.uid,
      kind: "expense",
      title: "Post-claim expense",
      body: "Should be delivered",
      scopeId: "standalone_test",
      relatedId: "exp_postclaim",
      eventOccurredAt: postClaimTime,
    });
    const postOutcome = await processNotificationOutboxItem(postOutboxId);
    expect(postOutcome.status).toBe("delivered");

    const firestore = getFirestore();
    const devNotifs = await firestore
      .collection("notifications")
      .where("recipientUid", "==", devUser.uid)
      .get();
    const titles = devNotifs.docs.map((d) => d.data().title);
    expect(titles).not.toContain("Historical lunch");
    expect(titles).toContain("Post-claim expense");
  }, 30_000);

  it(
    "deletes private data & credentials while anonymizing shared history and receipts under Deleted user",
    async () => {
    const victimEmail = `p5.victim.${runId}@example.com`;
    const victim = await createUser(victimEmail, true);
    const victimUsername = `p5victim_${runId}`;
    await callFunction("completeOnboarding", victim.idToken, {
      displayName: "Victim Name",
      username: victimUsername,
      defaultCurrency: "INR",
    });

    // 1. Private ₹150 coffee expense + private receipt.
    const privateExpRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string } }
    >("createExpense", victim.idToken, {
      scopeType: "personal",
      description: "Private coffee",
      amountMinor: 15000,
      currency: "INR",
      splitMethod: "equal",
      category: "Food & Dining",
      tags: ["solo"],
      retryKey: `priv-coffee-${runId}`,
    });
    expect(privateExpRes.ok).toBe(true);
    if (!privateExpRes.ok) return;
    const privExpId = privateExpRes.result.expense.expenseId;

    const privAttSess = await callFunction<
      Record<string, unknown>,
      {
        attachment: { attachmentId: string };
        uploadToken: string;
        uploadPath: string;
      }
    >("createAttachmentUpload", victim.idToken, {
      expenseId: privExpId,
      fileName: "coffee.png",
      contentType: "image/png",
      sizeBytes: VALID_PNG_BYTES.length,
      uploadId: `priv-att-${runId}`,
    });
    expect(privAttSess.ok).toBe(true);
    if (!privAttSess.ok) return;
    await fetch(
      `${hostingBase}${privAttSess.result.uploadPath}?token=${encodeURIComponent(privAttSess.result.uploadToken)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${victim.idToken}`,
          "Content-Type": "image/png",
        },
        body: VALID_PNG_BYTES,
      },
    );

    // 2. Shared ₹600 standalone expense (Victim paid ₹600, Priya owes ₹300) + comment + shared receipt.
    const sharedExpRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string } }
    >("createExpense", victim.idToken, {
      scopeType: "standalone",
      description: "Shared cab",
      amountMinor: 60000,
      currency: "INR",
      splitMethod: "equal",
      payerId: victim.uid,
      participantIds: [victim.uid, priya.uid],
      retryKey: `shared-cab-${runId}`,
    });
    expect(sharedExpRes.ok).toBe(true);
    if (!sharedExpRes.ok) return;
    const sharedExpId = sharedExpRes.result.expense.expenseId;

    await callFunction("addComment", victim.idToken, {
      expenseId: sharedExpId,
      body: "Split the airport cab",
    });

    const sharedAttSess = await callFunction<
      Record<string, unknown>,
      {
        attachment: { attachmentId: string };
        uploadToken: string;
        uploadPath: string;
      }
    >("createAttachmentUpload", victim.idToken, {
      expenseId: sharedExpId,
      fileName: "cab.pdf",
      contentType: "application/pdf",
      sizeBytes: VALID_PDF_BYTES.length,
      uploadId: `shared-att-${runId}`,
    });
    expect(sharedAttSess.ok).toBe(true);
    if (!sharedAttSess.ok) return;
    await fetch(
      `${hostingBase}${sharedAttSess.result.uploadPath}?token=${encodeURIComponent(sharedAttSess.result.uploadToken)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${victim.idToken}`,
          "Content-Type": "application/pdf",
        },
        body: VALID_PDF_BYTES,
      },
    );

    // Issue an MCP token for Victim to verify deletion revokes it.
    const victimMcp = await issueMcpTokens({
      idToken: victim.idToken,
      clientName: "VictimAssistant",
      accessMode: "read_write",
      groupAccessMode: "all",
    });

    // Execute account deletion (victim just signed in so auth_time is recent).
    const delRes = await callFunction<
      Record<string, unknown>,
      { deleted: boolean; anonymizedParticipantId: string }
    >("deleteAccount", victim.idToken, {
      confirmationText: "DELETE",
    });
    expect(delRes.ok).toBe(true);
    if (!delRes.ok) return;
    const anonId = delRes.result.anonymizedParticipantId;

    const firestore = getFirestore();
    for (const [collection, field] of [["operations", "actorUid"], ["oauthCodes", "uid"], ["attachmentUploadSessions", "uid"]] as const) {
      expect((await firestore.collection(collection).where(field, "==", victim.uid).limit(1).get()).empty).toBe(true);
    }
    // Private expense, profile, user doc & MCP connection are gone.
    expect(
      (await firestore.collection("expenses").doc(privExpId).get()).exists,
    ).toBe(false);
    expect(
      (await firestore.collection("profiles").doc(victim.uid).get()).exists,
    ).toBe(false);
    expect(
      (await firestore.collection("users").doc(victim.uid).get()).exists,
    ).toBe(false);
    expect(
      (await firestore.collection("usernames").doc(victimUsername).get())
        .exists,
    ).toBe(false);

    // Victim's MCP token fails.
    const mcpAfterDel = await fetch(`${hostingBase}/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${victimMcp.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "list_groups", arguments: {} },
      }),
    });
    expect(mcpAfterDel.status).toBe(401);

    // Shared expense, ₹300 balance, comment & receipt remain for Priya under "Deleted user".
    const sharedSnap = await firestore
      .collection("expenses")
      .doc(sharedExpId)
      .get();
    expect(sharedSnap.exists).toBe(true);
    const sharedData = sharedSnap.data() as Record<string, unknown>;
    expect(sharedData.createdBy).toBe(anonId);
    expect(sharedData.createdByName).toBe("Deleted user");
    expect(sharedData.authorizedUids).not.toContain(victim.uid);

    const priyaFs = env.authenticatedContext(priya.uid, {
      email: priya.email,
      email_verified: true,
    }).firestore();

    const priyaCmtSnap = await assertSucceeds(
      getDocs(
        query(
          collection(priyaFs, "expenses", sharedExpId, "comments"),
          where("authorizedUids", "array-contains", priya.uid),
        ),
      ),
    );
    expect(priyaCmtSnap.docs[0]?.data().authorName).toBe("Deleted user");
    expect(priyaCmtSnap.docs[0]?.data().authorId).toBe(anonId);

    const priyaBalSnap = await assertSucceeds(
      getDocs(
        query(
          collection(priyaFs, "pairBalances"),
          where("authorizedUids", "array-contains", priya.uid),
        ),
      ),
    );
    const cabPair = priyaBalSnap.docs
      .map((d) => d.data())
      .find(
        (p) => p.personLow === anonId || p.personHigh === anonId,
      );
    expect(cabPair).toBeDefined();
    expect(
      cabPair?.personLow === anonId ? cabPair.personLowName : cabPair?.personHighName,
    ).toBe("Deleted user");

    // Priya can still open the shared receipt; outsider still cannot.
    const priyaSharedReceipt = await fetch(
      `${hostingBase}/api/attachments/${sharedExpId}/${sharedAttSess.result.attachment.attachmentId}`,
      { headers: { Authorization: `Bearer ${priya.idToken}` } },
    );
    expect(priyaSharedReceipt.status).toBe(200);
    const outsiderSharedReceipt = await fetch(
      `${hostingBase}/api/attachments/${sharedExpId}/${sharedAttSess.result.attachment.attachmentId}`,
      { headers: { Authorization: `Bearer ${outsider.idToken}` } },
    );
    expect(outsiderSharedReceipt.status).toBe(403);

    // Re-registering the same email yields a new UID with zero access to the deleted account's history.
    const reregistered = await createUser(victimEmail, true);
    expect(reregistered.uid).not.toBe(victim.uid);
    const reregFs = env.authenticatedContext(reregistered.uid, {
      email: victimEmail,
      email_verified: true,
    }).firestore();
    await assertFails(
      getDoc(doc(reregFs, "expenses", sharedExpId)),
    );
  }, 30_000);

  it("stages original native file bytes and replays without refetching the temporary URL", async () => {
    const url = "https://oaisdmntprcentralindia.blob.core.windows.net/synthetic/receipt.pdf?sig=fixture";
    const fetchOriginal = globalThis.fetch;
    let downloads = 0;
    const mock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        if (input !== url) return fetchOriginal(input, init);
        downloads++;
        return new Response(VALID_PDF_BYTES);
      });
    try {
      const args = {
        actorUid: anay.uid,
        grantId: "synthetic",
        uploadId: runId,
        fileName: "native.pdf",
        fileUrl: url,
      };
      const { receipt } = await executeStageReceipt(args);
      expect(receipt).toMatchObject({
        contentType: "application/pdf",
        sizeBytes: VALID_PDF_BYTES.length,
      });
      expect(JSON.stringify(receipt)).not.toContain(url);
      expect((await executeStageReceipt(args)).replayed).toBe(true);
      expect(downloads).toBe(1);
      await expect(
        executeStageReceipt({ ...args, grantId: "another" }),
      ).rejects.toMatchObject({ code: "permission-denied" });
    } finally {
      mock.mockRestore();
    }
  });

  it(
    "supports upload_receipt -> create_expense (receiptId) and inline dataBase64 on add_attachment via MCP",
    async () => {
      const groupRes = await callFunction<
        Record<string, unknown>,
        { group: { groupId: string } }
      >("createGroup", anay.idToken, {
        name: `Chat Receipts ${runId}`,
        defaultCurrency: "INR",
        members: [{ kind: "user", uid: priya.uid }],
      });
      expect(groupRes.ok).toBe(true);
      if (!groupRes.ok) return;
      const groupId = groupRes.result.group.groupId;

      const { accessToken } = await issueMcpTokens({
        idToken: anay.idToken,
        clientName: "Gemini",
        accessMode: "read_write",
        groupAccessMode: "all",
      });

      await withMcpClient(accessToken, async (client) => {
        const descriptor = (await client.listTools()).tools.find(
          (t) => t.name === "upload_receipt",
        );
        expect(descriptor?._meta?.["openai/fileParams"]).toEqual(["file"]);
        expect(descriptor?.inputSchema.properties?.file).toMatchObject({
          required: ["download_url", "file_id"],
          properties: {
            file_name: { type: "string" },
            mime_type: { type: "string" },
          },
        });
        const untrusted = await client.callTool({
          name: "upload_receipt",
          arguments: {
            file: {
              file_id: "synthetic",
              download_url: "https://example.invalid/file",
            },
          },
        });
        expect(untrusted.structuredContent).toMatchObject({
          status: "failed",
          reason: "FILE_URL_NOT_TRUSTED",
        });
        const invalidRes = await client.callTool({
          name: "upload_receipt",
          arguments: {
            fileName: "fake.png",
            contentType: "image/png",
            dataBase64: Buffer.from("not-a-png").toString("base64"),
          },
        });
        expect(invalidRes.isError).toBe(true);

        const uploadKey = `rcpt-key-${runId}`;
        const stagedRes = await client.callTool({
          name: "upload_receipt",
          arguments: {
            fileName: "cafe-bill.png",
            dataBase64: `data:image/png;base64,${VALID_PNG_BYTES.toString("base64")}`,
            uploadId: uploadKey,
          },
        });
        expect(stagedRes.isError).not.toBe(true);
        const stagedSc = stagedRes.structuredContent as {
          receiptId: string;
          status: string;
          contentType: string;
        };
        expect(stagedSc.receiptId).toMatch(/^rcpt_/);
        expect(stagedSc.status).toBe("ready");
        expect(stagedSc.contentType).toBe("image/png");

        // Idempotent retry returns the same receiptId.
        const retryRes = await client.callTool({
          name: "upload_receipt",
          arguments: {
            fileName: "cafe-bill.png",
            dataBase64: `data:image/png;base64,${VALID_PNG_BYTES.toString("base64")}`,
            uploadId: uploadKey,
          },
        });
        expect(retryRes.isError).not.toBe(true);
        const retrySc = retryRes.structuredContent as {
          receiptId: string;
          replayed: boolean;
        };
        expect(retrySc.receiptId).toBe(stagedSc.receiptId);
        expect(retrySc.replayed).toBe(true);

        // Two-step flow: create expense referencing the uploaded receiptId.
        const createRes = await client.callTool({
          name: "create_expense",
          arguments: {
            scopeType: "group",
            groupId,
            description: "Cafe lunch",
            amountMinor: 65000,
            currency: "INR",
            splitMethod: "equal",
            attachments: [{ receiptId: stagedSc.receiptId }],
            retryKey: `chat-rcpt-exp-${runId}`,
          },
        });
        expect(createRes.isError).not.toBe(true);
        const createSc = createRes.structuredContent as {
          expense: { expenseId: string };
          attachments: Array<{ attachmentId: string; status: string }>;
        };
        expect(createSc.attachments).toHaveLength(1);
        expect(createSc.attachments[0]?.status).toBe("ready");

        const downloadedPng = await fetch(
          `${hostingBase}/api/attachments/${createSc.expense.expenseId}/${createSc.attachments[0]!.attachmentId}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        expect(downloadedPng.status).toBe(200);
        const downloadedBytes = Buffer.from(await downloadedPng.arrayBuffer());
        expect(downloadedBytes.equals(VALID_PNG_BYTES)).toBe(true);

        // One-step inline flow on add_attachment using raw base64 PDF.
        const inlineRes = await client.callTool({
          name: "add_attachment",
          arguments: {
            expenseId: createSc.expense.expenseId,
            fileName: "gst-invoice.pdf",
            contentType: "application/pdf",
            dataBase64: VALID_PDF_BYTES.toString("base64"),
          },
        });
        expect(inlineRes.isError).not.toBe(true);
        const inlineSc = inlineRes.structuredContent as {
          status: string;
          attachment: { attachmentId: string; contentType: string };
        };
        expect(inlineSc.status).toBe("ready");
        expect(inlineSc.attachment.contentType).toBe("application/pdf");

        const downloadedPdf = await fetch(
          `${hostingBase}/api/attachments/${createSc.expense.expenseId}/${inlineSc.attachment.attachmentId}`,
          { headers: { Authorization: `Bearer ${priya.idToken}` } },
        );
        expect(downloadedPdf.status).toBe(200);
        const expenseId = createSc.expense.expenseId;
        const target = {
          expenseId,
          attachmentId: inlineSc.attachment.attachmentId,
        };
        const call = async (name: string, args: Record<string, unknown>) => {
          const response = await client.callTool({ name, arguments: args });
          return {
            isError: response.isError,
            structuredContent: response.structuredContent as Record<
              string,
              unknown
            >,
          };
        };
        expect(
          (await call("get_attachment_status", target)).structuredContent,
        ).toMatchObject({ status: "ready" });
        expect((await call("cancel_pending_attachment", target)).isError).toBe(
          true,
        );
        const page = await call("list_attachments", { expenseId, limit: 1 });
        expect(page.structuredContent).toMatchObject({
          attachments: [{ status: "ready" }],
          nextCursor: expect.any(String),
        });
        const next = await call("list_attachments", {
          expenseId,
          cursor: page.structuredContent?.nextCursor,
        });
        expect(next.structuredContent).toMatchObject({
          attachments: [{ status: "ready" }],
          nextCursor: null,
        });
        const pendingArgs = {
          expenseId,
          fileName: "unknown.pdf",
          contentType: "application/pdf",
          uploadId: "cancel-me",
        };
        const pending = await call("add_attachment", pendingArgs);
        const cancelTarget = {
          expenseId,
          attachmentId: (
            pending.structuredContent?.attachment as { attachmentId: string }
          ).attachmentId,
        };
        expect(
          (await call("cancel_pending_attachment", cancelTarget))
            .structuredContent,
        ).toMatchObject({ status: "cancelled" });
        expect((await call("get_attachment_status", cancelTarget)).isError).toBe(
          true,
        );
        await call("add_attachment", pendingArgs);
        const stale = new URL(String(pending.structuredContent?.uploadUrl));
        const staleResult = await fetch(
          hostingBase + "/api/attachments/upload" + stale.search,
          {
            method: "POST",
            body: VALID_PDF_BYTES,
            headers: {
              Authorization: "Bearer " + anay.idToken,
              "Content-Type": "application/pdf",
            },
          },
        );
        expect(staleResult.ok).toBe(false);
        const read = await issueMcpTokens({
          idToken: anay.idToken,
          clientName: "Reader",
          accessMode: "read",
          groupAccessMode: "all",
        });
        await withMcpClient(read.accessToken, async (reader) => {
          expect(
            (
              await reader.callTool({
                name: "delete_attachment",
                arguments: target,
              })
            ).isError,
          ).toBe(true);
          expect(
            (
              await reader.callTool({
                name: "get_attachment_status",
                arguments: target,
              })
            ).structuredContent,
          ).toMatchObject({ status: "ready" });
        });
        const approval = await call("delete_attachment", target);
        expect(approval.structuredContent).toMatchObject({
          requiresApproval: true,
        });
        const approvalId = approval.structuredContent?.approvalId;
        expect(
          (await call("delete_attachment", { ...target, approvalId })).isError,
        ).toBe(true);
        expect(
          (
            await callFunction("approveMcpAction", anay.idToken, {
              approvalId,
              decision: "approve",
            })
          ).ok,
        ).toBe(true);
        expect(
          (
            await call("delete_attachment", {
              expenseId,
              attachmentId: createSc.attachments[0]!.attachmentId,
              approvalId,
            })
          ).isError,
        ).toBe(true);
        expect(
          (await call("delete_attachment", { ...target, approvalId }))
            .structuredContent,
        ).toMatchObject({ deleted: true });
        expect((await call("get_attachment_status", target)).isError).toBe(true);
        const mixed = {
          groupId,
          amountMinor: 500,
          description: "Mixed receipts",
          retryKey: "mixed-" + runId,
          attachments: [
            {
              fileName: "bill.pdf",
              contentType: "application/pdf",
              fileUrl: "https://example.invalid/file",
            },
            {
              fileName: "invalid.pdf",
              contentType: "application/pdf",
              dataBase64: "bm9wZQ==",
            },
          ],
        };
        const saved = await call("create_expense", mixed);
        expect(saved.structuredContent).toMatchObject({
          expenseSaved: true,
          attachmentResults: [
            { status: "pending", reason: "FILE_URL_NOT_TRUSTED" },
            { status: "failed", reason: "INVALID_FILE_FORMAT" },
          ],
        });
        expect(
          (await call("create_expense", mixed)).structuredContent?.attachments,
        ).toEqual(saved.structuredContent?.attachments);
      });
    },
    30_000,
  );
});
