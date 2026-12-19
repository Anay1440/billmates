# Working on BillMates

Read [the project guide](README.md), [approved architecture](docs/architecture.md) and the relevant [product scenarios](docs/product.md) before editing. Check [implementation phases and technical choices](docs/roadmap.md) before assuming a behavior is settled. Distinguish proposed designs from implemented features.

## Development rules

- Use TypeScript and pnpm workspaces. Keep ledger math pure in `packages/core` and validate shared inputs with Zod in `packages/schemas`. Reuse the same operations for the web app, MCP and scheduled jobs.
- Allow direct Firestore reads only under tested Security Rules. Route all authoritative writes through Functions. Validate identity, current access, input and retry keys on the server. Intersect MCP permissions with account permissions.
- Keep money in integer minor units. Check contribution and share totals independently. Balances sum to zero per ledger and currency. Preserve revisions and never convert balances for settlement.
- Design mobile-first. Check quick entry, offline replay, keyboard access and every theme in light and dark modes. Keep Firestore reads bounded and avoid full-history scans.
- Develop and test with the Firebase Emulator Suite using synthetic fixtures. Keep production credentials, exports and personal financial data out of source control and test logs.
- Add Vitest cases for changed logic, emulator tests for access and persistence, and Playwright coverage for changed user journeys. Run the relevant checks and report any that could not run. Use `pnpm check` for the full suite with emulator ports free.
- Keep code files around 300 lines max (excluding tests and config; rare exceptions allowed), give each file one main purpose (small cohesive files like constants are fine), and put any functionality or utility used more than twice in a `common/` folder (`packages/core/src/common/`, `functions/src/common/`, or `apps/web/src/common/`). See [Coding standards](README.md#coding-standards).
- Update the focused docs and acceptance scenarios alongside changes. Keep the README short. Pushes to `main` deploy automatically after [CI verification](docs/deployment.md#github-actions).
