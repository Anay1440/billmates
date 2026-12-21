# Phase 7 release record

**2026-12-19 · Earlier deployment · Deployed to `billmates.web.app` (independent verification pending)**

The primary address is [billmates.web.app](https://billmates.web.app). Firestore rules, all 31 composite indexes (`READY`), Storage rules, all 53 Cloud Functions in `asia-south1`, the hourly `processRecurringExpenses` Cloud Scheduler job (`ENABLED`), and Hosting target `primary` (site `billmates`) were deployed to project `billmates-1440` from the working tree without touching site `billmates-1440`. `cloudscheduler.googleapis.com` was enabled and `billmates-runtime@billmates-1440.iam.gserviceaccount.com` received least-privilege roles (`roles/datastore.user`, `roles/firebaseauth.admin`, `roles/firebasecloudmessaging.admin` on the project; `roles/storage.objectUser` on `billmates-1440.firebasestorage.app`). `pnpm release:smoke` passed against `https://billmates.web.app`, `/api/attachments/nonexistent` returned `401`, and `processRecurringExpenses` invocation is restricted to the runtime service account. Firebase Authentication allows `billmates.web.app` alongside prior authorized domains. The production repository now enables automatic releases after successful checks on main. Independent-project verification remains open.

## Local review verification

The production environment uses `billmates.web.app` for sign-in and Hosting. The deployer has a custom role for reading and updating existing Scheduler jobs. An administrator deployed `listMcpConnections` before the push. An unauthenticated request returned HTTP 401. The workflow can now update all 54 Functions. See [review follow-ups](review-followups.md) for minor issues.

| Area | Evidence and remaining work |
| --- | --- |
| Local build | Node 22, pnpm 10 and synthetic fixtures. Lint passed with zero warnings, typecheck and production build passed, and all 160 unit tests and 24 emulator tests passed. |
| Public app | 35 Playwright cases passed. The WebKit background push case is skipped because Playwright exposes service workers only in Chromium. The Android navigation checks now require transparent page chrome and no manifest theme color. Browser prompts and clipboard access are simulated. |
| Authenticated app | All 12 Playwright cases passed across runs on Pixel 5 Chromium, iPhone 13 WebKit and desktop Chromium profiles. The iOS Connected apps timeout cleared after moving the lookup to a paginated callable. Physical devices and screen readers still need separate [acceptance checks](product.md#release-acceptance-tests). |
| Assistant | Local automated MCP HTTP client and OAuth consent, PKCE, scopes, retries and revocation against emulators. No live ChatGPT or Gemini result. Record client, version, account eligibility, granted groups, read/write, repayment, undo and denial after revocation for each client. |
| Limits | Web Push registration and generic worker notifications require live validation with a configured public VAPID key. Offline drafts are local to one account, browser and origin. Rates can be unavailable. |
| Independent deployment | Pending a separate operator-owned Firebase project with billing enabled. Follow [deployment](deployment.md#independent-installation) from a clean checkout. Record commit SHA, CI run, operator, project, primary URL, smoke result and any setup corrections. |

## Cost evidence

The local PWA build reported 19 precached assets totaling 4,978.61 KiB before transfer compression. The emulator scale test seeds 5,000 expenses, retrieves 25 expense rows and asserts at most 60 returned documents across the five group queries. This measures query results only. Security Rules reads, listeners, writes, function execution, outbound traffic and paid usage require live measurement.

For an independent trial, record a start and end time, baseline usage, then repeat the synthetic walkthrough with fresh accounts. Record the number of walkthroughs, Firestore reads and writes, Functions invocations and compute, Hosting transfer, receipt bytes and storage, scheduler activity and billing delta after reporting settles. Report currency, free allowances and any delayed data. No cloud spend figure has been verified.

## Recovery

1. Disable `BILLMATES_DEPLOY`, cancel any pending deploy and identify the last successful SHA and Hosting version. Inspect the job log to determine which services changed. Pause the hourly scheduler if it is producing incorrect writes.
2. For a frontend regression roll back **site billmates** in Firebase Hosting to the known good version. Check a fresh browser and an existing installed app after an online reload. Preserve unsynced drafts.
3. For backend failures restore compatible rules and Functions from the reviewed revision. Retain required indexes and wait for them to be ready. A Hosting rollback leaves data and backend code unchanged. Reconcile failed operations using existing retry keys and revisions. Never replay a whole import with fresh identifiers.
4. Run `pnpm release:smoke` from the configured release shell. Verify sign-in, a synthetic expense and retry, denied outsider access, MCP consent and revocation, then resume paused jobs. Record the recovery SHA, time and results before restoring deployment.

See the [ledger runbook](ledger-operations.md) for audit commands, data recovery and release gates, and the [ledger cost model](ledger-costs.md) for current query limits.
