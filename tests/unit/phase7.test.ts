import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  primaryHostingOrigin,
  validateDeployment,
} from "../../packages/schemas/src/deployment";

const web = {
  projectId: "fixture-ledger",
  appId: "1:123:web:abc",
  messagingSenderId: "123",
  apiKey: "sample",
  authDomain: "fixture-ledger.firebaseapp.com",
  storageBucket: "fixture-ledger.firebasestorage.app",
};
const env = {
  PROJECT_ID: web.projectId,
  BILLMATES_RUNTIME_ACCOUNT: "runtime@fixture-ledger.iam.gserviceaccount.com",
  VITE_FIREBASE_CONFIG: JSON.stringify(web),
};

it("accepts a matching independent project", () => {
  expect(validateDeployment(env)).toBe(web.projectId);
});
it.each([
  { PROJECT_ID: "demo-billmates" },
  { PROJECT_ID: "other-project" },
  {
    BILLMATES_RUNTIME_ACCOUNT: "runtime@other-project.iam.gserviceaccount.com",
  },
  { VITE_FIREBASE_CONFIG: "{" },
  ...[
    { private_key: "secret" },
    { apiKey: "" },
    { storageBucket: "other.appspot.com" },
    { messagingSenderId: "456" },
  ].map((overrides) => ({
    VITE_FIREBASE_CONFIG: JSON.stringify({ ...web, ...overrides }),
  })),
])("rejects invalid or mixed settings %#", (overrides) => {
  expect(() => validateDeployment({ ...env, ...overrides })).toThrow();
});

it("uses the primary site independently of the Firebase project ID", () => {
  const { targets } = JSON.parse(readFileSync(".firebaserc", "utf8"));
  expect(primaryHostingOrigin(targets, "billmates-1440")).toBe(
    "https://billmates.web.app",
  );
  expect(() => primaryHostingOrigin(targets, "unknown-project")).toThrow();
  expect(() =>
    primaryHostingOrigin(
      { sample: { hosting: { primary: ["one", "two"] } } },
      "sample",
    ),
  ).toThrow();
});
