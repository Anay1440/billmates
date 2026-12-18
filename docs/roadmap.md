# Implementation roadmap

**Status** — Phase 1 scaffold implemented. Phase 2 is next. Follow the [architecture](architecture.md) and use the [product walkthrough](product.md) as the end-to-end acceptance test. Each phase builds on the preceding work. Record actual checks and remaining gaps when a phase ships.

## 1. Workspace and local testing

Scaffold the pnpm workspace, TypeScript packages, Vite app, Firebase Functions, local emulators and GitHub Actions checks. Start with deny-by-default rules and synthetic data. Include the MIT license and document setup.

**Done when** a fresh checkout can start locally without production credentials, run lint, type checks, Vitest and an emulator test, and open the app in Playwright.

**Handoff** — The starter calculator uses the shared equal split and Zod validation without storing data. The sole deployed-code candidate is a public health Function. Local emulators exercise the Hosting rewrite, Auth and deny-by-default rules. The [CI workflow](../.github/workflows/ci.yml) requires a connected repository for a hosted run. Production remains disabled.

## 2. Identity and mobile shell

Implement verified Google and email/password sign-in, short onboarding, profile discovery, theme settings, app navigation and desktop sidebar. Use the [official logo](../CroppedBillMates.png). Create a minimal group with test members for the ledger.

**Done when** unverified access fails, duplicate usernames are rejected, uncertain locales prompt for currency, and a manual choice survives reload. Verify keyboard access and light, dark and system appearance.

## 3. First shared expense through web and MCP

Build the pure ledger core, Zod contracts and a transactional equal-split command. Add the mobile entry sheet, direct authorized reads, initial OAuth flow and MCP group lookup and expense creation. Implement scope checks, retry keys, attribution and rolling limits before exposing writes.

**Done when** the [₹900 lunch](product.md) appears once across both interfaces after a retry. Verify read-only, revoked and wrong-group connections cannot write. Test simultaneous requests from two clients with no daily quota. Record external client compatibility separately from emulator results.

## 4. Complete ledger and membership

Implement personal and standalone expenses, guest claims, friend requests, QR invitations, groups, all split methods, multiple currencies, repayment, revisions, soft deletion, simplification and undo. Extend MCP tools alongside each command. Add destructive-action confirmations.

**Done when** the full walkthrough passes, net and bilateral balances reconcile after concurrent changes and former members cannot see later unrelated activity. Verify archived groups block every user change except unarchiving. Measure reads when opening a group with 5,000 entries.

## 5. Offline use, recurring expenses and collaboration

Add Dexie replay, service worker caching, PWA installation, recurring jobs, receipt uploads through web and MCP, threads, in-app notifications and web push. Implement account deletion and connection management.

**Done when** a dropped response never duplicates an expense, a delayed guest notification stays suppressed, and overlapping scheduled runs post once. Verify archive behavior, offline account isolation, receipt permissions and anonymous attribution after deletion.

## 6. Migration and currency estimates

Implement CSV and JSON round trips, Splitwise preview and reconciliation, bounded import jobs and cached informational exchange rates. Keep the optional spending summary out of launch unless measured costs justify it.

**Done when** an interrupted import resumes without duplicates, ambiguous rows preserve net balances, and missing conversion rates never change actual debts.

## 7. Release and self-hosting

Complete the public landing page, installation guide, accessibility checks and [deployment workflow](deployment.md). Exercise the full journey on Android, iOS and desktop. Verify a clean independent Firebase deployment before enabling automated production releases on merge to main.

**Done when** checks pass for the release commit, an independent operator can follow the guide, and the release record documents tested MCP clients, cost measurements, limitations and recovery steps.

## Technical choices to validate during implementation

- Phase 3 — Select an OAuth provider and client registration flow after testing target clients. Measure rate-limit overhead.
- Phase 5 — Proposed schedule behavior after unarchiving is to resume previously active schedules at the next future date without creating charges for archived dates.
- Phase 6 — Select an exchange-rate provider after checking currency coverage, caching terms and cost. The user’s confirmed display currency remains authoritative.
