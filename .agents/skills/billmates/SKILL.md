---
name: billmates
description: Implement, test or review BillMates roadmap tasks across the React PWA, Firebase, shared ledger and MCP server. Use for BillMates repository sessions and handoffs.
---

# BillMates development

Work from the BillMates repository root. Read AGENTS.md and the README guide, then match the request to docs/roadmap.md, docs/architecture.md and the relevant docs/product.md scenario. Check actual files and Git status before selecting a phase. When asked to continue, choose the earliest incomplete acceptance check and state the scope. Keep product choices distinct from implementation proposals.

- Ledger and persistence work uses docs/firestore.md. Keep math in packages/core, schemas in packages/schemas and transactional authorization in Functions. An edit or retry must reconcile both net and bilateral balances. Recheck archive state at commit time.
- For assistant work read docs/mcp.md. Use the same command as web and intersect the grant with current access. Test the per-account rolling limit across clients, including a retry. No daily expense cap.
- For UI work use docs/implementation.md and the supplied logo. The initial calculator is a local preview. Keep offline drafts separate from confirmed ledger entries.
- For setup and releases consult docs/deployment.md. Work against demo-billmates locally. Keep Functions workspace dependencies bundled, and never put credentials in the generated upload directory.

Use pnpm install --frozen-lockfile on a fresh checkout. Run pnpm check for integrated changes with emulator ports free. For a focused iteration run pnpm test, pnpm test:emulators or pnpm build followed by pnpm test:e2e as appropriate. Update affected scenarios and phase status, and hand off verified checks, blockers and remaining scope.
