# Local Firebase and deployment

## Local development

Use Node 22, pnpm 10.32.1 and JDK 21+. If necessary, install the pinned package manager with `npm install -g pnpm@10.32.1`. Ensure Java is on PATH. On Windows the emulator launcher also checks common JDK installation directories. Run commands from the repository root.

| Command | Purpose |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install every workspace package using the committed lockfile |
| `pnpm exec playwright install chromium webkit --only-shell` | Install Chromium and WebKit for the E2E suite. On Linux CI include `--with-deps` |
| `pnpm dev` | Vite development server, normally http://localhost:5173 |
| `pnpm dev --host` | Vite development server exposed on the local network for phone testing |
| `pnpm emulators` | Build the web app and Functions and launch all five local emulators. First use downloads emulator packages |
| `pnpm build:functions` | Rebuild after editing a Function while the emulators run |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` | Static checks and pure ledger tests |
| `pnpm test:emulators` | Start isolated services, run synthetic tests and stop them. Stop existing emulators first |
| `pnpm build`, then `pnpm test:e2e` | Compile the production bundles and run Android Chromium, iPhone WebKit and desktop Chromium profile checks on port 4173 |
| `pnpm test:e2e:emulators` | Build and run authenticated Android Chromium, iPhone WebKit and desktop Chromium profile checks against the local Firebase Emulators on port 5000 |
| `pnpm check` | Run the complete CI verification sequence (lint, types, unit tests, build, emulator tests, phone/desktop e2e, and emulator e2e) |

The CLI uses `demo-billmates` explicitly. Use the [Emulator UI](http://127.0.0.1:4000) to inspect synthetic data. Hosting serves the built site on 5000. A GET to [the health endpoint](http://127.0.0.1:5000/api/health) exercises the rewrite to Functions on 5001. Vite proxies /api there via Hosting. Auth uses 9099, Firestore 8080 and Storage 9199. The frontend SDK helper in [firebase.ts](../apps/web/src/firebase.ts) is lazy and connects its SDKs to the hostname used to open the page, so LAN testing reaches this computer rather than the phone. Call it on data-backed routes. The calculator works independently.

### Testing on a phone over Wi-Fi

The auth, Firestore, Functions, Storage and Hosting emulators listen on all interfaces (`0.0.0.0`). Use this only on a trusted network because emulators have no authentication; they hold synthetic demo data only. Stop both processes when finished.

1. Find this computer's Wi-Fi IPv4 address (for example `192.168.1.20`) with `ipconfig` on Windows. Confirm the phone is on the same Wi-Fi network.
2. Start the emulators in one terminal: `pnpm emulators`.
3. Start the hot-reloading web app on the LAN in another terminal: `pnpm dev --host`.
4. On the phone, open the **Network** URL Vite prints, such as `http://192.168.1.20:5173`. Keep the page on that IP; using `localhost` on the phone will not reach this computer.
5. If Windows Firewall prompts, allow Node.js and Java on private networks. Set the Wi-Fi network profile to **Private** if the devices still cannot connect.

Plain HTTP on a LAN IP cannot register a service worker or install the PWA; use this setup for browser testing. Use HTTPS or a trusted tunnel when verifying install, offline caching or push behavior.

Firestore permits scoped reads. Authoritative writes and receipt access go through Functions. Keep Firebase Functions runtime dependencies in functions/package.json and workspace libraries in devDependencies. The build bundles shared TypeScript into functions/lib and emits a standalone manifest with exact runtime SDK versions. The root SDK dependencies allow Firebase CLI binary discovery under pnpm. Never edit generated files.

### Function startup

Add functions as named re-exports in [the Functions entry point](../functions/src/index.ts). The build derives a lookup table from these exports. Firebase discovery sees every endpoint. At runtime a known `FUNCTION_TARGET` loads only its handler module and dependencies, including any handlers defined in that same module. Global options load first. Leave `FUNCTION_TARGET` unset during build and discovery.

The build checks that representative HTTP, callable and scheduled handlers have the same configuration in both modes. For a cold-start check, time a first request after scale-to-zero and repeat it on the warm instance. Check OAuth discovery, a ledger sync and an expense with a stable retry key. Verify that a receipt upload still works when Storage initializes on first use.

## Independent installation

Use a clean checkout and a new Firebase project owned by the operator. Keep the checked-in default of `demo-billmates`. Leave automatic deployment off. Run the local installation commands above and `pnpm check` **before** setting cloud variables. Use synthetic accounts and data throughout acceptance.

1. Register a Firebase web app, enable Blaze billing and set budget alerts. Create the default Firestore database in Native mode and provision the default Storage bucket in Mumbai. The web client, Functions and Hosting rewrites target `asia-south1`. Enable Email/Password and Google sign-in, set a support email and check that your Hosting domain is authorized in Authentication.
2. Enable Cloud Billing API, Cloud Functions, Cloud Run, Cloud Build, Artifact Registry and Cloud Scheduler. Check the [Functions setup guide](https://firebase.google.com/docs/functions/get-started). Use an authorized administrator for the initial deploy, including public invocation of HTTP and callable endpoints. Keep the scheduled job restricted to its scheduler identity.
3. Create a dedicated runtime service account in that project. Grant Firestore document read/write access (Datastore User), Storage Object User on the default bucket, Firebase Auth user deletion for account cleanup and FCM send permission for push. Use a separate build identity with [Cloud Run Builder](https://docs.cloud.google.com/run/docs/deploy-functions). Grant the deployer Service Account User on required identities individually. Keep credentials outside the checkout and the web config.
4. In a fresh Bash shell, replace the examples with your project ID, runtime account and **public** config from Project settings. Use the actual bucket name and matching app and sender IDs. The validator allows the six fields below plus optional `measurementId` and `databaseURL`. It checks configuration consistency locally. Verify ownership and IAM separately.

```sh
set -eu
export PROJECT_ID='your-project-id'
export BILLMATES_RUNTIME_ACCOUNT="billmates-runtime@$PROJECT_ID.iam.gserviceaccount.com"
export VITE_FIREBASE_CONFIG='{"projectId":"your-project-id","apiKey":"replace","appId":"1:123:web:replace","authDomain":"your-project-id.firebaseapp.com","storageBucket":"your-project-id.firebasestorage.app","messagingSenderId":"123"}'
pnpm exec firebase login
pnpm exec firebase projects:list
pnpm exec firebase hosting:sites:list --project "$PROJECT_ID"
# Replace the first "$PROJECT_ID" below with the site ID for a secondary site.
pnpm exec firebase target:apply hosting primary "$PROJECT_ID" --project "$PROJECT_ID"
pnpm release:validate
pnpm build
pnpm exec firebase deploy --only firestore,storage --project "$PROJECT_ID"
# Optional for a new bucket. Merge existing lifecycle rules before updating an existing bucket.
BUCKET=$(node -p 'JSON.parse(process.env.VITE_FIREBASE_CONFIG).storageBucket')
gcloud storage buckets update "gs://$BUCKET" --lifecycle-file=storage.lifecycle.json
# Allow CORS reads for avatars so Manage storage can measure exact cached image sizes.
# Update origin in storage.cors.json if hosting on a different domain.
gcloud storage buckets update "gs://$BUCKET" --cors-file=storage.cors.json
```

5. Wait for composite indexes to finish building in Firestore. In the same shell deploy the backend and frontend. Keep the runtime variable set through the Functions predeploy rebuild.

```sh
pnpm exec firebase deploy --only functions --project "$PROJECT_ID"
pnpm exec firebase deploy --only hosting:primary --project "$PROJECT_ID"
pnpm release:smoke
```

6. Check the site at `https://SITE_ID.web.app`. Commit the project-specific primary mapping in `.firebaserc` for CI. The read-only smoke test checks the HTML, manifest, worker, health JSON, OAuth issuer and resource metadata, public tool discovery and the OAuth challenge on an anonymous tool call. Check that the hourly job exists. Follow the [installation guide](install.md), run the [product walkthrough](product.md) and complete the [release record](release.md). Close the release shell and rebuild locally without cloud variables before using emulators again.

### Optional browser notifications

Include `messagingSenderId` in `VITE_FIREBASE_CONFIG`. In the matching Firebase project's **Project settings → Cloud Messaging → Web Push certificates**, use the existing key pair or generate one if none exists. Set `VITE_FIREBASE_VAPID_KEY` to the **public** key before building. For GitHub Actions use a repository or production environment variable. Keep the private key in Firebase.

`pnpm release:validate` warns if the key is absent and rejects malformed key formats. Without the key, Vite builds an inbox-only app. Rebuild and redeploy Hosting after setting it, then reopen the app to pick up the update. Reinstalling the same build cannot enable push.

Verify that Firebase Cloud Messaging API (v1) is enabled in the runtime project. Deploy Functions before Hosting so token refresh respects device opt-out. Check Functions logs for `Web Push rejected` or `Web Push send failed` and the Firebase error code. Test background delivery on separately registered Android and iPhone Home Screen installations using a second account to add a shared expense. A live ledger update only verifies Firestore.

On a secure origin with an active service worker, enable notifications in Settings, grant permission and verify delivery with the app in the background. Check that the alert shows the activity title and details without repeating the app name, and that disabling notifications stops delivery. Without configuration the inbox remains available. Emulator results do not establish live delivery.

## GitHub Actions

Verification runs six named jobs in parallel. **Core checks (lint, types, unit, build, public E2E)** runs lint, type checks, unit tests, the build and public Playwright tests. **Emulator integration tests** runs Firebase emulator tests without installing browsers. The four **Authenticated E2E (shard 1 of 4)** through **(shard 4 of 4)** jobs each start a separate Firebase Emulator Suite for authenticated journeys with one worker per shard. Using four shards spreads the iPhone WebKit tests across runners. Emulator jobs cache Firebase binaries. The `verify` gate requires all six jobs to pass before deployment. Parallel jobs can shorten the wait when runners are available at the cost of extra runner minutes.

Locally, `pnpm check` runs the same coverage sequentially with one build and separate emulator sessions. To reproduce an authenticated shard after `pnpm build`, run `node scripts/emulators.mjs e2e 1/4` (or `2/4`, `3/4`, `4/4`).

Set the semantic release version in `apps/web/package.json`. Vite embeds it with GitHub’s automatic `GITHUB_RUN_NUMBER` (UTC build timestamp outside Actions). Re-running the same workflow keeps its run number. The generated worker detects changes through its precache manifest even when the semantic version is unchanged. Existing installations need to load the first prompt-enabled build before they can offer the new controls on later releases.

[Verify and deploy](../.github/workflows/ci.yml) checks pull requests and main pushes without cloud credentials. For continuous deployment configure [Workload Identity Federation](https://github.com/google-github-actions/auth) with a separate deployment account. Bind trust to the repository and owner IDs, main ref, production environment and push workflow. Protect the environment. Restrict deployment rights to the project and required identities. For new endpoints, an administrator may need to configure invocation first.

Set production environment variables `FIREBASE_PROJECT_ID` (mapped to `PROJECT_ID`), `BILLMATES_RUNTIME_ACCOUNT`, `VITE_FIREBASE_CONFIG`, `GCP_WORKLOAD_IDENTITY_PROVIDER` (full provider resource name) and `GCP_SERVICE_ACCOUNT` (deployer email).

Set the repository variable `BILLMATES_DEPLOY=true` to deploy every push to `main` after verification passes. Set it to `false` to pause releases. Pull requests only run verification. Stage new indexes before rolling out dependent queries. See [recovery](release.md#recovery) for partial failures.

Configure the GitHub deployer once per project. Alongside Functions Developer and Cloud Run Viewer, grant the following custom roles to the deployer only.

- Keep the existing `billmatesFunctionDeployer` binding for the Firebase CLI's HTTPS creation check. It includes `cloudfunctions.functions.setIamPolicy` and `run.services.setIamPolicy` with the [IAM condition](https://docs.cloud.google.com/iam/docs/conditions-attribute-reference#api-attributes) `api.getAttribute('iam.googleapis.com/modifiedGrantsByRole', []).hasOnly(['roles/run.invoker', 'roles/cloudfunctions.invoker'])`. Production audit logs showed denied Cloud Run policy writes on first deployment with this binding alone.
- `billmatesRunPolicyDeployer` contains only `run.services.setIamPolicy`. Bind it once at project level to the GitHub deployment account without a condition. This permits changing **all service-level IAM bindings** on existing and future Cloud Run services in the project. Use a dedicated project and protect the production workflow. Never grant this role to the runtime account or grant public invocation at project level.
- `billmatesScheduleDeployer` includes `cloudscheduler.jobs.create`, `cloudscheduler.jobs.get` and `cloudscheduler.jobs.update`. Keep scheduled endpoints restricted to their scheduler identity.

Firebase configures invocation when it creates each service. Only intended public endpoints receive `allUsers` as an invoker. Scheduled jobs use the configured service account. After deploying rules, indexes and Functions, CI runs `node scripts/release.mjs callables` before publishing Hosting. It discovers callable exports from the Functions build and sends OPTIONS requests from the configured Hosting origin. Four failed attempts stop publication. If creation stopped during IAM setup, check the deployer bindings and Cloud Audit Logs, then verify the affected service policy and any Scheduler job. An unchanged function can be skipped on retry. Firebase authentication and authorization remain in the handlers. Hosting has a separate smoke test after publication.

## Existing BillMates project

[billmates.web.app](https://billmates.web.app) is the primary site. The Hosting target `primary` maps to site ID `billmates` in project `billmates-1440`. Keep the project ID, bucket and runtime identity unchanged. Deploy only to `hosting:primary` (`billmates.web.app`). Verify `billmates.web.app` in Auth authorized domains, set `authDomain` in production `VITE_FIREBASE_CONFIG` to `billmates.web.app` (with `https://billmates.web.app/__/auth/handler` in the Google Cloud OAuth 2.0 client's authorized redirect URIs so iOS standalone PWA redirect sign-in shares the origin), and use `https://billmates.web.app/mcp` for assistant connections. Browser storage and installed apps are origin-specific. Sync old drafts before switching and reconnect assistants on the new origin.

Setup uses Mumbai Firestore and Storage, Google and email/password sign-in, a monthly INR 100 alert budget at 50%, 90% and 100%, `cloudscheduler.googleapis.com` enabled, and `billmates-runtime@billmates-1440.iam.gserviceaccount.com` with `roles/datastore.user`, `roles/firebaseauth.admin`, `roles/firebasecloudmessaging.admin` (project) and `roles/storage.objectUser` (default bucket). Recheck permissions, billing, Scheduler and public endpoints before future releases. Independent operators should use their own project throughout.

## Service constraints

- [Firebase Functions](https://firebase.google.com/docs/functions/quotas) and [Cloud Storage](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024) require the Blaze billing plan. No-cost allowances may cover light usage. Set budget alerts, limit instance counts, paginate reads and cap uploads. Budget alerts alone do not cap spend.
- Check [Gemini](https://support.google.com/gemini/answer/17209137?hl=en) and [ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) client eligibility and workspace restrictions at release time. The app works independently of assistant availability.
