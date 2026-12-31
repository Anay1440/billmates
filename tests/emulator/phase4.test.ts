import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const projectId = "demo-billmates";
const authBase = "http://127.0.0.1:9099";
const hostingBase = "http://127.0.0.1:5000";
const functionsBase = `http://127.0.0.1:5001/${projectId}/asia-south1`;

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
    return {
      uid: signUpData.localId,
      email,
      idToken: signUpData.idToken,
    };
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
    state: "p4",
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
  const client = new Client({ name: "p4-test-client", version: "1.0.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

describe("Phase 4 complete ledger, membership, MCP tools, departure cutoff & scale", () => {
  let env: RulesTestEnvironment;
  const runId = Date.now().toString(36);

  let anay: SyntheticUser;
  let priya: SyntheticUser;
  let dev: SyntheticUser;
  let wrongEmailUser: SyntheticUser;
  let unverifiedDev: SyntheticUser;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId,
      firestore: { host: "127.0.0.1", port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(":").at(-1) ?? 8080) },
      storage: { host: "127.0.0.1", port: 9199 },
    });

    [anay, priya, dev, wrongEmailUser, unverifiedDev] = await Promise.all([
      createUser(`p4.anay.${runId}@example.com`, true),
      createUser(`p4.priya.${runId}@example.com`, true),
      createUser(`p4.dev.${runId}@example.com`, true),
      createUser(`p4.other.${runId}@example.com`, true),
      createUser(`p4.dev.unverified.${runId}@example.com`, false),
    ]);

    await Promise.all([
      callFunction("completeOnboarding", anay.idToken, {
        displayName: "Anay",
        username: `p4anay_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", priya.idToken, {
        displayName: "Priya",
        username: `p4priya_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", dev.idToken, {
        displayName: "Dev",
        username: `p4dev_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", wrongEmailUser.idToken, {
        displayName: "Wrong",
        username: `p4wrong_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);
  }, 60000);

  afterAll(async () => {
    await env?.cleanup();
  });

  it("deletes only solo groups, checking live membership and accepting retries", async () => {
    const created = await callFunction<object, { group: { groupId: string } }>(
      "createGroup",
      anay.idToken,
      { name: "Temporary trip" },
    );
    if (!created.ok) throw new Error(created.message);
    const { groupId } = created.result.group;
    const remove = (token = anay.idToken) => callFunction("deleteGroup", token, { groupId });
    const db = env.authenticatedContext(anay.uid, { email_verified: true }).firestore();
    const ref = doc(db, "groups", groupId);
    await assertSucceeds(getDoc(ref));
    expect(await remove(dev.idToken)).toMatchObject({ code: "PERMISSION_DENIED" });
    expect(
      await callFunction("deleteGroup", anay.idToken, { groupId: "personal_" + anay.uid }),
    ).toMatchObject({ code: "FAILED_PRECONDITION" });
    expect(await callFunction("archiveGroup", anay.idToken, { groupId })).toMatchObject({
      ok: true,
    });
    expect(await remove()).toMatchObject({ code: "FAILED_PRECONDITION" });
    expect(await callFunction("unarchiveGroup", anay.idToken, { groupId })).toMatchObject({
      ok: true,
    });
    const added = await callFunction<object, { member: { personId: string } }>(
      "addGroupMember",
      anay.idToken,
      { groupId, member: { kind: "guest", displayName: "Mira" } },
    );
    if (!added.ok) throw new Error(added.message);
    expect(await remove()).toMatchObject({ code: "FAILED_PRECONDITION" });
    expect(
      await callFunction("removeGroupMember", anay.idToken, {
        groupId,
        personId: added.result.member.personId,
      }),
    ).toMatchObject({ ok: true });
    expect(await remove()).toMatchObject({ ok: true });
    expect(await remove()).toMatchObject({ ok: true });
    await assertFails(getDoc(ref));
    expect(await callFunction("unarchiveGroup", anay.idToken, { groupId })).toMatchObject({
      code: "PERMISSION_DENIED",
    });
  }, 60_000);

  it("executes the full walkthrough: friends, standalone, Goa trip, MCP settlements & approval undo, guest claims, multi-currency edits & notifications", async () => {
    // 1. Friend request: sender cannot accept on behalf of recipient; repeated acceptance is idempotent.
    const reqRes = await callFunction<
      Record<string, unknown>,
      { pairId: string; status: string }
    >("sendFriendRequest", anay.idToken, {
      query: `p4priya_${runId}`,
    });
    expect(reqRes.ok).toBe(true);
    if (!reqRes.ok) return;
    expect(reqRes.result.status).toBe("pending");

    const senderSelfAccept = await callFunction(
      "respondFriendRequest",
      anay.idToken,
      { pairId: reqRes.result.pairId, decision: "accept" },
    );
    expect(senderSelfAccept.ok).toBe(false);

    const priyaAccept = await callFunction<
      Record<string, unknown>,
      { status: string }
    >("respondFriendRequest", priya.idToken, {
      pairId: reqRes.result.pairId,
      decision: "accept",
    });
    expect(priyaAccept.ok).toBe(true);
    if (priyaAccept.ok) expect(priyaAccept.result.status).toBe("accepted");

    const repeatAccept = await callFunction<
      Record<string, unknown>,
      { status: string }
    >("respondFriendRequest", priya.idToken, {
      pairId: reqRes.result.pairId,
      decision: "accept",
    });
    expect(repeatAccept.ok).toBe(true);

    // 2. Create Goa trip with Priya and guest Dev.
    const goaRes = await callFunction<
      Record<string, unknown>,
      {
        group: { groupId: string };
        members: Array<{ personId: string; displayName: string }>;
      }
    >("createGroup", anay.idToken, {
      name: "Goa trip",
      defaultCurrency: "INR",
      members: [
        { kind: "user", uid: priya.uid },
        { kind: "guest", displayName: "Dev" },
      ],
    });
    expect(goaRes.ok).toBe(true);
    if (!goaRes.ok) return;
    const goaGroupId = goaRes.result.group.groupId;
    const devGuestId = goaRes.result.members.find(
      (m) => m.displayName === "Dev",
    )!.personId;

    // 3. Standalone ₹400 taxi shared equally with Priya.
    const taxiRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string; version: number } }
    >("createExpense", anay.idToken, {
      scopeType: "standalone",
      description: "Taxi",
      amountMinor: 40000,
      currency: "INR",
      splitMethod: "equal",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      retryKey: "walk-taxi-1",
    });
    expect(taxiRes.ok).toBe(true);
    if (!taxiRes.ok) return;
    const taxiExpenseId = taxiRes.result.expense.expenseId;

    // 4. Connect MCP assistant (ChatGPT) and record ₹900 lunch in Goa trip.
    const mcpTokens = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "ChatGPT",
      accessMode: "read_write",
      groupAccessMode: "all",
    });

    const secondDevId = await withMcpClient(mcpTokens.accessToken, async (client) => {
      // A standalone guest with the same name must stay separate from the group member.
      const secondDev = await client.callTool({
        name: "create_guest",
        arguments: { displayName: "Dev" },
      });
      expect(secondDev.isError).not.toBe(true);
      expect(secondDev.structuredContent).toMatchObject({
        guest: { displayName: "Dev", guestId: expect.any(String), groupIds: [] },
      });
      const { guest } = secondDev.structuredContent as { guest: { guestId: string } };
      expect(guest.guestId).not.toBe(devGuestId);

      const lunchOut = await client.callTool({
        name: "create_expense",
        arguments: {
          groupName: "Goa trip",
          description: "Lunch",
          amount: "900",
          participantNames: ["me", "Priya", "Dev"],
          retryKey: "walk-lunch-1",
        },
      });
      expect(lunchOut.isError).not.toBe(true);
      expect(
        (lunchOut.content as Array<{ text: string }>)[0]!.text,
      ).toContain("Saved Lunch");

      const lunch = lunchOut.structuredContent as {
        expense: { expenseId: string; version: number };
        operationId: string;
      };
      const lunchText = (lunchOut.content as Array<{ text: string }>)[0]!.text;
      expect(lunchText).toContain("expenseId=" + lunch.expense.expenseId);
      expect(lunchText).toContain("version=" + lunch.expense.version);
      expect(lunchText).toContain("operationId=" + lunch.operationId);

      // 5. Dev pays Anay ₹100 toward Goa trip via MCP.
      const repayOut = await client.callTool({
        name: "record_settlement",
        arguments: {
          groupName: "Goa trip",
          fromName: "Dev",
          toName: "me",
          amount: "100",
          retryKey: "walk-repay-1",
        },
      });
      expect(repayOut.isError).not.toBe(true);
      const repayStruct = repayOut.structuredContent as {
        operationId: string;
        balances: Array<{ personId: string; netMinor: number }>;
      };
      expect(
        repayStruct.balances.find((b) => b.personId === devGuestId)?.netMinor,
      ).toBe(-20000);

      expect((repayOut.content as Array<{ text: string }>)[0]!.text)
        .toContain("operationId=" + repayStruct.operationId);

      // 6. Undo that repayment by operationId: first without approvalId -> returns approvalUrl.
      const needApproval = await client.callTool({
        name: "undo",
        arguments: { operationId: repayStruct.operationId },
      });
      expect(needApproval.isError).not.toBe(true);
      const apprStruct = needApproval.structuredContent as {
        requiresApproval: boolean;
        approvalId: string;
      };
      expect(apprStruct.requiresApproval).toBe(true);

      // Attempting undo before approval is approved in BillMates must fail.
      const unapprovedTry = await client.callTool({
        name: "undo",
        arguments: {
          operationId: repayStruct.operationId,
          approvalId: apprStruct.approvalId,
        },
      });
      expect(unapprovedTry.isError).toBe(true);

      // Approve in BillMates, then execute undo.
      const approveRes = await callFunction("approveMcpAction", anay.idToken, {
        approvalId: apprStruct.approvalId,
        decision: "approve",
      });
      expect(approveRes.ok).toBe(true);

      const undoDone = await client.callTool({
        name: "undo",
        arguments: {
          operationId: repayStruct.operationId,
          approvalId: apprStruct.approvalId,
        },
      });
      expect(undoDone.isError).not.toBe(true);

      // Repeating undo on the same operationId returns idempotent result and NEVER undoes Lunch.
      const undoRepeat = await client.callTool({
        name: "undo",
        arguments: { operationId: repayStruct.operationId },
      });
      expect(undoRepeat.isError).not.toBe(true);
      expect(
        (undoRepeat.structuredContent as { replayed: boolean }).replayed,
      ).toBe(true);
      return guest.guestId;
    });

    // 7. Guest claim invitation for Dev (dev.email).
    const inviteRes = await callFunction<
      Record<string, unknown>,
      { inviteId: string }
    >("createInvitation", anay.idToken, {
      kind: "guest_claim",
      guestId: devGuestId,
      invitedEmail: dev.email,
      groupId: goaGroupId,
    });
    expect(inviteRes.ok).toBe(true);
    if (!inviteRes.ok) return;
    const inviteId = inviteRes.result.inviteId;

    // Wrong verified email & unverified account are rejected without consuming invitation.
    const wrongAttempt = await callFunction(
      "claimInvitation",
      wrongEmailUser.idToken,
      { inviteId },
    );
    expect(wrongAttempt.ok).toBe(false);
    const unverifiedAttempt = await callFunction(
      "claimInvitation",
      unverifiedDev.idToken,
      { inviteId },
    );
    expect(unverifiedAttempt.ok).toBe(false);

    // Matching verified Dev claims guest history; second Dev guest stays untouched; zero historical notifications.
    const devClaim = await callFunction(
      "claimInvitation",
      dev.idToken,
      { inviteId },
    );
    expect(devClaim.ok).toBe(true);

    const devDb = env
      .authenticatedContext(dev.uid, { email_verified: true })
      .firestore();
    const devBalSnap = await assertSucceeds(
      getDocs(
        query(
          collection(devDb, "balances"),
          where("groupId", "==", goaGroupId),
        ),
      ),
    );
    expect(
      devBalSnap.docs.find((d) => d.data().personId === devGuestId)?.data()
        .netMinor,
    ).toBe(-30000);

    const devNotifsSnap = await assertSucceeds(
      getDocs(
        query(
          collection(devDb, "notifications"),
          where("recipientUid", "==", dev.uid),
        ),
      ),
    );
    // The invitation itself is current activity. No prior ledger event is backfilled.
    expect(devNotifsSnap.docs.map((d) => d.data())).toEqual([
      expect.objectContaining({
        kind: "group_invite",
        scopeId: goaGroupId,
        relatedId: inviteId,
      }),
    ]);

    // Dev cannot see Priya's standalone taxi!
    await assertFails(getDoc(doc(devDb, "expenses", taxiExpenseId)));

    // Second guest named Dev is untouched.
    const adminDb = getFirestore(
      getApps()[0] ?? initializeApp({ projectId }),
    );
    const secondDevDoc = await adminDb.collection("guests").doc(secondDevId).get();
    expect(secondDevDoc.data()?.claimedByUid).toBeNull();

    // 8. USD 20 booking shared equally with Priya in Goa trip -> Priya owes INR 300 and USD 10.
    const bookingRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string; version: number } }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: goaGroupId,
      description: "Booking",
      amountMinor: 2000,
      currency: "USD",
      splitMethod: "equal",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      retryKey: "walk-booking-1",
    });
    expect(bookingRes.ok).toBe(true);
    if (!bookingRes.ok) return;
    const bookingId = bookingRes.result.expense.expenseId;

    // 9. Dev (no share in booking) edits booking from USD 20 to USD 24.
    const devEdit = await callFunction<
      Record<string, unknown>,
      { expense: { version: number; totalMinor: number } }
    >("editExpense", dev.idToken, {
      expenseId: bookingId,
      expectedVersion: 1,
      amountMinor: 2400,
      participantIds: [anay.uid, priya.uid],
      payerId: anay.uid,
      retryKey: "walk-booking-edit-1",
    });
    expect(devEdit.ok).toBe(true);
    if (devEdit.ok) {
      expect(devEdit.result.expense.version).toBe(2);
      expect(devEdit.result.expense.totalMinor).toBe(2400);
    }

    // Stale edit (expectedVersion: 1) rejected.
    const staleEdit = await callFunction("editExpense", anay.idToken, {
      expenseId: bookingId,
      expectedVersion: 1,
      description: "Stale",
      retryKey: "walk-booking-stale",
    });
    expect(staleEdit.ok).toBe(false);

    // 10. MCP multi-currency repayment without currency asks which currency before saving.
    await withMcpClient(mcpTokens.accessToken, async (client) => {
      const multiCurr = await client.callTool({
        name: "record_settlement",
        arguments: {
          groupId: goaGroupId,
          fromName: "Priya",
          toName: "me",
          amount: "10",
        },
      });
      expect(multiCurr.isError).toBe(true);
      expect(
        (multiCurr.content as Array<{ text: string }>)[0]!.text,
      ).toContain("Multiple currencies");
    });

    // 11. Priya records USD 12 repayment -> Anay gets notification, Priya Goa USD balance drops to 0, INR 300 & taxi INR 200 remain.
    const priyaRepay = await callFunction<Record<string, unknown>, {settlement:{settlementId:string}}>(
      "recordSettlement",
      priya.idToken,
      {
        scopeType: "group",
        groupId: goaGroupId,
        fromPersonId: priya.uid,
        toPersonId: anay.uid,
        amountMinor: 1200,
        currency: "USD",
        retryKey: "walk-priya-usd-12",
      },
    );
    expect(priyaRepay.ok).toBe(true);
    if (priyaRepay.ok) {
      for (const command of ["editSettlement", "deleteSettlement"]) {
        expect(await callFunction(command, dev.idToken, {
          settlementId: priyaRepay.result.settlement.settlementId,
          expectedVersion: 1,
          ...(command === "editSettlement" ? { amountMinor: 200 } : {}),
          retryKey: "third-party-" + command,
        })).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });
      }
    }

    const anayDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    const usdPriyaBal = await assertSucceeds(
      getDoc(doc(anayDb, "balances", `${goaGroupId}_USD_${priya.uid}`)),
    );
    expect(usdPriyaBal.data()?.netMinor).toBe(0);

    const inrPriyaBal = await assertSucceeds(
      getDoc(doc(anayDb, "balances", `${goaGroupId}_INR_${priya.uid}`)),
    );
    expect(inrPriyaBal.data()?.netMinor).toBe(-30000);

    const anayNotifs = await assertSucceeds(
      getDocs(
        query(
          collection(anayDb, "notifications"),
          where("recipientUid", "==", anay.uid),
          where("kind", "==", "repayment"),
        ),
      ),
    );
    expect(anayNotifs.size).toBeGreaterThanOrEqual(1);
  }, 60000);

  it("enforces personal privacy, split methods, group-restricted MCP scope, archive freeze, departure cutoff, concurrency and 5,000-entry bounded reads", async () => {
    const adminDb = getFirestore(
      getApps()[0] ?? initializeApp({ projectId }),
    );

    const devReq = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      anay.idToken,
      { targetUid: dev.uid },
    );
    expect(devReq.ok).toBe(true);
    if (devReq.ok) {
      expect(
        (
          await callFunction("respondFriendRequest", dev.idToken, {
            pairId: devReq.result.pairId,
            decision: "accept",
          })
        ).ok,
      ).toBe(true);
    }

    // Create a group for departure, archive, concurrency & scale tests.
    const grpRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", anay.idToken, {
      name: "Departure & Archive Group",
      defaultCurrency: "INR",
      members: [
        { kind: "user", uid: priya.uid },
        { kind: "user", uid: dev.uid },
      ],
    });
    expect(grpRes.ok).toBe(true);
    if (!grpRes.ok) return;
    const grpId = grpRes.result.group.groupId;

    // Equal permissions: Priya (non-creator) toggles simplification off & back on.
    const priyaToggle = await callFunction(
      "updateGroup",
      priya.idToken,
      { groupId: grpId, simplifyDebts: false },
    );
    expect(priyaToggle.ok).toBe(true);

    // Personal expense with custom category & tags: invisible to Priya and group-restricted MCP.
    const personalRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string } }
    >("createExpense", anay.idToken, {
      scopeType: "personal",
      description: "Morning coffee",
      amountMinor: 15000,
      currency: "INR",
      category: "Specialty Coffee",
      tags: ["morning", "work"],
      retryKey: "p4-personal-coffee",
    });
    expect(personalRes.ok).toBe(true);
    if (!personalRes.ok) return;
    const coffeeId = personalRes.result.expense.expenseId;

    const priyaDb = env
      .authenticatedContext(priya.uid, { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(priyaDb, "expenses", coffeeId)));

    const scopedMcp = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "Scoped Reader",
      accessMode: "read_write",
      groupAccessMode: "selected",
      allowedGroupIds: [grpId],
    });
    await withMcpClient(scopedMcp.accessToken, async (client) => {
      const deniedPersonal = await client.callTool({
        name: "list_expenses",
        arguments: { scopeType: "personal" },
      });
      expect(deniedPersonal.isError).toBe(true);
    });

    // Multi-payer weighted 2:1:1 expense (₹1,000 -> Anay 700, Priya 300; shares 500, 250, 250).
    const dinnerRes = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string }; operationId: string }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: grpId,
      description: "Team dinner",
      amountMinor: 100000,
      currency: "INR",
      splitMethod: "shares",
      contributions: [
        { personId: anay.uid, paidMinor: 70000 },
        { personId: priya.uid, paidMinor: 30000 },
      ],
      weightedShares: [
        { personId: anay.uid, weight: 2 },
        { personId: priya.uid, weight: 1 },
        { personId: dev.uid, weight: 1 },
      ],
      retryKey: "p4-dinner-1",
    });
    expect(dinnerRes.ok).toBe(true);
    if (!dinnerRes.ok) return;
    const dinnerId = dinnerRes.result.expense.expenseId;
    const dinnerOpId = dinnerRes.result.operationId;

    // Third-party repayment attempt by Dev between Anay and Priya is rejected.
    const thirdPartyRepay = await callFunction("recordSettlement", dev.idToken, {
      scopeType: "group",
      groupId: grpId,
      fromPersonId: priya.uid,
      toPersonId: anay.uid,
      amountMinor: 5000,
      currency: "INR",
      retryKey: "p4-3rd-party",
    });
    expect(thirdPartyRepay.ok).toBe(false);

    // Archive group -> blocks expenses, edits, settlements, undo, membership changes; unarchiving restores.
    const archRes = await callFunction("archiveGroup", priya.idToken, {
      groupId: grpId,
    });
    expect(archRes.ok).toBe(true);

    expect(
      (
        await callFunction("createExpense", anay.idToken, {
          scopeType: "group",
          groupId: grpId,
          description: "Blocked",
          amountMinor: 1000,
          participantIds: [anay.uid, priya.uid],
          retryKey: "p4-arch-exp",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await callFunction("recordSettlement", dev.idToken, {
          scopeType: "group",
          groupId: grpId,
          fromPersonId: dev.uid,
          toPersonId: anay.uid,
          amountMinor: 5000,
          currency: "INR",
          retryKey: "p4-arch-settle",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await callFunction("undoOperation", anay.idToken, {
          operationId: dinnerOpId,
        })
      ).ok,
    ).toBe(false);

    const unarchRes = await callFunction("unarchiveGroup", anay.idToken, {
      groupId: grpId,
    });
    expect(unarchRes.ok).toBe(true);

    // Departure cutoff: Dev leaves owing INR 250.
    const leaveRes = await callFunction("leaveGroup", dev.idToken, {
      groupId: grpId,
    });
    expect(leaveRes.ok).toBe(true);

    // Former member Dev CANNOT record a repayment/settlement in this group.
    const formerSettleRes = await callFunction("recordSettlement", dev.idToken, {
      scopeType: "group",
      groupId: grpId,
      fromPersonId: dev.uid,
      toPersonId: anay.uid,
      amountMinor: 5000,
      currency: "INR",
      retryKey: "p4-former-settle",
    });
    expect(formerSettleRes.ok).toBe(false);

    // Priya fixes typo in dinner description (permitted), creates rev_2.
    const typoEdit = await callFunction("editExpense", priya.idToken, {
      expenseId: dinnerId,
      expectedVersion: 1,
      description: "Team dinner (fixed)",
      retryKey: "p4-typo-fix",
    });
    expect(typoEdit.ok).toBe(true);

    // Priya CANNOT change financial amount or delete dinner (involves former member Dev).
    expect(
      (
        await callFunction("editExpense", priya.idToken, {
          expenseId: dinnerId,
          expectedVersion: 2,
          amountMinor: 120000,
          retryKey: "p4-blocked-amount",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await callFunction("deleteExpense", priya.idToken, {
          expenseId: dinnerId,
          expectedVersion: 2,
          retryKey: "p4-blocked-delete",
        })
      ).ok,
    ).toBe(false);

    // Backdated expense created after Dev left -> Dev CANNOT read it!
    const postDepartExp = await callFunction<
      Record<string, unknown>,
      { expense: { expenseId: string } }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: grpId,
      description: "Backdated snacks",
      amountMinor: 40000,
      currency: "INR",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid],
      expenseDate: "2020-01-01T00:00:00.000Z",
      retryKey: "p4-backdated",
    });
    expect(postDepartExp.ok).toBe(true);
    if (!postDepartExp.ok) return;

    const devDb = env
      .authenticatedContext(dev.uid, { email_verified: true })
      .firestore();
    // Dev can read pre-departure dinner and rev_1, NOT rev_2, NOT post-departure backdated expense, NOT Anay's balance.
    await assertSucceeds(getDoc(doc(devDb, "expenses", dinnerId)));
    await assertSucceeds(
      getDoc(doc(devDb, "expenses", dinnerId, "revisions", "rev_1")),
    );
    await assertFails(
      getDoc(doc(devDb, "expenses", dinnerId, "revisions", "rev_2")),
    );
    await assertFails(
      getDoc(doc(devDb, "expenses", postDepartExp.result.expense.expenseId)),
    );
    await assertFails(
      getDoc(doc(devDb, "balances", `${grpId}_INR_${anay.uid}`)),
    );
    await assertSucceeds(
      getDoc(doc(devDb, "balances", `${grpId}_INR_${dev.uid}`)),
    );

    // Concurrent expense creations reconcile net & bilateral balances to zero sum.
    await Promise.all([
      callFunction("createExpense", anay.idToken, {
        scopeType: "group",
        groupId: grpId,
        description: "Concurrent 1",
        amountMinor: 30000,
        currency: "INR",
        payerId: anay.uid,
        participantIds: [anay.uid, priya.uid],
        retryKey: "p4-conc-1",
      }),
      callFunction("createExpense", priya.idToken, {
        scopeType: "group",
        groupId: grpId,
        description: "Concurrent 2",
        amountMinor: 20000,
        currency: "INR",
        payerId: priya.uid,
        participantIds: [anay.uid, priya.uid],
        retryKey: "p4-conc-2",
      }),
    ]);

    const allGroupBals = await adminDb
      .collection("balances")
      .where("groupId", "==", grpId)
      .where("currency", "==", "INR")
      .get();
    const netSum = allGroupBals.docs.reduce(
      (acc, d) => acc + Number(d.data().netMinor),
      0,
    );
    expect(netSum).toBe(0);

    // 5,000-entry bounded read test: seed 5,000 historical expenses into a group and measure reads when opening it.
    const scaleGrpRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", anay.idToken, {
      name: "5k Scale Group",
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: priya.uid }],
    });
    expect(scaleGrpRes.ok).toBe(true);
    if (!scaleGrpRes.ok) return;
    const scaleGrpId = scaleGrpRes.result.group.groupId;

    const writer = adminDb.bulkWriter();
    for (let i = 0; i < 5000; i += 1) {
      const ref = adminDb.collection("expenses").doc();
      const ts = new Date(1_700_000_000_000 + i * 1000).toISOString();
      void writer.set(ref, {
        expenseId: ref.id,
        scopeId: scaleGrpId,
        scopeType: "group",
        groupId: scaleGrpId,
        groupName: "5k Scale Group",
        description: `Item ${i}`,
        currency: "INR",
        totalMinor: 200,
        splitMethod: "equal",
        category: "General",
        tags: [],
        participants: [
          {
            personId: anay.uid,
            displayName: "Anay",
            paidMinor: 200,
            shareMinor: 100,
          },
          {
            personId: priya.uid,
            displayName: "Priya",
            paidMinor: 0,
            shareMinor: 100,
          },
        ],
        participantIds: [anay.uid, priya.uid],
        pairAllocations: [],
        authorizedUids: [anay.uid, priya.uid],
        status: "active",
        version: 1,
        expenseDate: ts,
        createdBy: anay.uid,
        createdByName: "Anay",
        sourceChannel: "web",
        sourceLabel: "Web",
        deletedAt: null,
        deletedBy: null,
        deletedByName: null,
        createdAt: ts,
        updatedAt: ts,
      });
    }
    await writer.close();

    const anayScaleDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    const [mSnap, bSnap, pSnap, eSnap, sSnap] = await Promise.all([
      assertSucceeds(
        getDocs(collection(anayScaleDb, "groups", scaleGrpId, "members")),
      ),
      assertSucceeds(
        getDocs(
          query(
            collection(anayScaleDb, "balances"),
            where("groupId", "==", scaleGrpId),
          ),
        ),
      ),
      assertSucceeds(
        getDocs(
          query(
            collection(anayScaleDb, "pairBalances"),
            where("groupId", "==", scaleGrpId),
          ),
        ),
      ),
      assertSucceeds(
        getDocs(
          query(
            collection(anayScaleDb, "expenses"),
            where("groupId", "==", scaleGrpId),
            orderBy("createdAt", "desc"),
            limit(25),
          ),
        ),
      ),
      assertSucceeds(
        getDocs(
          query(
            collection(anayScaleDb, "settlements"),
            where("groupId", "==", scaleGrpId),
            orderBy("createdAt", "desc"),
            limit(25),
          ),
        ),
      ),
    ]);

    const totalDocsRead =
      mSnap.size + bSnap.size + pSnap.size + eSnap.size + sSnap.size;
    expect(eSnap.size).toBe(25);
    expect(totalDocsRead).toBeLessThanOrEqual(60);
  }, 90000);
  it("rejects mismatched exact shares and payments before writing, including edits", async () => {
    const adminDb = getFirestore(getApps()[0] ?? initializeApp({ projectId }));
    const group = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", anay.idToken, {
      name: "Split validation",
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: priya.uid }],
    });
    expect(group.ok).toBe(true);
    if (!group.ok) return;
    const groupId = group.result.group.groupId;
    const shares = (other: number) => [
      { personId: anay.uid, shareMinor: 500 },
      { personId: priya.uid, shareMinor: other },
    ];
    const payload = {
      scopeType: "group",
      groupId,
      description: "Split check",
      amountMinor: 1000,
      splitMethod: "exact",
      exactShares: shares(500),
      retryKey: "validate-" + runId,
    };
    for (const invalid of [
      { exactShares: shares(499) },
      { exactShares: shares(501) },
      { contributions: [{ personId: anay.uid, paidMinor: 999 }] },
    ]) {
      expect(
        await callFunction("createExpense", anay.idToken, {
          ...payload,
          ...invalid,
        }),
      ).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
    }
    for (const collection of ["expenses", "balances", "pairBalances"]) {
      expect(
        (
          await adminDb
            .collection(collection)
            .where("groupId", "==", groupId)
            .limit(1)
            .get()
        ).empty,
      ).toBe(true);
    }
    const saved = await callFunction<
      typeof payload,
      { expense: { expenseId: string } }
    >("createExpense", anay.idToken, payload);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const expenseId = saved.result.expense.expenseId;
    expect(
      await callFunction("editExpense", anay.idToken, {
        expenseId,
        expectedVersion: 1,
        exactShares: shares(499),
        retryKey: "invalid-edit-" + runId,
      }),
    ).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
    expect(
      (await adminDb.collection("expenses").doc(expenseId).get()).get(
        "version",
      ),
    ).toBe(1);
    const ref = adminDb.collection("expenses").doc(expenseId);
    const before = (await ref.get()).data()!;
    const edit = await callFunction<Record<string, unknown>, { operationId: string }>(
      "editExpense", anay.idToken, {
        expenseId, expectedVersion: 1, currency: "USD", splitMethod: "equal",
        participantIds: [priya.uid], payerId: anay.uid,
        expenseDate: "2025-04-02T00:00:00.000Z", retryKey: "currency-" + runId,
      },
    );
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;
    const checkBalances = async (currency: string, expected: number) => {
      const net = await adminDb.collection("balances").doc(groupId+"_"+currency+"_"+anay.uid).get();
      const pairs = await adminDb.collection("pairBalances").where("groupId","==",groupId).get();
      const pair = pairs.docs.find(d => d.get("currency") === currency)!;
      expect(net.get("netMinor")).toBe(expected);
      expect(Math.abs(pair.get("amountMinor"))).toBe(expected);
    };
    await checkBalances("INR", 0);
    await checkBalances("USD", 1000);
    expect((await ref.get()).data()).toMatchObject({
      splitDetails: { participantIds: [priya.uid] },
      participants: expect.arrayContaining([
        expect.objectContaining({ personId: anay.uid, paidMinor: 1000, shareMinor: 0 }),
        expect.objectContaining({ personId: priya.uid, paidMinor: 0, shareMinor: 1000 }),
      ]),
    });
    for (const replayed of [false, true]) {
      expect(await callFunction("undoOperation", anay.idToken, {
        operationId: edit.result.operationId, retryKey: "restore-" + runId,
      })).toMatchObject({ ok: true, result: { replayed } });
    }
    await checkBalances("INR", 500);
    await checkBalances("USD", 0);
    expect((await ref.get()).data()).toMatchObject({
      version: 3, expenseDate: before.expenseDate, currency: "INR",
      splitDetails: before.splitDetails, pairAllocations: before.pairAllocations,
    });
    const bill = (tax: string) => ({
      scopeType: "group", groupId, description: "Two coffees", amountMinor: 660,
      currency: "INR", splitMethod: "itemized",
      itemized: {
        items: [{ description: "Coffee", quantity: 2, amountMinor: 600, participantIds: [anay.uid, priya.uid] }],
        taxMinor: 60, adjustmentRates: { tax },
      },
      retryKey: "rates-" + runId,
    });
    expect(await callFunction("createExpense", anay.idToken, bill("20%"))).toMatchObject({
      ok: false, code: "INVALID_ARGUMENT",
    });
    expect(await callFunction("createExpense", anay.idToken, bill("10%"))).toMatchObject({
      ok: true, result: { expense: { splitDetails: {
        items: [{ quantity: 2, amountMinor: 600 }], adjustmentRates: { tax: "10%" },
      } } },
    });
  }, 30000);

  it("removes an accepted friend with proper authz and allows re-adding", async () => {
    const adminDb = getFirestore(getApps()[0] ?? initializeApp({ projectId }));
    const [alice, bob, carol] = await Promise.all([
      createUser(`p4.rm_alice.${runId}@example.com`, true),
      createUser(`p4.rm_bob.${runId}@example.com`, true),
      createUser(`p4.rm_carol.${runId}@example.com`, true),
    ]);
    await Promise.all([
      callFunction("completeOnboarding", alice.idToken, {
        displayName: "Alice Rm",
        username: `rmalice_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", bob.idToken, {
        displayName: "Bob Rm",
        username: `rmbob_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", carol.idToken, {
        displayName: "Carol Rm",
        username: `rmcarol_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

    const reqRes = await callFunction<
      Record<string, unknown>,
      { pairId: string; status: string }
    >("sendFriendRequest", alice.idToken, { targetUid: bob.uid });
    expect(reqRes.ok).toBe(true);
    if (!reqRes.ok) return;
    const { pairId } = reqRes.result;

    // Cannot remove a pending request.
    const removePending = await callFunction("removeFriend", alice.idToken, {
      pairId,
    });
    expect(removePending).toMatchObject({
      ok: false,
      code: "FAILED_PRECONDITION",
    });

    const acceptRes = await callFunction<
      Record<string, unknown>,
      { status: string }
    >("respondFriendRequest", bob.idToken, { pairId, decision: "accept" });
    expect(acceptRes.ok).toBe(true);

    // Third user cannot remove another pair's friendship.
    const thirdParty = await callFunction("removeFriend", carol.idToken, {
      pairId,
    });
    expect(thirdParty).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });

    // Either friend can remove the accepted friendship.
    const removeRes = await callFunction<
      Record<string, unknown>,
      { pairId: string; removed: boolean }
    >("removeFriend", alice.idToken, { pairId });
    expect(removeRes).toMatchObject({
      ok: true,
      result: { pairId, removed: true },
    });
    expect(
      (await adminDb.collection("friendships").doc(pairId).get()).exists,
    ).toBe(false);

    // Removing again returns NOT_FOUND.
    const removeAgain = await callFunction("removeFriend", bob.idToken, {
      pairId,
    });
    expect(removeAgain).toMatchObject({ ok: false, code: "NOT_FOUND" });

    // Users can send and accept a fresh friend request after removal.
    const reAddRes = await callFunction<
      Record<string, unknown>,
      { pairId: string; status: string }
    >("sendFriendRequest", bob.idToken, { targetUid: alice.uid });
    expect(reAddRes).toMatchObject({
      ok: true,
      result: { pairId, status: "pending" },
    });

    // Non-friends (or pending requests) cannot be added to groups.
    const blockedCreate = await callFunction("createGroup", alice.idToken, {
      name: "Blocked Group",
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: bob.uid }],
    });
    expect(blockedCreate).toMatchObject({
      ok: false,
      code: "FAILED_PRECONDITION",
    });
    const soloGroup = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", alice.idToken, {
      name: "Solo Group",
      defaultCurrency: "INR",
      members: [],
    });
    expect(soloGroup.ok).toBe(true);
    if (soloGroup.ok) {
      const blockedAdd = await callFunction("addGroupMember", alice.idToken, {
        groupId: soloGroup.result.group.groupId,
        member: { kind: "user", uid: bob.uid },
      });
      expect(blockedAdd).toMatchObject({
        ok: false,
        code: "FAILED_PRECONDITION",
      });
      const acceptAgain = await callFunction(
        "respondFriendRequest",
        alice.idToken,
        { pairId, decision: "accept" },
      );
      expect(acceptAgain.ok).toBe(true);
      const allowedAdd = await callFunction("addGroupMember", alice.idToken, {
        groupId: soloGroup.result.group.groupId,
        member: { kind: "user", uid: bob.uid },
      });
      expect(allowedAdd.ok).toBe(true);
    }
  }, 30000);

  it("adds multiple members atomically with addGroupMembers", async () => {
    const runId = randomBytes(3).toString("hex");
    const [owner, friend, stranger] = await Promise.all([
      createUser(`p4.batch.owner.${runId}@example.com`, true),
      createUser(`p4.batch.friend.${runId}@example.com`, true),
      createUser(`p4.batch.stranger.${runId}@example.com`, true),
    ]);
    await Promise.all([
      callFunction("completeOnboarding", owner.idToken, {
        displayName: "Batch Owner",
        username: `p4bo_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", friend.idToken, {
        displayName: "Batch Friend",
        username: `p4bf_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", stranger.idToken, {
        displayName: "Batch Stranger",
        username: `p4bs_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

    const reqRes = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      owner.idToken,
      { targetUid: friend.uid },
    );
    expect(reqRes.ok).toBe(true);
    if (!reqRes.ok) return;
    await callFunction("respondFriendRequest", friend.idToken, {
      pairId: reqRes.result.pairId,
      decision: "accept",
    });

    const created = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", owner.idToken, {
      name: "Batch Group",
      defaultCurrency: "INR",
      members: [],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const groupId = created.result.group.groupId;

    // Atomic rejection: if any target user is not a friend, nobody is added.
    const rejectedBatch = await callFunction("addGroupMembers", owner.idToken, {
      groupId,
      members: [
        { kind: "user", uid: friend.uid },
        { kind: "guest", displayName: "Temp Guest" },
        { kind: "user", uid: stranger.uid },
      ],
    });
    expect(rejectedBatch).toMatchObject({ ok: false, code: "FAILED_PRECONDITION" });

    // Valid batch adds friend + guest in one call and updates memberCount once.
    const acceptedBatch = await callFunction<
      Record<string, unknown>,
      { group: { memberCount: number; activeMemberUids: string[] }; members: unknown[] }
    >("addGroupMembers", owner.idToken, {
      groupId,
      members: [
        { kind: "user", uid: friend.uid },
        { kind: "guest", displayName: "Dev" },
      ],
    });
    expect(acceptedBatch.ok).toBe(true);
    if (acceptedBatch.ok) {
      expect(acceptedBatch.result.members).toHaveLength(2);
      expect(acceptedBatch.result.group.memberCount).toBe(3);
      expect(acceptedBatch.result.group.activeMemberUids).toContain(friend.uid);
    }
  }, 30000);

  it("supports itemized edits, multiple payers and recurring splits via MCP", async () => {
    const runId = randomBytes(3).toString("hex");
    const [maya, rohan] = await Promise.all([
      createUser(`p4.maya.${runId}@example.com`, true),
      createUser(`p4.rohan.${runId}@example.com`, true),
    ]);
    await Promise.all([
      callFunction("completeOnboarding", maya.idToken, {
        displayName: "Maya",
        username: `p4maya_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", rohan.idToken, {
        displayName: "Rohan",
        username: `p4rohan_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

    const reqRes = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      maya.idToken,
      { targetUid: rohan.uid },
    );
    expect(reqRes.ok).toBe(true);
    if (!reqRes.ok) return;
    const accRes = await callFunction("respondFriendRequest", rohan.idToken, {
      pairId: reqRes.result.pairId,
      decision: "accept",
    });
    expect(accRes.ok).toBe(true);

    const groupRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", maya.idToken, {
      name: "Itemized Dinner",
      defaultCurrency: "INR",
      members: [{ kind: "user", uid: rohan.uid }],
    });
    expect(groupRes.ok).toBe(true);
    if (!groupRes.ok) return;
    const groupId = groupRes.result.group.groupId;

    const tokens = await issueMcpTokens({
      idToken: maya.idToken,
      clientName: "ChatGPT",
      accessMode: "read_write",
      groupAccessMode: "all",
    });

    await withMcpClient(tokens.accessToken, async (client) => {
      const created = await client.callTool({
        name: "create_expense",
        arguments: {
          groupId,
          description: "Dinner",
          amount: "500",
          participantNames: ["me", "Rohan"],
          retryKey: "itemized-upd-create",
        },
      });
      expect(created.isError).not.toBe(true);
      const createdExpense = (
        created.structuredContent as {
          expense: { expenseId: string; version: number };
        }
      ).expense;

      // Switch equal expense to itemized using participantNames and major-unit amounts.
      const updated = await client.callTool({
        name: "update_expense",
        arguments: {
          expenseId: createdExpense.expenseId,
          expectedVersion: createdExpense.version,
          splitMethod: "itemized",
          itemized: {
            items: [
              { description: "Pasta", amount: "400", participantNames: ["me"] },
              { description: "Pizza", amount: "600", participantNames: ["Rohan"] },
            ],
            discountMinor: 10000,
            taxMinor: 10000,
            tipMinor: 0,
          },
          retryKey: "itemized-upd-1",
        },
      });
      expect(updated.isError).not.toBe(true);
      const exp2 = (
        updated.structuredContent as {
          expense: {
            expenseId: string;
            version: number;
            splitMethod: string;
            totalMinor: number;
            participants: Array<{ personId: string; shareMinor: number }>;
          };
        }
      ).expense;
      expect(exp2.version).toBe(2);
      expect(exp2.splitMethod).toBe("itemized");
      expect(exp2.totalMinor).toBe(100000);
      expect(exp2.participants).toContainEqual(expect.objectContaining({ personId: maya.uid, paidMinor: 100000 }));
      expect(exp2.participants.find((p) => p.personId === maya.uid)?.shareMinor).toBe(40000);
      expect(exp2.participants.find((p) => p.personId === rohan.uid)?.shareMinor).toBe(60000);

      // Update existing itemized expense without repeating splitMethod, using minor units + IDs.
      const updated2 = await client.callTool({
        name: "update_expense",
        arguments: {
          expenseId: exp2.expenseId,
          expectedVersion: exp2.version,
          itemized: {
            items: [
              { description: "Pasta", amountMinor: 30000, participantIds: [maya.uid] },
              { description: "Salad", amountMinor: 20000, participantIds: [maya.uid, rohan.uid] },
            ],
            discountMinor: 0,
            taxMinor: 0,
            tipMinor: 0,
          },
          retryKey: "itemized-upd-2",
        },
      });
      expect(updated2.isError).not.toBe(true);
      const exp3 = (
        updated2.structuredContent as {
          expense: {
            version: number;
            splitMethod: string;
            totalMinor: number;
            participants: Array<{ personId: string; shareMinor: number }>;
          };
        }
      ).expense;
      expect(exp3.version).toBe(3);
      expect(exp3.splitMethod).toBe("itemized");
      expect(exp3.totalMinor).toBe(50000);
      expect(exp3.participants).toContainEqual(expect.objectContaining({ personId: maya.uid, paidMinor: 50000 }));
      expect(exp3.participants.find((p) => p.personId === maya.uid)?.shareMinor).toBe(40000);
      expect(exp3.participants.find((p) => p.personId === rohan.uid)?.shareMinor).toBe(10000);

      const contributions = [
        { personId: maya.uid, paidMinor: 30000 },
        { personId: rohan.uid, paidMinor: 20000 },
      ];
      const edit = await client.callTool({
        name: "update_expense",
        arguments: {
          expenseId: exp2.expenseId, expectedVersion: exp3.version, contributions,
          splitMethod: "equal", participantIds: [maya.uid, rohan.uid], retryKey: "multiple-payers",
        },
      });
      expect(edit.structuredContent).toMatchObject({
        expense: { version: 4, participants: expect.arrayContaining(contributions.map(p => expect.objectContaining(p))) },
      });

      const schedule = {
        name: "create_schedule",
        arguments: {
          groupId, description: "Monthly groceries", amount: "500", frequency: "monthly",
          timeZone: "Asia/Kolkata", firstDate: "2099-03-01", retryKey: "recurring-exact",
          splitMethod: "exact", contributions,
          exactShares: [{ name: "me", amount: "150" }, { name: "Rohan", shareMinor: 35000 }],
        },
      };
      const first = await client.callTool(schedule);
      expect(first.structuredContent).toMatchObject({
        replayed: false, initialExpense: null,
        schedule: {
          amountMinor: 50000, contributions, splitMethod: "exact",
          exactShares: [{ personId: maya.uid, shareMinor: 15000 }, { personId: rohan.uid, shareMinor: 35000 }],
        },
      });
      const retry = await client.callTool(schedule);
      expect(retry.structuredContent).toEqual({ ...(first.structuredContent as object), replayed: true });
    });
  }, 30000);

  it("allows only the creator to remove an unclaimed guest and revokes pending claim invites", async () => {
    const adminDb = getFirestore(getApps()[0] ?? initializeApp({ projectId }));
    const owner = await createUser(`guestowner.${runId}@example.com`, true);
    const other = await createUser(`guestother.${runId}@example.com`, true);
    const claimantEmail = `guestclaim.${runId}@example.com`;
    const claimant = await createUser(claimantEmail, true);

    await Promise.all([
      callFunction("completeOnboarding", owner.idToken, {
        displayName: "Guest Owner",
        username: `gowner_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", other.idToken, {
        displayName: "Guest Other",
        username: `gother_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", claimant.idToken, {
        displayName: "Guest Claimant",
        username: `gclaim_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

    const guestRes = await callFunction<
      Record<string, unknown>,
      { guestId: string }
    >("createGuest", owner.idToken, { displayName: "Temp Guest" });
    expect(guestRes.ok).toBe(true);
    if (!guestRes.ok) return;
    const { guestId } = guestRes.result;

    // Create a pending guest_claim invite.
    const invRes = await callFunction<
      Record<string, unknown>,
      { inviteId: string }
    >("createInvitation", owner.idToken, {
      kind: "guest_claim",
      guestId,
      invitedEmail: claimantEmail,
    });
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;
    const { inviteId } = invRes.result;

    // Another user cannot remove someone else's guest.
    const denyRes = await callFunction("removeGuest", other.idToken, { guestId });
    expect(denyRes).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });

    // Owner removes the guest; pending invitation is revoked.
    const removeRes = await callFunction<
      Record<string, unknown>,
      { guestId: string; removed: boolean }
    >("removeGuest", owner.idToken, { guestId });
    expect(removeRes).toMatchObject({
      ok: true,
      result: { guestId, removed: true },
    });
    expect((await adminDb.collection("guests").doc(guestId).get()).exists).toBe(
      false,
    );
    expect(
      (await adminDb.collection("invitations").doc(inviteId).get()).data()?.status,
    ).toBe("revoked");

    // Removing again returns NOT_FOUND.
    const againRes = await callFunction("removeGuest", owner.idToken, { guestId });
    expect(againRes).toMatchObject({ ok: false, code: "NOT_FOUND" });

    // A claimed guest cannot be removed.
    const guest2Res = await callFunction<
      Record<string, unknown>,
      { guestId: string }
    >("createGuest", owner.idToken, { displayName: "Claimed Guest" });
    expect(guest2Res.ok).toBe(true);
    if (!guest2Res.ok) return;
    const guest2Id = guest2Res.result.guestId;

    const inv2Res = await callFunction<
      Record<string, unknown>,
      { inviteId: string }
    >("createInvitation", owner.idToken, {
      kind: "guest_claim",
      guestId: guest2Id,
      invitedEmail: claimantEmail,
    });
    expect(inv2Res.ok).toBe(true);
    if (!inv2Res.ok) return;

    const claimRes = await callFunction("claimInvitation", claimant.idToken, {
      inviteId: inv2Res.result.inviteId,
    });
    expect(claimRes.ok).toBe(true);

    const removeClaimedRes = await callFunction("removeGuest", owner.idToken, {
      guestId: guest2Id,
    });
    expect(removeClaimedRes).toMatchObject({
      ok: false,
      code: "FAILED_PRECONDITION",
    });
  }, 30000);
});
