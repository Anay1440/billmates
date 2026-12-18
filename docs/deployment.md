# Local Firebase and deployment

## Local development

Use Node 22, pnpm 10.32.1 and JDK 21+. If necessary, install the pinned package manager with `npm install -g pnpm@10.32.1`. Ensure Java is on PATH. On Windows the emulator launcher also checks common JDK installation directories. Run commands from the repository root.

| Command | Purpose |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install every workspace package using the committed lockfile |
| `pnpm exec playwright install chromium --only-shell` | Install Chromium for the E2E suite. On Linux CI include `--with-deps` |
| `pnpm dev` | Vite development server, normally http://localhost:5173 |
| `pnpm emulators` | Build the web app and Functions and launch all five local emulators. First use downloads emulator packages |
| `pnpm build:functions` | Rebuild after editing a Function while the emulators run |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | Static checks and pure ledger tests |
| `pnpm test:emulators` | Start isolated services, run synthetic tests and stop them. Stop existing emulators first |
| `pnpm build`, then `pnpm test:e2e` | Compile the production bundles and run phone and desktop Chromium checks on port 4173 |
| `pnpm check` | Run the complete CI verification sequence |

The CLI uses `demo-billmates` explicitly. Use the [Emulator UI](http://127.0.0.1:4000) to inspect synthetic data. Hosting serves the built site on 5000. A GET to [the health endpoint](http://127.0.0.1:5000/api/health) exercises the rewrite to Functions on 5001. Vite proxies /api there via Hosting. Auth uses 9099, Firestore 8080 and Storage 9199. The frontend SDK helper in [firebase.ts](../apps/web/src/firebase.ts) is lazy. Call it on data-backed routes. The calculator works independently.

Firestore and Storage deny all direct access initially. Add scoped reads and emulator tests together. Keep Firebase Functions runtime dependencies in functions/package.json and workspace libraries in devDependencies. The build bundles shared TypeScript into functions/lib and emits a standalone manifest with exact runtime SDK versions. The root SDK dependencies allow Firebase CLI binary discovery under pnpm. Never edit generated files.

## GitHub Actions and self-hosting

[Verify and deploy](../.github/workflows/ci.yml) runs checks on pull requests and main pushes. Deployment requires a successful main push check and an explicit repository switch. No cloud configuration is needed for testing. There is no staging project.

1. Before release, create or select a dedicated Firebase project, enable billing and alerts, register a web app, provision Firestore and Storage, and enable Authentication providers as required. The SDK, Functions and Hosting rewrite use Mumbai (`asia-south1`). Keep the region check in the Functions build aligned. Review the initial deny-all rules before deploying to any existing project.
2. Configure [Google Workload Identity Federation for GitHub](https://github.com/google-github-actions/auth) and a deployment service account. Restrict trust to the intended repository and main branch. Scope deployment access to that project and its runtime service account. Protect the GitHub production environment. Avoid static service account keys.
3. Set the following GitHub Actions variables in the production environment. Vite receives only public Firebase web configuration.

| Variable | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Production project ID |
| `VITE_FIREBASE_CONFIG` | JSON web app config including apiKey, projectId, appId, authDomain, storageBucket and messagingSenderId |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Full workload identity provider resource name |
| `GCP_SERVICE_ACCOUNT` | Deployment service account email |
| `BILLMATES_RUNTIME_ACCOUNT` | Separate runtime identity for Functions. The health endpoint needs no database permissions. |

4. Set **repository variable** `BILLMATES_DEPLOY` to `true` only when ready for production. Each qualifying push deploys rules, indexes and Functions before Hosting, then checks the homepage and health response. No credentials are stored in this repository.
5. If deployment fails, inspect the failed job and identify which services changed. Disable the repository switch while investigating. Revert incompatible changes through a reviewed commit, then re-enable deployment for the corrected main push. A Hosting rollback alone leaves backend changes intact. Deploy new indexes ahead of queries that need them.

## BillMates production

The production project is `billmates-1440`. The [site](https://billmates-1440.web.app) and [health endpoint](https://billmates-1440.web.app/api/health) are the smoke test targets. Keep the local default project set to `demo-billmates`. GitHub uses short-lived credentials bound to the repository and owner IDs, production environment, main branch and push workflow. The runtime identity has no project-level data roles. Review access per command before implementing the ledger.

Firestore and the default Storage bucket are in Mumbai. A project-scoped monthly INR 100 budget sends alerts at 50%, 90% and 100%. Sign-in screens, Web Push and external MCP client onboarding remain future work.

Google and email/password are enabled in Firebase Authentication. No user accounts are needed to view the calculator. Do not store OAuth credentials in the web build.

For a fresh installation, enable the Cloud Billing API for deployment checks. The Firebase CLI checks the default App Engine identity, and second-generation Functions also checks the build and runtime identities. Scope Service Account User to each required identity individually. In this project the default App Engine account has no Editor grant, the Compute Engine build account uses [Cloud Run Builder](https://docs.cloud.google.com/run/docs/deploy-functions), and the runtime is separate. New public endpoints may require a one-time administrator deployment to set invocation permissions. The workflow can update the existing endpoint without broad project administration.

## Service constraints

- [Firebase Functions](https://firebase.google.com/docs/functions/quotas) and [Cloud Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024) require the Blaze billing plan. No-cost allowances may cover light usage. Set budget alerts, limit instance counts, paginate reads and cap uploads. Budget alerts alone do not cap spend.
- [Gemini Apps](https://support.google.com/gemini/answer/17209137?hl=en) currently requires an eligible US adult using a personal Google account with history enabled. Connect on the web, then use on web or mobile. English only.
- [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) documents web-only custom MCP connections. Verify plan, workspace permissions and write access for the target users.
- Recheck client eligibility before launch. The installable BillMates app should work independently of assistant availability.
