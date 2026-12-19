import { readFileSync } from "node:fs";
import {
  primaryHostingOrigin,
  validateDeployment,
} from "../packages/schemas/src/deployment.ts";
import { smokeTest } from "./smoke.ts";

const project = validateDeployment(process.env);
const { targets } = JSON.parse(readFileSync(".firebaserc", "utf8"));
const origin = primaryHostingOrigin(targets, project);
if (process.argv[2] === "smoke") {
  await smokeTest(origin);
  console.log("Public release checks passed for", project, origin);
} else {
  if (!process.env.VITE_FIREBASE_VAPID_KEY?.trim()) {
    console.warn("::warning::Web Push disabled. Set VITE_FIREBASE_VAPID_KEY to the public Firebase Web Push certificate key before building.");
  }
  console.log("Deployment settings validated for", project, origin);
}
