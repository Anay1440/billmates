import { beforeAll, afterAll, it, expect } from "vitest";
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";
import { healthResponse } from "../../packages/schemas/src";

const projectId = "demo-billmates";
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
  "denies %s direct database and file access",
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

it("creates a synthetic account only on the Auth emulator", async () => {
  const result = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  );
  expect(result.ok).toBe(true);
  expect(await result.json()).toHaveProperty("localId");
});

it("routes Hosting requests to the health function", async () => {
  const response = await fetch("http://127.0.0.1:5000/api/health");
  expect(response.status).toBe(200);
  expect(healthResponse.parse(await response.json()).ok).toBe(true);
}, 30000);
