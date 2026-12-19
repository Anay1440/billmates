import { projects } from "./tests/browserProjects";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e-emulators",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:5000" },
  projects,
});
