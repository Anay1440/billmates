<img src="CroppedBillMates.png" alt="BillMates logo" width="96">

# BillMates

BillMates is an open-source expense ledger for friends and groups. Record who paid, decide how to split the cost, see who owes whom, and record repayments. Users should be able to do this on their phone or through a connected AI assistant.

**Phase 1** — [Try the split calculator](https://billmates-1440.web.app). Calculations stay on your device. The Firebase backend is provisioned. Ledger persistence, sign-in screens and MCP tools are planned. See the [MIT license](LICENSE).

## Run locally

Use Node 22 (see [.node-version](.node-version)), pnpm 10.32.1 and JDK 21 or newer. No cloud account or environment file is needed.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium --only-shell
pnpm check
pnpm dev
```

Open the URL Vite prints. Run `pnpm emulators` in another terminal for local Firebase services. Stop that process before running `pnpm check` again. See [local setup and CI](docs/deployment.md) for ports and individual commands. Agent sessions can use the [BillMates skill](.agents/skills/billmates/SKILL.md).

## Example

> In Goa trip, I paid ₹900 for lunch. Split it equally between me, Priya and Dev.

The intended result is one expense visible on the phone and in the assistant. Each person’s share is ₹300. Priya and Dev each owe you ₹300. The assistant returns a receipt and offers undo.

## Project guide

- [Product and walkthrough](docs/product.md) covers confirmed decisions, the complete example and acceptance tests.
- [Architecture](docs/architecture.md) records the approved stack, workspace layout and data access rules.
- [Firestore and ledger design](docs/firestore.md) maps the proposed collections, transaction rules and balance checks.
- [Implementation proposals](docs/implementation.md) cover ledger math, offline sync, recurring expenses, mobile design and imports.
- [MCP integration](docs/mcp.md) describes connection permissions, example requests and candidate tools.
- [Deployment](docs/deployment.md) covers local emulation, automatic production releases, self-hosting and service limits.
- [Roadmap](docs/roadmap.md) lists implementation phases, acceptance checks and remaining technical choices.

Contributors and coding agents should start with [AGENTS.md](AGENTS.md). Update the relevant guide when decisions or verified behavior change.
