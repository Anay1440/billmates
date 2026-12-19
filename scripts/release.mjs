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
  console.log("Deployment settings validated for", project, origin);
}
