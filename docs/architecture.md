# Technical architecture

These choices are approved for the first release. Phase 1 installs the web build, React, Tailwind, icons, Firebase SDKs, shared packages and test tooling. Add feature-specific libraries as their phases begin. The data flow below describes the target ledger.

## Stack

| Area | Choice |
| --- | --- |
| Language and workspace | TypeScript, pnpm workspaces |
| Web | React, Vite, React Router, Vite PWA plugin |
| Interface | Tailwind CSS, shadcn/ui, Radix, Lucide React |
| State and forms | Zustand, React Hook Form, Zod |
| Offline | IndexedDB through Dexie |
| Firebase | Hosting, Authentication, Firestore, Storage, second-generation Functions, Cloud Messaging |
| Assistant integration | Official MCP TypeScript SDK |
| Tests | Vitest, Playwright, Firebase Emulator Suite |
| Delivery | GitHub Actions, local emulators and production only |

## Target workspace

| Path | Responsibility |
| --- | --- |
| `apps/web/` | Public landing page, React PWA, Firebase client and offline queue |
| `functions/src/api/` | Authenticated web commands |
| `functions/src/mcp/` | MCP transport, authorization and tool handlers |
| `functions/src/scheduled/` | Shared recurring expense worker |
| `functions/src/triggers/` | Notifications and event handlers |
| `packages/core/` | Deterministic ledger and split calculations for previews and server validation |
| `packages/schemas/` | Shared Zod schemas and inferred types |
| `packages/themes/` | Theme registry and appearance tokens |
| Repository root | Firebase configuration, Firestore indexes and rules, Storage rules, workspace configuration and license |

## Data flow

1. **Web reads** — Use the Firestore client SDK for permitted documents. Design each query alongside its rules and indexes. Test both list and direct document access. Paginate history and limit active listeners to visible data.
2. **Web writes** — Send commands to authenticated Functions. Deny direct client writes to authoritative Firestore data, even for the creator. Offline commands stay in Dexie until the server accepts them.
3. **MCP** — Apply the connection's permissions before invoking shared operations. Discovery returns the same public catalog to everyone. The backend checks live authorization on every tool call, including reads through privileged SDKs. See [MCP scenarios](mcp.md).
4. **Ledger updates** — A server transaction checks the retry key and current version, validates the split and commits the expense, revision and balance changes together. Scheduled jobs use the same invariants. See the [Firestore design](firestore.md) and [implementation proposals](implementation.md).

## Phase 3 integration test

Use the emulators to create a verified user, a second group member and an outsider. Submit the ₹900 lunch through a Function and read it directly as the second member. Deny the outsider's read and the creator's direct write. Retry the command with the same key and confirm only one lunch exists. Verify a read-only MCP grant cannot create another expense.

## Ledger reliability in the current implementation

The server transaction for a create, edit, deletion or undo writes the new state and applicable revisions together with balance changes, retry receipt and a scoped change event. Scheduled posts use the same creation path. Original and replacement effects are combined per currency before writes. The core verifies that every signed pair effect explains the corresponding net effects. A missing amount on an existing document fails the operation. Standalone pair updates also check the two existing opposite nets. See [persistence](firestore.md#history-synchronization) and [verification and recovery](ledger-operations.md).

The PWA hydrates confirmed rows and shows their refresh state while online. It waits for the current offline replay attempt on startup and foreground, listens for a server-confirmed signal and uses the authenticated feed when the checkpoint needs updating. It establishes the initial feed boundary before draining live overflow. An incoming signal during paging or filtering remains pending. Brief transient errors get three retries with increasing delays. An expired large cache reopens with recent entries and an older-history action. The [cost model](ledger-costs.md) describes limits.

A Dexie transaction validates the account epoch and cache revision, then stores changed rows, removals, coverage, signal and cursor together. A losing tab accepts equivalent coverage or reloads the winner and fetches uncovered intervals. A missing or malformed snapshot falls back to server data. A failed local write leaves the durable checkpoint untouched. A storage warning distinguishes that state from a confirmed offline save. Normal sign-out clears confirmed cache and advances the account epoch. Only explicit discard clears unsent drafts during sign-out. A disconnected device cannot learn about remote revocation until it reconnects. Cache keys separate accounts, targets and membership modes. Confirmed denial clears the open scope.
