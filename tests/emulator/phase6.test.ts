process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= "127.0.0.1:9199";
process.env.GCLOUD_PROJECT ??= "demo-billmates";

import { beforeAll, describe, expect, it } from "vitest";
import { parseCsv } from "../../packages/core/src";
import type { ExportAccountDataResult } from "../../packages/schemas/src";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db as adminDb } from "../../functions/src/admin";

const projectId = "demo-billmates";
const authBase = "http://127.0.0.1:9099";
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

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { host: "127.0.0.1", port: 8080 },
  });
});

describe("Phase 6 migration, bounded imports, exports, exchange rates & rules", () => {
  it("imports Splitwise CSV with ambiguous rows, resumes interrupted jobs without duplicates, and skips reimports", async () => {
    const suffix = Date.now().toString(36);
    const anay = await createUser(`p6.anay.${suffix}@example.com`);
    const priya = await createUser(`p6.priya.${suffix}@example.com`);
    const outsider = await createUser(`p6.out.${suffix}@example.com`);

    await callFunction("completeOnboarding", anay.idToken, {
      displayName: "Anay",
      username: `p6_anay_${suffix}`,
      defaultCurrency: "INR",
      themeAccent: "Graphite",
      appearanceMode: "system",
    });
    await callFunction("completeOnboarding", priya.idToken, {
      displayName: "Priya",
      username: `p6_priya_${suffix}`,
      defaultCurrency: "INR",
      themeAccent: "Teal",
      appearanceMode: "light",
    });
    await callFunction("completeOnboarding", outsider.idToken, {
      displayName: "Outsider",
      username: `p6_out_${suffix}`,
      defaultCurrency: "USD",
      themeAccent: "Indigo",
      appearanceMode: "dark",
    });

    const fr1 = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      anay.idToken,
      { targetUid: priya.uid },
    );
    expect(fr1.ok).toBe(true);
    if (fr1.ok) {
      expect(
        (
          await callFunction("respondFriendRequest", priya.idToken, {
            pairId: fr1.result.pairId,
            decision: "accept",
          })
        ).ok,
      ).toBe(true);
    }

    const grpRes = await callFunction<unknown, { group: { groupId: string } }>(
      "createGroup",
      anay.idToken,
      {
        name: "Splitwise Import Trip",
        defaultCurrency: "INR",
        members: [{ kind: "user", uid: priya.uid }],
      },
    );
    expect(grpRes.ok).toBe(true);
    if (!grpRes.ok) return;
    const groupId = grpRes.result.group.groupId;
    const exportSplitwise = (user: SyntheticUser) =>
      callFunction<unknown, ExportAccountDataResult>("exportAccountData", user.idToken, {
        groupId, format: "splitwise_csv",
      });
    expect(await exportSplitwise(outsider)).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });
    expect(await callFunction("exportAccountData", anay.idToken, { format: "splitwise_csv" }))
      .toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });

    const splitwiseCsv = [
      "Date,Description,Category,Cost,Currency,Anay,Priya,Dev",
      '2026-04-01,"Hotel, Goa",Lodging,100.00,USD,50.00,-50.00,0.00',
      "2026-04-02,Settlement from Priya,General,20.00,USD,-20.00,20.00,0.00",
      "2026-04-03,Unbalanced dinner,Food,50.00,USD,30.00,-10.00,0.00",
      "2026-04-04,Cab to airport,Transport,600.00,INR,400.00,-200.00,-200.00",
      "2026-04-05,Total balance, , ,USD,30.00,-30.00,0.00",
    ].join("\n");

    for (const [index, content] of [
      splitwiseCsv + ",extra",
      'recordType,sourceId,currency,participantsJson\nexpense,e1,USD,[null]',
      'recordType,sourceId,currency,importedNetJson\nexpense,e1,USD,"{""netAllocations"":42}"',
    ].entries()) {
      const importId = "invalid_" + suffix + "_" + index;
      const invalid = await callFunction("createImportJob", anay.idToken, { groupId, importId, content });
      expect(invalid).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
      expect((await adminDb.collection("importJobs").doc(importId).get()).exists).toBe(false);
    }

    // 1. Initial preview flags Dev as unresolved participant.
    const preview1 = await callFunction<
      unknown,
      {
        unresolvedParticipants: Array<{ rawName: string }>;
        counts: { ready: number; held: number; skipped: number };
      }
    >("previewImport", anay.idToken, {
      groupId,
      format: "auto",
      content: splitwiseCsv,
    });
    expect(preview1.ok).toBe(true);
    if (!preview1.ok) return;
    expect(
      preview1.result.unresolvedParticipants.map((u) => u.rawName),
    ).toContain("Dev");

    // 2. Map Dev to a new guest and re-preview.
    const preview2 = await callFunction<
      unknown,
      {
        importId: string;
        unresolvedParticipants: Array<{ rawName: string }>;
        counts: {
          ready: number;
          held: number;
          skipped: number;
          importedNet: number;
        };
      }
    >("previewImport", anay.idToken, {
      groupId,
      format: "auto",
      content: splitwiseCsv,
      participantMappings: {
        Dev: { kind: "guest", displayName: "Dev" },
      },
    });
    expect(preview2.ok).toBe(true);
    if (!preview2.ok) return;
    expect(preview2.result.unresolvedParticipants).toEqual([]);
    expect(preview2.result.counts.ready).toBe(3);
    expect(preview2.result.counts.importedNet).toBe(2);
    expect(preview2.result.counts.held).toBe(1);
    expect(preview2.result.counts.skipped).toBe(1);

    // 3. Create bounded import job.
    const createJobRes = await callFunction<
      unknown,
      { job: { importId: string; status: string }; created: boolean }
    >("createImportJob", anay.idToken, {
      groupId,
      format: "splitwise_csv",
      content: splitwiseCsv,
      participantMappings: {
        Dev: { kind: "guest", displayName: "Dev" },
      },
      importId: preview2.result.importId,
      fileName: "splitwise.csv",
    });
    expect(createJobRes.ok).toBe(true);
    if (!createJobRes.ok) return;
    expect(createJobRes.result.created).toBe(true);
    const importId = createJobRes.result.job.importId;

    // Retrying createImportJob with same importId is idempotent.
    const retryCreate = await callFunction<
      unknown,
      { job: { importId: string }; created: boolean }
    >("createImportJob", anay.idToken, {
      groupId,
      format: "splitwise_csv",
      content: splitwiseCsv,
      participantMappings: {
        Dev: { kind: "guest", displayName: "Dev" },
      },
      importId,
    });
    expect(retryCreate.ok).toBe(true);
    if (retryCreate.ok) {
      expect(retryCreate.result.created).toBe(false);
    }

    // A second plan can be ready before the first job has written anything.
    const overlapId = "overlap_" + suffix;
    const overlap = await callFunction("createImportJob", anay.idToken, {
      groupId,
      content: splitwiseCsv,
      importId: overlapId,
    });
    expect(overlap.ok).toBe(true);

    // 4. Simulate interrupted batch: process only first 2 rows, then resume.
    const batch1 = await callFunction<
      unknown,
      {
        job: {
          status: string;
          nextIndex: number;
          importedCount: number;
          heldCount: number;
        };
        processedThisCall: number;
        done: boolean;
      }
    >("processImportJob", anay.idToken, { importId, maxRows: 2 });
    expect(batch1.ok).toBe(true);
    if (!batch1.ok) return;
    expect(batch1.result.done).toBe(false);
    expect(batch1.result.processedThisCall).toBe(2);
    expect(batch1.result.job.importedCount).toBe(2);
    expect(batch1.result.job.heldCount).toBe(1);

    // Simulate interruption where nextIndex wasn't advanced yet by rolling nextIndex back to 0 in Firestore
    // and confirming replay via deterministic retryKey produces zero duplicate debt!
    await adminDb
      .collection("importJobs")
      .doc(importId)
      .update({
        nextIndex: 0,
        status: "processing",
        rows: (await adminDb.collection("importJobs").doc(importId).get())
          .data()!
          .rows.map((r: Record<string, unknown>) => ({
            ...r,
            status: r.planStatus,
          })),
      });

    const resumed = await callFunction<
      unknown,
      {
        job: {
          status: string;
          importedCount: number;
          replayedCount: number;
          heldCount: number;
          skippedCount: number;
        };
        done: boolean;
      }
    >("processImportJob", anay.idToken, { importId, maxRows: 10 });
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.result.done).toBe(true);
    expect(resumed.result.job.status).toBe("completed");
    expect(resumed.result.job.replayedCount).toBe(2);
    expect(resumed.result.job.importedCount).toBe(1);
    expect(resumed.result.job.heldCount).toBe(1);
    expect(resumed.result.job.skippedCount).toBe(1);

    const duplicate = await callFunction("processImportJob", anay.idToken, {
      importId: overlapId,
      maxRows: 10,
    });
    expect(duplicate).toMatchObject({
      ok: true,
      result: { done: true, job: { importedCount: 0, skippedCount: 4, heldCount: 1 } },
    });

    // Verify exact net balances in Firestore (USD +30 / -30 and INR +400 / -200 / -200)
    const balsSnap = await adminDb
      .collection("balances")
      .where("groupId", "==", groupId)
      .get();
    const usdAnay = balsSnap.docs
      .map((d) => d.data())
      .find((b) => b.currency === "USD" && b.personId === anay.uid);
    const usdPriya = balsSnap.docs
      .map((d) => d.data())
      .find((b) => b.currency === "USD" && b.personId === priya.uid);
    const inrAnay = balsSnap.docs
      .map((d) => d.data())
      .find((b) => b.currency === "INR" && b.personId === anay.uid);
    expect(usdAnay?.netMinor).toBe(3000);
    expect(usdPriya?.netMinor).toBe(-3000);
    expect(inrAnay?.netMinor).toBe(40000);

    const exported = await exportSplitwise(priya);
    expect(exported).toMatchObject({
      ok: true,
      result: {
        format: "splitwise_csv",
        counts: { groups: 1, expenses: 2, settlements: 1 },
      },
    });
    if (!exported.ok) return;
    const { content } = exported.result;
    expect(content).not.toContain(anay.uid);
    expect(content).not.toContain(priya.email);
    const { headers, rows } = parseCsv(content);
    const net = (name: string, currency: string) =>
      rows.find(r => r.cells[1] === "Total balance" && r.cells[4] === currency)?.cells[headers.indexOf(name)];
    expect(net("Anay", "USD")).toBe("30.00");
    expect(net("Priya", "USD")).toBe("-30.00");
    expect(net("Anay", "INR")).toBe("400.00");
    expect(net("Dev", "INR")).toBe("-200.00");

    // Verify imported_net expense keeps payer/share unknown and allows descriptive edit only.
    const expSnap = await adminDb
      .collection("expenses")
      .where("groupId", "==", groupId)
      .get();
    const hotelExp = expSnap.docs
      .map((d) => d.data())
      .find((e) => e.description === "Hotel, Goa");
    expect(hotelExp?.splitMethod).toBe("imported_net");
    expect(
      (
        hotelExp?.participants as Array<{
          paidMinor: number;
          shareMinor: number;
        }>
      ).every((p) => p.paidMinor === 0 && p.shareMinor === 0),
    ).toBe(true);

    const financialEdit = await callFunction("editExpense", anay.idToken, {
      expenseId: hotelExp!.expenseId,
      expectedVersion: hotelExp!.version,
      amountMinor: 12000,
      retryKey: `fin_edit_${suffix}`,
    });
    expect(financialEdit.ok).toBe(false);

    const descEdit = await callFunction("editExpense", anay.idToken, {
      expenseId: hotelExp!.expenseId,
      expectedVersion: hotelExp!.version,
      description: "Hotel, North Goa",
      retryKey: `desc_edit_${suffix}`,
    });
    expect(descEdit.ok).toBe(true);

    // 5. Reimporting the same Splitwise CSV with a fresh importId adds no debt.
    const reimportCsv = splitwiseCsv.replace("Hotel, Goa", "Hotel, North Goa");
    const rePreview = await callFunction<
      unknown,
      {
        importId: string;
        counts: { ready: number; skipped: number };
      }
    >("previewImport", anay.idToken, {
      groupId,
      format: "splitwise_csv",
      content: reimportCsv,
      importId: `reimport_${suffix}`,
      participantMappings: {
        Dev: { kind: "guest", displayName: "Dev" },
      },
    });
    expect(rePreview.ok).toBe(true);
    if (!rePreview.ok) return;
    // Cab to airport (row 5) is skipped; Hotel was renamed so only unchanged row is skipped,
    // let's reimport the exact original CSV and confirm both rows skip!
    const exactRePreview = await callFunction<
      unknown,
      {
        importId: string;
        counts: { ready: number; skipped: number };
      }
    >("previewImport", anay.idToken, {
      groupId,
      format: "splitwise_csv",
      content: splitwiseCsv,
      importId: `reimport_exact_${suffix}`,
      participantMappings: {
        Dev: { kind: "guest", displayName: "Dev" },
      },
    });
    expect(exactRePreview.ok).toBe(true);
    if (exactRePreview.ok) {
      // Cab to airport is skipped as already_imported (Hotel was renamed so its description changed).
      expect(exactRePreview.result.counts.skipped).toBeGreaterThanOrEqual(2);
    }

    // 6. Firestore rules for importJobs: owner can read, outsider cannot, client writes denied.
    const ownerDb = testEnv
      .authenticatedContext(anay.uid, { email_verified: true })
      .firestore();
    const outsiderDb = testEnv
      .authenticatedContext(outsider.uid, { email_verified: true })
      .firestore();
    const oldJobs = await callFunction<unknown, unknown[]>(
      "getLegacyImportActivity",
      anay.idToken,
      [importId],
    );
    expect(oldJobs.ok && oldJobs.result).toEqual([
      expect.objectContaining({ importId, fileName: null }),
    ]);
    const deniedJobs = await callFunction<unknown, unknown[]>(
      "getLegacyImportActivity",
      outsider.idToken,
      [importId],
    );
    expect(deniedJobs.ok && deniedJobs.result).toEqual([]);
    await assertSucceeds(getDoc(doc(ownerDb, "importActivity", importId)));
    await assertFails(getDoc(doc(outsiderDb, "importActivity", importId)));
    await assertFails(
      setDoc(doc(ownerDb, "importActivity", importId), { ownerUid: anay.uid }),
    );
    expect(
      (await callFunction("undoImportJob", priya.idToken, { importId })).ok,
    ).toBe(false);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(
        (await callFunction("undoImportJob", anay.idToken, { importId })).ok,
      ).toBe(true);
    }
    expect(
      (await adminDb.collection("importActivity").doc(importId).get()).data()
        ?.undoSkipped,
    ).toBe(1);
    expect(
      (
        await adminDb
          .collection("balances")
          .doc(groupId + "_USD_" + anay.uid)
          .get()
      ).data()?.netMinor,
    ).toBe(5000);
    expect(
      (
        await adminDb
          .collection("balances")
          .doc(groupId + "_INR_" + anay.uid)
          .get()
      ).data()?.netMinor,
    ).toBe(0);
    expect(await exportSplitwise(anay)).toMatchObject({
      ok: true, result: { counts: { groups: 1, expenses: 1, settlements: 0 } },
    });
    // Exercise a full-size file in bounded batches with existing unrelated debt.
    const bulkId = "bulk_" + suffix;
    const bulk = await callFunction("createImportJob", anay.idToken, {
      groupId,
      importId: bulkId,
      format: "splitwise_csv",
      assumeSinglePayer: true,
      content: [
        "Date,Description,Category,Cost,Currency,Anay,Priya",
        ...Array.from(
          { length: 200 },
          (_, i) => "2026-01-01,Snack " + i + ",Food,3.25,USD,1.25,-1.25",
        ),
      ].join("\n"),
    });
    expect(bulk.ok).toBe(true);
    for (const command of ["processImportJob", "undoImportJob"]) {
      for (let batch = 1; batch <= 8; batch++) {
        const res = await callFunction<unknown, { done: boolean }>(
          command,
          anay.idToken,
          { importId: bulkId, maxRows: 25 },
        );
        expect(res.ok && res.result.done === (batch === 8)).toBe(true);
      }
      const active = command === "processImportJob";
      expect(
        (
          await adminDb
            .collection("balances")
            .doc(groupId + "_USD_" + anay.uid)
            .get()
        ).data()?.netMinor,
      ).toBe(active ? 30000 : 5000);
      const summary = (
        await adminDb.collection("importActivity").doc(bulkId).get()
      ).data()!;
      const pairs = await adminDb
        .collection("pairBalances")
        .where("groupId", "==", groupId)
        .get();
      const pair = pairs.docs
        .map((d) => d.data())
        .find((p) => p.currency === "USD");
      expect(Math.abs(pair!.amountMinor)).toBe(active ? 30000 : 5000);
      expect(summary.importedCount).toBe(200);
      expect(summary.rows).toBeUndefined();
      const expense = (
        await adminDb
          .collection("expenses")
          .where("importSource.importId", "==", bulkId)
          .limit(1)
          .get()
      ).docs[0]!.data();
      expect(expense.status).toBe(active ? "active" : "deleted");
      expect(expense.participants).toContainEqual(
        expect.objectContaining({
          personId: anay.uid,
          paidMinor: 325,
          shareMinor: 200,
        }),
      );
    }
    // Bulk undo must respect the same membership cutoff as an individual edit.
    const departureId = "departure_" + suffix;
    const departure = await callFunction("createImportJob", anay.idToken, {
      groupId,
      importId: departureId,
      format: "splitwise_csv",
      assumeSinglePayer: true,
      content: [
        "Date,Description,Category,Cost,Currency,Anay,Priya",
        "2026-01-02,Departure,Food,3.25,USD,1.25,-1.25",
      ].join("\n"),
    });
    expect(departure.ok).toBe(true);
    const job = { importId: departureId, maxRows: 25 };
    expect((await callFunction("processImportJob", anay.idToken, job)).ok).toBe(true);
    expect((await callFunction("leaveGroup", priya.idToken, { groupId })).ok).toBe(true);
    expect((await callFunction("undoImportJob", anay.idToken, job)).ok).toBe(true);
    const activity = await adminDb.collection("importActivity").doc(departureId).get();
    expect(activity.get("undoSkipped")).toBe(1);
    const balance = await adminDb.collection("balances").doc(groupId + "_USD_" + anay.uid).get();
    expect(balance.get("netMinor")).toBe(5125);

    await assertSucceeds(getDoc(doc(ownerDb, "importJobs", importId)));
    await assertFails(getDoc(doc(outsiderDb, "importJobs", importId)));
    await assertFails(
      setDoc(doc(ownerDb, "importJobs", `client_job_${suffix}`), {
        ownerUid: anay.uid,
      }),
    );
  }, 90_000);

  it("round-trips BillMates JSON and CSV exports into new groups and enforces archive freeze", async () => {
    const suffix = `rt_${Date.now().toString(36)}`;
    const alice = await createUser(`p6.alice.${suffix}@example.com`);
    const bob = await createUser(`p6.bob.${suffix}@example.com`);

    await callFunction("completeOnboarding", alice.idToken, {
      displayName: "Alice",
      username: `p6_alice_${suffix}`,
      defaultCurrency: "INR",
      themeAccent: "Graphite",
      appearanceMode: "system",
    });
    await callFunction("completeOnboarding", bob.idToken, {
      displayName: "Bob",
      username: `p6_bob_${suffix}`,
      defaultCurrency: "INR",
      themeAccent: "Teal",
      appearanceMode: "light",
    });

    const fr2 = await callFunction<Record<string, unknown>, { pairId: string }>(
      "sendFriendRequest",
      alice.idToken,
      { targetUid: bob.uid },
    );
    expect(fr2.ok).toBe(true);
    if (fr2.ok) {
      expect(
        (
          await callFunction("respondFriendRequest", bob.idToken, {
            pairId: fr2.result.pairId,
            decision: "accept",
          })
        ).ok,
      ).toBe(true);
    }

    const grpA = await callFunction<unknown, { group: { groupId: string } }>(
      "createGroup",
      alice.idToken,
      {
        name: "Source Group",
        defaultCurrency: "INR",
        members: [{ kind: "user", uid: bob.uid }],
      },
    );
    const grpB = await callFunction<unknown, { group: { groupId: string } }>(
      "createGroup",
      alice.idToken,
      {
        name: "JSON Target Group",
        defaultCurrency: "INR",
        members: [{ kind: "user", uid: bob.uid }],
      },
    );
    const grpC = await callFunction<unknown, { group: { groupId: string } }>(
      "createGroup",
      alice.idToken,
      {
        name: "CSV Target Group",
        defaultCurrency: "INR",
        members: [{ kind: "user", uid: bob.uid }],
      },
    );
    expect(grpA.ok && grpB.ok && grpC.ok).toBe(true);
    if (!grpA.ok || !grpB.ok || !grpC.ok) return;

    const groupAId = grpA.result.group.groupId;
    const groupBId = grpB.result.group.groupId;
    const groupCId = grpC.result.group.groupId;

    // Multi-payer weighted expense + USD expense + repayment
    await callFunction("createExpense", alice.idToken, {
      scopeType: "group",
      groupId: groupAId,
      description: "Multi-payer dinner",
      amountMinor: 100000,
      currency: "INR",
      splitMethod: "shares",
      contributions: [
        { personId: alice.uid, paidMinor: 70000 },
        { personId: bob.uid, paidMinor: 30000 },
      ],
      weightedShares: [
        { personId: alice.uid, weight: 3 },
        { personId: bob.uid, weight: 1 },
      ],
      retryKey: `mp_${suffix}`,
    });

    await callFunction("recordSettlement", bob.idToken, {
      scopeType: "group",
      groupId: groupAId,
      fromPersonId: bob.uid,
      toPersonId: alice.uid,
      amountMinor: 5000,
      currency: "INR",
      note: "Partial UPI",
      retryKey: `set_${suffix}`,
    });

    // Export JSON & CSV and verify no credentials/emails leak.
    const jsonExport = await callFunction<
      unknown,
      { content: string; counts: { expenses: number; settlements: number } }
    >("exportAccountData", alice.idToken, {
      groupId: groupAId,
      format: "json",
    });
    const csvExport = await callFunction<
      unknown,
      { content: string; counts: { expenses: number; settlements: number } }
    >("exportAccountData", alice.idToken, {
      groupId: groupAId,
      format: "csv",
    });
    expect(jsonExport.ok && csvExport.ok).toBe(true);
    if (!jsonExport.ok || !csvExport.ok) return;

    expect(jsonExport.result.counts).toEqual({
      groups: 1,
      expenses: 1,
      settlements: 1,
    });
    expect(jsonExport.result.content).not.toContain(alice.email);
    expect(csvExport.result.content).not.toContain(alice.email);

    // Import JSON into Group B
    const jobB = await callFunction<unknown, { job: { importId: string } }>(
      "createImportJob",
      alice.idToken,
      {
        groupId: groupBId,
        format: "billmates_json",
        content: jsonExport.result.content,
      },
    );
    expect(jobB.ok).toBe(true);
    if (!jobB.ok) return;
    const procB = await callFunction<unknown, { done: boolean }>(
      "processImportJob",
      alice.idToken,
      { importId: jobB.result.job.importId, maxRows: 10 },
    );
    expect(procB.ok && procB.result.done).toBe(true);

    // Import CSV into Group C
    const jobC = await callFunction<unknown, { job: { importId: string } }>(
      "createImportJob",
      alice.idToken,
      {
        groupId: groupCId,
        format: "billmates_csv",
        content: csvExport.result.content,
      },
    );
    expect(jobC.ok).toBe(true);
    if (!jobC.ok) return;
    const procC = await callFunction<unknown, { done: boolean }>(
      "processImportJob",
      alice.idToken,
      { importId: jobC.result.job.importId, maxRows: 10 },
    );
    expect(procC.ok && procC.result.done).toBe(true);

    // Bob owed Alice 5000 (75000 share - 30000 paid = 45000? Wait: 70000 paid - 75000 share = -5000 for Alice!
    // Wait: Alice paid 70000, share 75000 -> Alice net -5000; Bob paid 30000, share 25000 -> Bob net +5000.
    // Then Bob sent 5000 -> Bob net +10000, Alice net -10000).
    // Either way, Group B and Group C balances must match Group A identically!
    const getGroupInrMap = async (gid: string) => {
      const snap = await adminDb
        .collection("balances")
        .where("groupId", "==", gid)
        .get();
      return Object.fromEntries(
        snap.docs.map((d) => [d.data().personId, d.data().netMinor]),
      );
    };
    const balA = await getGroupInrMap(groupAId);
    const balB = await getGroupInrMap(groupBId);
    const balC = await getGroupInrMap(groupCId);
    expect(balB).toEqual(balA);
    expect(balC).toEqual(balA);

    // Archive Group B and confirm imports are blocked.
    await callFunction("archiveGroup", alice.idToken, { groupId: groupBId });
    const blockedImport = await callFunction("createImportJob", alice.idToken, {
      groupId: groupBId,
      format: "billmates_json",
      content: jsonExport.result.content,
      importId: `blocked_${suffix}`,
    });
    expect(blockedImport.ok).toBe(false);
    if (!blockedImport.ok) {
      expect(blockedImport.code).toBe("FAILED_PRECONDITION");
    }
  }, 30_000);

  it("caches informational exchange rates, reports missing rates cleanly, and protects exchangeRates rules", async () => {
    const suffix = `fx_${Date.now().toString(36)}`;
    const user = await createUser(`p6.fx.${suffix}@example.com`);
    const unverified = await createUser(`p6.unv.${suffix}@example.com`, false);

    await callFunction("completeOnboarding", user.idToken, {
      displayName: "FX User",
      username: `p6_fx_${suffix}`,
      defaultCurrency: "INR",
      themeAccent: "Graphite",
      appearanceMode: "system",
    });

    // Seed cached INR exchange rate doc omitting AED to verify missing-rate reporting.
    const nowIso = new Date().toISOString();
    await adminDb
      .collection("exchangeRates")
      .doc("INR")
      .set({
        baseCurrency: "INR",
        rates: {
          INR: 1,
          USD: 0.012,
          EUR: 0.011,
        },
        provider: "Synthetic Test Rates",
        fetchedAt: nowIso,
        rateDate: nowIso.slice(0, 10),
      });

    const fxRes = await callFunction<
      unknown,
      {
        baseCurrency: string;
        cached: boolean;
        complete: boolean;
        missingCurrencies: string[];
        rates: Record<string, number>;
      }
    >("getExchangeRates", user.idToken, {
      baseCurrency: "INR",
      forceRefresh: false,
    });
    expect(fxRes.ok).toBe(true);
    if (!fxRes.ok) return;
    expect(fxRes.result.cached).toBe(true);
    expect(fxRes.result.complete).toBe(false);
    expect(fxRes.result.missingCurrencies).toContain("AED");
    expect(fxRes.result.rates.USD).toBe(0.012);

    // Rules: verified can read exchangeRates, unverified cannot, client writes denied.
    const verifiedDb = testEnv
      .authenticatedContext(user.uid, { email_verified: true })
      .firestore();
    const unverifiedDb = testEnv
      .authenticatedContext(unverified.uid, { email_verified: false })
      .firestore();
    await assertSucceeds(getDoc(doc(verifiedDb, "exchangeRates", "INR")));
    await assertFails(getDoc(doc(unverifiedDb, "exchangeRates", "INR")));
    await assertFails(
      setDoc(doc(verifiedDb, "exchangeRates", "INR"), { baseCurrency: "INR" }),
    );
  }, 20_000);
});
