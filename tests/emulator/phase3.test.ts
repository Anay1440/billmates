import { createHash, randomBytes } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  and,
  or,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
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

async function createVerifiedUser(email: string): Promise<SyntheticUser> {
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
  | { ok: false; status: number; code: string; message: string; details?: unknown }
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
    error?: { status?: string; message?: string; details?: unknown };
  };
  if (response.ok && payload.result !== undefined) {
    return { ok: true, result: payload.result };
  }
  return {
    ok: false,
    status: response.status,
    code: payload.error?.status ?? "UNKNOWN",
    message: payload.error?.message ?? "Request failed",
    details: payload.error?.details,
  };
}

async function issueMcpTokens(args: {
  idToken: string;
  clientName: string;
  accessMode: "read" | "read_write";
  groupAccessMode: "all" | "selected";
  allowedGroupIds?: string[];
}): Promise<{
  clientId: string;
  accessToken: string;
  refreshToken: string;
}> {
  const redirectUri = "http://127.0.0.1:4321/callback";
  const regRes = await fetch(`${hostingBase}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: args.clientName,
      redirect_uris: [redirectUri],
    }),
  });
  expect(regRes.status).toBe(201);
  const regData = (await regRes.json()) as { client_id: string };

  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  // Verify /oauth/authorize validates and redirects to /oauth/consent
  const authUrl = new URL(`${hostingBase}/oauth/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", regData.client_id);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("state", "xyz");
  const authRedirect = await fetch(authUrl.toString(), {
    redirect: "manual",
  });
  expect(authRedirect.status).toBe(302);
  expect(authRedirect.headers.get("location")).toContain("/oauth/consent");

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
    state: "xyz",
  });
  expect(consentRes.ok).toBe(true);
  if (!consentRes.ok) {
    throw new Error(consentRes.message);
  }
  const code = new URL(consentRes.result.redirectTo).searchParams.get("code");
  expect(code).toBeTruthy();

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
  expect(tokenRes.status).toBe(200);
  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };
  expect(tokenData.expires_in).toBe(21_600);
  return {
    clientId: regData.client_id,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
  };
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
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

describe("Phase 3 shared ledger, security rules, OAuth and MCP", () => {
  let env: RulesTestEnvironment;
  const runId = Date.now().toString(36);

  let anay: SyntheticUser;
  let priya: SyntheticUser;
  let outsider: SyntheticUser;
  let burstUser: SyntheticUser;

  let goaGroupId: string;
  let otherGroupId: string;
  let devPersonId: string;
  let lunchExpenseId: string;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId,
      firestore: { host: "127.0.0.1", port: 8080 },
      storage: { host: "127.0.0.1", port: 9199 },
    });

    [anay, priya, outsider, burstUser] = await Promise.all([
      createVerifiedUser(`p3.anay.${runId}@example.com`),
      createVerifiedUser(`p3.priya.${runId}@example.com`),
      createVerifiedUser(`p3.outsider.${runId}@example.com`),
      createVerifiedUser(`p3.burst.${runId}@example.com`),
    ]);

    await Promise.all([
      callFunction("completeOnboarding", anay.idToken, {
        displayName: "Anay",
        username: `p3anay_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", priya.idToken, {
        displayName: "Priya",
        username: `p3priya_${runId}`,
        defaultCurrency: "INR",
      }),
      callFunction("completeOnboarding", outsider.idToken, {
        displayName: "Outsider",
        username: `p3out_${runId}`,
        defaultCurrency: "USD",
      }),
      callFunction("completeOnboarding", burstUser.idToken, {
        displayName: "Burst",
        username: `p3burst_${runId}`,
        defaultCurrency: "INR",
      }),
    ]);

    const fr = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      anay.idToken,
      { targetUid: priya.uid },
    );
    if (!fr.ok) throw new Error(fr.message);
    const accept = await callFunction("respondFriendRequest", priya.idToken, {
      pairId: fr.result.pairId,
      decision: "accept",
    });
    if (!accept.ok) throw new Error(accept.message);

    const goaRes = await callFunction<
      Record<string, unknown>,
      {
        group: { groupId: string };
        members: Array<{ personId: string; displayName: string }>;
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
    expect(goaRes.ok).toBe(true);
    if (!goaRes.ok) throw new Error(goaRes.message);
    goaGroupId = goaRes.result.group.groupId;
    devPersonId = goaRes.result.members.find(
      (m) => m.displayName === "Dev",
    )!.personId;

    const otherRes = await callFunction<
      Record<string, unknown>,
      { group: { groupId: string } }
    >("createGroup", anay.idToken, {
      name: "Other trip",
      defaultCurrency: "USD",
      members: [],
    });
    expect(otherRes.ok).toBe(true);
    if (!otherRes.ok) throw new Error(otherRes.message);
    otherGroupId = otherRes.result.group.groupId;
  }, 45000);

  afterAll(async () => {
    await env?.cleanup();
  });

  it("saves the ₹900 lunch once across retries, lets second member read, and blocks outsider & direct writes", async () => {
    const createRes = await callFunction<
      Record<string, unknown>,
      {
        operationId: string;
        replayed: boolean;
        expense: {
          expenseId: string;
          totalMinor: number;
          sourceChannel: string;
          sourceLabel: string;
        };
        balances: Array<{ personId: string; netMinor: number }>;
        receiptText: string;
      }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: goaGroupId,
      description: "Lunch",
      amountMinor: 90000,
      currency: "INR",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid, devPersonId],
      retryKey: "web-lunch-1",
    });

    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    expect(createRes.result.replayed).toBe(false);
    expect(createRes.result.expense.totalMinor).toBe(90000);
    expect(createRes.result.expense.sourceChannel).toBe("web");
    expect(createRes.result.expense.sourceLabel).toBe("Web");
    expect(createRes.result.receiptText).toContain("Saved Lunch");
    expect(createRes.result.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ personId: anay.uid, netMinor: 60000 }),
        expect.objectContaining({ personId: priya.uid, netMinor: -30000 }),
        expect.objectContaining({ personId: devPersonId, netMinor: -30000 }),
      ]),
    );
    lunchExpenseId = createRes.result.expense.expenseId;

    // Retry with identical key + input returns prior result without duplicating.
    const retryRes = await callFunction<
      Record<string, unknown>,
      { operationId: string; replayed: boolean; expense: { expenseId: string } }
    >("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: goaGroupId,
      description: "Lunch",
      amountMinor: 90000,
      currency: "INR",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid, devPersonId],
      retryKey: "web-lunch-1",
    });
    expect(retryRes.ok).toBe(true);
    if (retryRes.ok) {
      expect(retryRes.result.replayed).toBe(true);
      expect(retryRes.result.expense.expenseId).toBe(lunchExpenseId);
    }

    // Reusing the same retryKey with different payload is rejected.
    const mismatchRes = await callFunction("createExpense", anay.idToken, {
      scopeType: "group",
      groupId: goaGroupId,
      description: "Different amount",
      amountMinor: 50000,
      currency: "INR",
      payerId: anay.uid,
      participantIds: [anay.uid, priya.uid, devPersonId],
      retryKey: "web-lunch-1",
    });
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) {
      expect(mismatchRes.code).toBe("ALREADY_EXISTS");
    }

    // Second group member (Priya) can read the expense, revision and balances directly.
    const priyaDb = env
      .authenticatedContext(priya.uid, { email_verified: true })
      .firestore();
    const expenseSnap = await assertSucceeds(
      getDoc(doc(priyaDb, "expenses", lunchExpenseId)),
    );
    expect(expenseSnap.data()?.totalMinor).toBe(90000);

    const revSnap = await assertSucceeds(
      getDoc(doc(priyaDb, "expenses", lunchExpenseId, "revisions", "rev_1")),
    );
    expect(revSnap.data()?.summary).toContain("Added by Anay via Web");

    const groupExpensesSnap = await assertSucceeds(
      getDocs(
        query(
          collection(priyaDb, "expenses"),
          where("authorizedUids", "array-contains", priya.uid),
          where("groupId", "==", goaGroupId),
          orderBy("createdAt", "desc"),
        ),
      ),
    );
    expect(groupExpensesSnap.size).toBe(1);

    const recent = await assertSucceeds(
      getDocs(
        query(
          collection(priyaDb, "expenses"),
          where("authorizedUids", "array-contains", priya.uid),
          where("status", "==", "active"),
          orderBy("expenseDate", "desc"),
          orderBy("createdAt", "desc"),
          limit(30),
        ),
      ),
    );
    expect(recent.docs.map((entry) => entry.id)).toContain(lunchExpenseId);

    const directoryPairs = await assertSucceeds(
      getDocs(
        query(
          collection(priyaDb, "pairBalances"),
          where("authorizedUids", "array-contains", priya.uid),
          where("groupId", "in", [goaGroupId]),
        ),
      ),
    );
    expect(directoryPairs.size).toBe(2);

    const priyaBalSnap = await assertSucceeds(
      getDocs(
        query(
          collection(priyaDb, "balances"),
          where("authorizedUids", "array-contains", priya.uid),
          where("groupId", "in", [goaGroupId]),
        ),
      ),
    );
    expect(
      priyaBalSnap.docs.find((d) => d.data().personId === priya.uid)?.data()
        .netMinor,
    ).toBe(-30000);

    const homeBalances = await assertSucceeds(getDocs(query(
      collection(priyaDb, "balances"),
      and(
        where("authorizedUids", "array-contains", priya.uid),
        or(where("uid", "==", priya.uid), where("personId", "in", [priya.uid, "unlinked-guest"])),
      ),
    )));
    expect(homeBalances.docs.map((row) => row.data().netMinor)).toEqual([-30000]);

    // Outsider cannot read expense, revision or balances.
    const outsiderDb = env
      .authenticatedContext(outsider.uid, { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(outsiderDb, "expenses", lunchExpenseId)));
    await assertFails(
      getDoc(doc(outsiderDb, "expenses", lunchExpenseId, "revisions", "rev_1")),
    );
    await assertFails(
      getDoc(doc(outsiderDb, "balances", `${goaGroupId}_INR_${anay.uid}`)),
    );

    // Creator cannot write directly to ledger collections.
    const anayDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(anayDb, "expenses", lunchExpenseId), { totalMinor: 1 }),
    );
    await assertFails(
      setDoc(doc(anayDb, "balances", `${goaGroupId}_INR_${anay.uid}`), {
        netMinor: 999999,
      }),
    );
  });

  it("enforces OAuth discovery, read-only & wrong-group MCP scopes, retry idempotency, attribution and revocation", async () => {
    // An unauthenticated tool call returns 401 with resource_metadata challenge.
    const unauthRes = await fetch(`${hostingBase}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "list_groups", arguments: {} },
      }),
    });
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource",
    );

    const prmRes = await fetch(
      `${hostingBase}/.well-known/oauth-protected-resource`,
    );
    expect(prmRes.status).toBe(200);
    const prmJson = (await prmRes.json()) as {
      resource: string;
      authorization_servers: string[];
    };
    expect(prmJson.resource).toContain("/mcp");

    const asRes = await fetch(
      `${hostingBase}/.well-known/oauth-authorization-server`,
    );
    expect(asRes.status).toBe(200);
    const asJson = (await asRes.json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
    };
    expect(asJson.token_endpoint).toContain("/oauth/token");

    // 1. Read-only MCP connection cannot write.
    const readOnlyTokens = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "ReadOnly Assistant",
      accessMode: "read",
      groupAccessMode: "all",
    });

    let readOnlyTools: Awaited<ReturnType<Client["listTools"]>>["tools"] = [];
    await withMcpClient(readOnlyTokens.accessToken, async (client) => {
      readOnlyTools = (await client.listTools()).tools;
      expect(readOnlyTools.some((tool) => tool.name === "create_expense")).toBe(true);
      const groupsOut = await client.callTool({
        name: "list_groups",
        arguments: {},
      });
      expect(groupsOut.isError).not.toBe(true);
      const groupsStructured = groupsOut.structuredContent as {
        groups: Array<{ groupId: string }>;
      };
      expect(
        groupsStructured.groups.some((g) => g.groupId === goaGroupId),
      ).toBe(true);

      const writeDenied = await client.callTool({
        name: "create_expense",
        arguments: {
          groupId: goaGroupId,
          description: "Unauthorized write",
          amountMinor: 10000,
          participantIds: [anay.uid, priya.uid],
          retryKey: "readonly-try-1",
        },
      });
      expect(writeDenied.isError).toBe(true);
    });

    // 2. Group-restricted MCP connection cannot read or write Goa trip when scoped to Other trip.
    const scopedTokens = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "Scoped Assistant",
      accessMode: "read_write",
      groupAccessMode: "selected",
      allowedGroupIds: [otherGroupId],
    });

    await withMcpClient(scopedTokens.accessToken, async (client) => {
      const groupsOut = await client.callTool({
        name: "list_groups",
        arguments: {},
      });
      const groupsList = (
        groupsOut.structuredContent as { groups: Array<{ groupId: string }> }
      ).groups;
      expect(groupsList.map((g) => g.groupId)).toEqual([otherGroupId]);

      const wrongGroupWrite = await client.callTool({
        name: "create_expense",
        arguments: {
          groupId: goaGroupId,
          description: "Wrong group",
          amountMinor: 30000,
          participantIds: [anay.uid, priya.uid],
          retryKey: "wrong-group-1",
        },
      });
      expect(wrongGroupWrite.isError).toBe(true);

      const wrongGroupRead = await client.callTool({
        name: "list_expenses",
        arguments: { groupId: goaGroupId },
      });
      expect(wrongGroupRead.isError).toBe(true);
    });

    // 3. Authorized Read/Write MCP connection creates expense with attribution, handles retry, refreshes, then stops after revocation.
    const rwTokens = await issueMcpTokens({
      idToken: anay.idToken,
      clientName: "ChatGPT",
      accessMode: "read_write",
      groupAccessMode: "selected",
      allowedGroupIds: [goaGroupId],
    });

    let mcpExpenseId = "";
    await withMcpClient(rwTokens.accessToken, async (client) => {
      expect((await client.listTools()).tools).toEqual(readOnlyTools);
      const created = await client.callTool({
        name: "create_expense",
        arguments: {
          groupName: "Goa trip",
          description: "Dinner",
          amountMinor: 60000,
          participantNames: ["me", "Priya", "Dev"],
          retryKey: "mcp-dinner-1",
        },
      });
      expect(created.isError).not.toBe(true);
      const structured = created.structuredContent as {
        replayed: boolean;
        expense: {
          expenseId: string;
          sourceChannel: string;
          sourceLabel: string;
        };
      };
      expect(structured.replayed).toBe(false);
      expect(structured.expense.sourceChannel).toBe("mcp");
      expect(structured.expense.sourceLabel).toBe("ChatGPT");
      mcpExpenseId = structured.expense.expenseId;

      // Retry same key -> replayed: true, no duplicate expense.
      const replayed = await client.callTool({
        name: "create_expense",
        arguments: {
          groupName: "Goa trip",
          description: "Dinner",
          amountMinor: 60000,
          participantNames: ["me", "Priya", "Dev"],
          retryKey: "mcp-dinner-1",
        },
      });
      expect(replayed.isError).not.toBe(true);
      const replayStruct = replayed.structuredContent as {
        replayed: boolean;
        expense: { expenseId: string };
      };
      expect(replayStruct.replayed).toBe(true);
      expect(replayStruct.expense.expenseId).toBe(mcpExpenseId);

      for (const afterVersion of [0, 1]) {
        const history = await client.callTool({
          name: "get_expense_history",
          arguments: { expenseId: mcpExpenseId, afterVersion },
        });
        expect(history.isError).not.toBe(true);
        expect(history.structuredContent).toMatchObject({
          revisions: afterVersion ? [] : [{ version: 1 }],
          nextAfterVersion: null,
        });
      }
    });

    const grants = await callFunction<unknown, { connections: { grantId: string; uid: string }[] }>(
      "listMcpConnections", anay.idToken, {},
    );
    expect(grants.ok).toBe(true);
    if (!grants.ok) throw new Error("Missing connections");
    expect(grants.result.connections.length).toBeGreaterThan(0);
    expect(grants.result.connections.every((row) => row.uid === anay.uid)).toBe(true);
    const afterGrantId = grants.result.connections[0]!.grantId;
    expect((await callFunction("listMcpConnections", outsider.idToken, { afterGrantId })).ok).toBe(false);
    expect((await callFunction("listMcpConnections", anay.idToken, { afterGrantId })).ok).toBe(true);

    // Verify attribution and absence of secrets in Firestore expense doc.
    const anayDb = env
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    const mcpExpenseSnap = await assertSucceeds(
      getDoc(doc(anayDb, "expenses", mcpExpenseId)),
    );
    expect(mcpExpenseSnap.data()?.sourceLabel).toBe("ChatGPT");
    expect(mcpExpenseSnap.data()?.grantId).toBeUndefined();

    // Refresh token rotation works while active.
    const refreshRes = await fetch(`${hostingBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: rwTokens.refreshToken,
        client_id: rwTokens.clientId,
      }),
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    expect(refreshed.expires_in).toBe(21_600);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const token of [rwTokens.accessToken, refreshed.access_token]) {
        const hash = createHash("sha256").update(token).digest("hex");
        const stored = await getDoc(doc(db, "oauthAccessTokens", hash));
        expect(stored.get("expiresAtMs") - Date.parse(stored.get("createdAt")))
          .toBe(21_600_000);
      }
    });

    // Find grantId in mcpConnections and revoke it.
    const connsSnap = await assertSucceeds(
      getDocs(
        query(
          collection(anayDb, "mcpConnections"),
          where("uid", "==", anay.uid),
        ),
      ),
    );
    const chatGptConn = connsSnap.docs.find(
      (d) => d.data().clientId === rwTokens.clientId,
    );
    expect(chatGptConn).toBeDefined();

    const revokeRes = await callFunction(
      "revokeMcpConnection",
      anay.idToken,
      { grantId: chatGptConn!.id },
    );
    expect(revokeRes.ok).toBe(true);

    // Revocation immediately stops the next tool call even with an unexpired token.
    const blockedRes = await fetch(`${hostingBase}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${refreshed.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "list_groups", arguments: {} },
      }),
    });
    expect(blockedRes.status).toBe(401);

    // Revocation also stops token refresh.
    const blockedRefresh = await fetch(`${hostingBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: refreshed.refresh_token,
        client_id: rwTokens.clientId,
      }),
    });
    expect(blockedRefresh.status).toBe(400);
  }, 45000);

  it("enforces a rolling 19/min rate limit across simultaneous web and MCP requests without blocking retries", async () => {
    const groupRes = await callFunction<
      Record<string, unknown>,
      {
        group: { groupId: string };
        members: Array<{ personId: string; displayName: string }>;
      }
    >("createGroup", burstUser.idToken, {
      name: "Burst Group",
      defaultCurrency: "INR",
      members: [{ kind: "guest", displayName: "Buddy" }],
    });
    expect(groupRes.ok).toBe(true);
    if (!groupRes.ok) return;
    const groupId = groupRes.result.group.groupId;
    const buddyId = groupRes.result.members.find(
      (m) => m.displayName === "Buddy",
    )!.personId;

    const tokens = await issueMcpTokens({
      idToken: burstUser.idToken,
      clientName: "Burst Assistant",
      accessMode: "read_write",
      groupAccessMode: "all",
    });

    // Leave two slots open without starting 20 contending Functions workers.
    const ratePath = `rateLimits/account_${burstUser.uid}`;
    const now = Date.now();
    const recent = Array.from({ length: 17 }, (_, i) => now - 17 + i);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), ratePath), {
        timestampsMs: [now - 61_000, ...recent],
      });
    });

    const expense = {
      groupId,
      amountMinor: 200,
      currency: "INR",
      payerId: burstUser.uid,
      participantIds: [burstUser.uid, buddyId],
    };
    const webExpense = (retryKey: string) =>
      callFunction<
        Record<string, unknown>,
        { replayed: boolean; operationId: string }
      >("createExpense", burstUser.idToken, {
        ...expense,
        scopeType: "group",
        description: "Web item",
        retryKey,
      });

    const first = await webExpense("burst-web-0");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.result.replayed).toBe(false);

    // Both channels compete for slot 19. Either can win.
    const [web, mcp] = await Promise.all([
      webExpense("burst-web-1"),
      fetch(`${hostingBase}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${tokens.accessToken}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_expense",
            arguments: {
              ...expense,
              description: "MCP item",
              retryKey: "burst-mcp-0",
            },
          },
        }),
      }),
    ]);
    const body = await mcp.text();
    if (web.ok) {
      expect(mcp.status).toBe(429);
      expect(Number(mcp.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    } else {
      expect(web.code).toBe("RESOURCE_EXHAUSTED");
      expect(mcp.status).toBe(200);
      expect(body).toContain('"structuredContent"');
    }

    await env.withSecurityRulesDisabled(async (ctx) => {
      const rateRef = doc(ctx.firestore(), ratePath);
      const before = (await getDoc(rateRef)).data()?.timestampsMs;
      expect(before).toEqual([
        ...recent,
        expect.any(Number),
        expect.any(Number),
      ]);

      const replay = await webExpense("burst-web-0");
      expect(replay).toMatchObject({
        ok: true,
        result: { replayed: true, operationId: first.result.operationId },
      });
      expect((await getDoc(rateRef)).data()?.timestampsMs).toEqual(before);
    });
  }, 45000);
});
