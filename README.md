<img src="apps/web/public/icon.svg" alt="BillMates logo" width="96">

# [BillMates](https://billmates.web.app)

BillMates is an open-source expense ledger for friends and groups. Record who paid, decide how to split the cost, see who owes whom, and record repayments. Users should be able to do this on their phone or through a connected AI assistant.

**Phase 7 is in progress.** The local app includes offline drafts, recurring expenses, assistant connections, migration and currency estimates. See the [release record](docs/release.md) for verification gaps, the [installation guide](docs/install.md) for device setup and [deployment](docs/deployment.md) for self-hosting. [MIT license](LICENSE).

## Launch video

<video src="https://github.com/user-attachments/assets/0b557e95-9d51-4b98-91d2-d4c3d308a42c" controls playsinline>Your browser does not support the video tag.</video>

## Run locally

Use Node 22 (see [.node-version](.node-version)), pnpm 10.32.1 and JDK 21 or newer. No cloud account or environment file is needed.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit --only-shell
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

## Coding standards

1. Keep code files around 300 lines max (excluding tests and config). Some exceptions are allowed when splitting would hurt clarity.
2. Give each code file one main purpose. Small utility collections such as constants files may group closely related items.
3. Move any functionality or utility used more than twice into a `common/` folder (`packages/core/src/common/`, `functions/src/common/`, or `apps/web/src/common/`) and import it from there.

Contributors and coding agents should start with [AGENTS.md](AGENTS.md). Update the relevant guide when decisions or verified behavior change.
