# Implementation roadmap

**Status** — Phases 1–6 have local implementations. Phase 7 is in progress. Device-specific push registration, token refresh and service worker handling are implemented. Local tests simulate FCM sends and the worker display call. Live FCM delivery, external ChatGPT and Gemini sessions and an independent installation still need verification. See the [release record](release.md), [review follow-ups](review-followups.md) and [acceptance walkthrough](product.md).

## 1. Workspace and local testing

Scaffold the pnpm workspace, TypeScript packages, Vite app, Firebase Functions, local emulators and GitHub Actions checks. Start with deny-by-default rules and synthetic data. Include the MIT license and document setup.

**Done when** a fresh checkout can start locally without production credentials, run lint, type checks, Vitest and an emulator test, and open the app in Playwright.

**Handoff** — The starter calculator uses the shared equal split and Zod validation without storing data. The sole backend endpoint is a public health Function. Local emulators exercise the Hosting rewrite, Auth and deny-by-default rules. The [CI workflow](../.github/workflows/ci.yml) verifies main pushes before the [production deployment](deployment.md).

## 2. Identity and mobile shell

**Picture enhancement** — Profile and group settings support optional pictures. Discovery, Friends, group member settings, split controls and expense details show current profile pictures. The Groups directory and group header show group pictures.

Implement verified Google and email/password sign-in, short onboarding, profile discovery, theme settings, app navigation and desktop sidebar. Use the [official logo](../apps/web/public/icon.svg). Create a minimal group with test members for the ledger.

**Done when** unverified access fails, duplicate usernames are rejected, uncertain locales prompt for currency, and a manual choice survives reload. Verify keyboard access and light, dark and system appearance.

**Handoff** — Verified Google and email/password authentication, email verification gating, short onboarding (`completeOnboarding`), atomic username reservation, private-email-free profile discovery (`discoverProfile`), minimal group creation with registered and guest/test members (`createGroup`), `Graphite`/`Teal`/`Indigo` palettes with independent `Light`/`Dark`/`System` appearance, mobile bottom navigation (`Home`, `Groups`, `+`, `Friends`, `Activity`) and desktop sidebar are implemented and verified with Vitest, Firebase Emulators and Playwright. Transactional ledger writes and MCP endpoints remain for Phase 3.

## 3. First shared expense through web and MCP

Build the pure ledger core, Zod contracts and a transactional equal-split command. Add the mobile entry sheet, direct authorized reads, initial OAuth flow and MCP group lookup and expense creation. Implement scope checks, retry keys, attribution and rolling limits before exposing writes.

**Done when** the [₹900 lunch](product.md) appears once across both interfaces after a retry. Verify read-only, revoked and wrong-group connections cannot write. Test simultaneous requests from two clients with no daily quota. Record external client compatibility separately from emulator results.

**Handoff** — Pure equal-split and zero-sum net/bilateral ledger math (`packages/core`), shared Zod contracts (`packages/schemas`), transactional `createExpense` / `executeCreateEqualExpense` with SHA-256 operation retry keys and rolling 19-per-60s rate limits (`account_<uid>` + `grant_<grantId>`), scoped Firestore Security Rules and indexes (`expenses`, `revisions`, `balances`, `pairBalances`, `mcpConnections`), OAuth 2.1 + PKCE + dynamic client registration (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/oauth/revoke`), web consent (`/oauth/consent`) and Settings revocation, Streamable HTTP MCP server (`/mcp` with `list_groups`, `get_group`, `get_balances`, `list_expenses`, `create_expense`), and the live web `AddExpenseSheet`, `HomePage`, `GroupsPage`, and `ActivityPage` views are implemented and verified with Vitest, Firebase Emulators, and Playwright (phone and desktop). External ChatGPT and Gemini live-client verification remains to be recorded after deploying Phase 3 endpoints.

## 4. Complete ledger and membership

Implement personal and standalone expenses, guest claims, friend requests, QR invitations, groups, all split methods, multiple currencies, repayment, revisions, soft deletion, simplification and undo. Extend MCP tools alongside each command. Add destructive-action confirmations.

**Done when** the full walkthrough passes, net and bilateral balances reconcile after concurrent changes and former members cannot see later unrelated activity. Verify archived groups block every user change except unarchiving. Measure reads when opening a group with 5,000 entries.

**Group deletion** — Group settings supports confirmed, permanent deletion by the sole active member of an unarchived shared group. Former members retain history until everyone removes the group. The daily sweep purges abandoned groups and removes individually deleted records after 90 days.

**Handoff** — Pure exact, percentage, weighted-share, itemized (proportional discount/tax/tip with largest-remainder rounding and zero-basis guard), transition-delta, and settlement math (`packages/core`), expanded Phase 4 Zod contracts (`packages/schemas`), transactional backend commands for personal/standalone/group expenses (`createExpense`, `editExpense`, `deleteExpense`, `recordSettlement`, `undoOperation`), group lifecycle (`updateGroup`, `addGroupMember`, `removeGroupMember`, `leaveGroup`, `archiveGroup`, `unarchiveGroup`), friendships/guests/QR & verified-email invitations (`sendFriendRequest`, `respondFriendRequest`, `createGuest`, `createInvitation`, `getInvitationPreview`, `claimInvitation`), single-use destructive MCP approvals (`approveMcpAction` + `/oauth/approve`), expanded MCP toolset (`get_profile`, `set_profile`, `list_friends`, `add_friend`, `respond_to_friend_request`, `create_guest`, `create_group`, `update_group`, `invite_member`, `remove_member`, `leave_group`, `archive_group`, `unarchive_group`, `list_recent`, `update_expense`, `delete_expense`, `get_expense_history`, `record_settlement`, `undo`), and updated web UI flows (`AddExpenseSheet` single draft with focused panels, `ExpenseDetailModal`, `SettleModal`, `ConfirmDialog`, `QrCodeSvg`, `FriendsPage`, `GroupsPage`, `InvitePage`, `OAuthApprovePage`) are implemented and verified with Vitest unit tests, Firebase Emulators (full walkthrough, concurrent reconciliation, former-member departure cutoff, archive freeze, and bounded <= 60 doc reads on a 5,000-entry group), and Playwright (phone & desktop). Offline Dexie replay, service worker caching, recurring schedules, receipt attachments, expense comments, web push, and account deletion remain for Phase 5.

## 5. Offline use, recurring expenses and collaboration

Add Dexie replay, service worker caching, PWA installation, recurring jobs, receipt uploads through web and MCP, threads, in-app notifications and web push. Implement account deletion and connection management.

**Done when** a dropped response never duplicates an expense, a delayed guest notification stays suppressed, and overlapping scheduled runs post once. Verify archive behavior, offline account isolation, receipt permissions and anonymous attribution after deletion.

**Handoff** — Pure recurrence calendar math (daily/weekly/monthly/yearly anchors, IANA time zones, skipped archived/past dates on resume) and Phase 5 Zod contracts (`packages/core`, `packages/schemas`), offline Dexie database (`billmates-offline-v1`) with per-user Firestore snapshots, queued expense drafts (stable operation IDs, exponential backoff, **Needs review** parking for permanent errors, sign-out warning/clear, per-account isolation) and `billmates-sync` Background Sync registration, Vite PWA service worker and manifest with NetworkOnly handling for authenticated APIs/OAuth/MCP and install prompts, callable Functions (`createSchedule`, `updateSchedule`, `pauseSchedule`, `resumeSchedule`, `endSchedule`, `addComment`, `createAttachmentUpload`, `attachments`, `deleteAttachment`, `registerPushDevice`, `unregisterPushDevice`, `deleteAccount`), hourly bounded `processRecurringExpenses` job with deterministic occurrence retry keys, archive and member-departure pausing, notification outbox with guest-claim suppression and minimal Web Push payloads, magic-byte checked receipt uploads with MCP upload links/SSRF protection, and recent-sign-in account deletion with cleanup and anonymization. MCP adds `upload_receipt` (native ChatGPT file parameters and Base64), `list_attachments`, `get_attachment_status`, `cancel_pending_attachment`, `delete_attachment`, `add_attachment`, `list_comments`, `add_comment`, `list_schedules`, `create_schedule`, `update_schedule`, `pause_schedule`, `resume_schedule`, `end_schedule`. Verified with Vitest unit tests, Firebase Emulators (overlapping recurring runs, archive/unarchive, member departure pause, receipt magic bytes/upload links/SSRF, comments/departure cutoff, guest notification suppression, account deletion anonymization) and Playwright phone/desktop journeys (`pnpm test:e2e` and `pnpm test:e2e:emulators`). Live external ChatGPT/Gemini clients, browser push subscription/service-worker handling and production FCM delivery remain to be recorded after deployment.

## 6. Migration and currency estimates

Implement CSV and JSON round trips, Splitwise preview and reconciliation, bounded import jobs and cached informational exchange rates. Keep the optional spending summary out of launch unless measured costs justify it.

**Group export update** — Group settings now offer Splitwise CSV with net amounts and per-currency totals alongside BillMates JSON and CSV. See [imports and exports](implementation.md#imports-and-exports).

**Done when** an interrupted import resumes without duplicates, ambiguous rows preserve net balances, and missing conversion rates never change actual debts.

**Handoff** — Pure RFC-4180 CSV parser/serializer, BillMates v1 JSON and CSV round-trip schemas/parsers, Splitwise CSV column/participant preview & reconciliation, zero-sum `imported_net` delta math, projected import balance preview, and informational exchange-rate conversion helpers (`packages/core/src/migration.ts`, `packages/schemas`), bulk expense and repayment processing and undo (`functions/src/ledger/importOperations.ts`), callable Functions (`previewImport`, `createImportJob`, `processImportJob`, `getImportJob`, `exportAccountData`, `getExchangeRates` in `functions/src/api/migration.ts`), Firestore Security Rules and composite index for `importJobs` and `exchangeRates`, web UI for Home informational currency estimates (`HomePage`), Group import/export & resumable import jobs (`GroupMigrationModal`, `GroupsPage`), `imported_net` display and descriptive-only editing (`ExpenseDetailModal`, `AddExpenseSheet`), and account data export (`SettingsPage`). The optional MCP `get_spending_summary` tool remains excluded from launch per the cost constraint. Verified with Vitest unit tests (`tests/unit/phase6.test.ts`), Firebase Emulators (`tests/emulator/phase6.test.ts` covering Splitwise preview/guest mapping, interrupted job resume without duplicates, reimport skipping, BillMates JSON/CSV round trips, archive freeze, cached/missing exchange rates, and rules), and Playwright phone/desktop E2E (`tests/e2e-emulators/phase6.spec.ts`).

## 7. Release and self-hosting

Friends now filters authorized pair balances by the viewer’s account and claimed identities in Firestore. Verify both pair balance indexes are ready after deployment.

Group and friend ledgers page through shared two-month ranges with a 25-record limit per query. Verify the transaction-date indexes are ready before the web rollout.

Manual device storage management includes estimates, per-ledger and bulk clearing, and independent Activity cleanup. Automatic retention and per-ledger retention preferences remain deferred.

Group, personal and friend ledgers now persist loaded history in Dexie and reconcile through a transactional change log. Verify cold installation, long offline gaps and reconnect on physical devices before release.

Home expands existing viewer balances into ledger links. Groups and Activity own their respective lists. Activity uses three bounded live queries with cursor pagination and cached older pages. Expense and repayment push links open the corresponding details. Include background notification taps in physical device testing.

Installed Home now previews saved data during session restoration. Verify cold launches with slow connectivity and account switching on physical Android and iOS devices.

The web app now displays the running version and build in This device and offers downloaded updates on Home. Verify the prompt and single reload across installed Android and iOS releases during device testing.

The Groups directory now pins Personal, then lists Unsettled groups before Settled groups from the existing directory balances and adds name search. Verify the grouped order and search on phone and desktop with no extra Firestore reads.

Complete the public landing page, installation guide, accessibility checks and [deployment workflow](deployment.md). Exercise the full journey on Android, iOS and desktop. Verify a clean independent Firebase deployment separately from automated production releases on pushes to main.

**Done when** checks pass for the release commit, an independent operator can follow the guide, and the release record documents tested MCP clients, cost measurements, limitations and recovery steps.

**Handoff** — The public page includes platform installation help, a host-specific MCP URL and self-hosting instructions. Playwright covers Android Chromium and iPhone WebKit profiles and desktop Chromium. Deployment now validates the target and probes Hosting, the PWA, OAuth discovery and MCP. Every push to main runs verification before deploying to production. Track independent deployment, device, client and cost evidence separately in the [release record](release.md).

## Technical choices to validate during implementation

- Phase 3 — Selected first-party OAuth 2.1 + PKCE (S256) with RFC 7591 dynamic client registration and Firebase Auth consent (`/oauth/consent`), storing hashed short-lived access tokens and revocable refresh tokens in Firestore alongside `mcpConnections`. Rate limiting adds 1–2 transactional document reads/writes (`rateLimits/account_<uid>` and `rateLimits/grant_<grantId>`) and passed 20-request simultaneous Web+MCP burst testing with 19 admitted and 1 throttled (429 / `Retry-After`) while permitting retry replays. External ChatGPT/Gemini client testing remains pending production deployment.
- Phase 4 — Opening a seeded 5,000-entry group via bounded queries (`members`, `balances`, `pairBalances`, `expenses` limit 25, `settlements` limit 25) read at most 60 documents in emulator verification. Former-member departure cutoffs enforce pre-departure visibility via `activeMemberUids` on active group reads and `authorizedUids` on individual expenses, revisions, balances, pair balances and subsequent settlements. Destructive MCP actions require a signed-in single-use approval (`/oauth/approve`) bound to user, grant, action, target, version and parameters.
- Phase 5 — Recurrence uses a single hourly bounded job (25 schedules × up to 6 occurrences per run) with a deterministic retry key per schedule and occurrence; archive pauses active schedules, unarchive/resume jumps to the next future occurrence and skips archived dates, and a required participant leaving pauses the schedule with a creator notification. Offline drafts are stored per Firebase user ID in IndexedDB and replayed with the original receipt blobs and operation keys; Firestore `fromCache && empty` listener events are ignored so Dexie snapshots remain visible offline. Receipt uploads validate magic bytes and cap size/type, MCP file references require trusted HTTPS sources and avoid arbitrary fetching, and account deletion marks the account closing, revokes grants/tokens, deletes private data and anonymizes shared records under a per-account “Deleted user” participant.
- Phase 6 — Selected ExchangeRate-API Open Access (`open.er-api.com/v6/latest/{base}`) cached per base currency in `exchangeRates/{baseCurrency}` (24h TTL, 4s timeout, graceful fallback to stale/unavailable snapshots without blocking or altering debts) because it covers all 12 supported currencies including AED without requiring per-request keys. Bounded import jobs (`importJobs/{importId}`) process and undo up to 25 rows per transaction with deterministic record IDs and a compact Activity summary. Splitwise rows with unknown payers/shares save as `imported_net` (`paidMinor: 0, shareMinor: 0`, descriptive-only edits) and missing conversion rates remain flagged as incomplete estimates while preserving original per-currency debts.

## Phase 7 ledger hardening

Implemented in the working tree are scoped change signals, cache revision recovery, bounded expiration recovery, transaction invariant checks and operator audits. Review [cost and scale evidence](ledger-costs.md) and [operations](ledger-operations.md) before rollout. Restore rehearsal, production alert verification, real-device reliability, and production contention and latency measurements remain open.

### MCP public discovery

The [MCP service](mcp.md#first-request-after-idle) serves generic discovery without OAuth, including [server instructions and tool definitions](mcp-tools.md). Verify that live Gemini and ChatGPT clients refresh their catalogs, use the guidance and complete OAuth on the first protected tool call after public discovery.
