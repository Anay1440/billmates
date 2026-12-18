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
3. **MCP** — Apply the connection's permissions before invoking shared operations. The backend checks membership and scope on every request, including reads through privileged SDKs. See [MCP scenarios](mcp.md).
4. **Ledger updates** — A server transaction checks the retry key and current version, validates the split and commits the expense, revision and balance changes together. Scheduled jobs use the same invariants. See the [Firestore design](firestore.md) and [implementation proposals](implementation.md).

## Phase 3 integration test

Use the emulators to create a verified user, a second group member and an outsider. Submit the ₹900 lunch through a Function and read it directly as the second member. Deny the outsider's read and the creator's direct write. Retry the command with the same key and confirm only one lunch exists. Verify a read-only MCP grant cannot create another expense.
