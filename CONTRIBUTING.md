# Contributing to OpenClaw GJC Discord Coordinator

Korean version: [`CONTRIBUTING.ko.md`](CONTRIBUTING.ko.md)

Thanks for contributing. This repository is intentionally small and integration-focused: changes should keep the Discord/OpenClaw adapter compatible with GJC Coordinator MCP while preserving the approval and mutation safety boundaries.

## Branch policy

Open pull requests against `main` unless a maintainer creates a separate development branch for a release cycle.

## Local setup

This repository uses Bun.

```bash
bun install
bun test
```

The package has no runtime npm dependencies today; most changes should be covered by the stage tests in `test/`.

## Focused tests

Run the smallest command that covers your change before opening a pull request.

Examples:

```bash
bun test test/stage1-contract.test.ts
bun test test/stage2-command.test.ts
bun test test/stage6-approval-execution.test.ts
bun test
```

Use full `bun test` before submitting a PR that touches shared config, Coordinator MCP client behavior, durable state, approval execution, or observability.

## GJC compatibility checks

When the change relates to a GJC update, follow:

```text
docs/gjc-update-compatibility-guide.md
```

At minimum, record:

- GJC source commit or version checked.
- `gjc coordinator check --json` result.
- `gjc coordinator tools --json` result.
- Whether `REQUIRED_COORDINATOR_TOOLS`, `openclaw.plugin.json` `contracts.tools`, and upstream `COORDINATOR_MCP_TOOL_NAMES` still match.
- Any `doctor --json` environment failures and whether they are expected bare-shell failures or plugin-runtime configuration issues.

## Safety boundaries

Do not weaken these boundaries without a clear compatibility note and tests:

- Raw absolute paths from Discord input must remain rejected; use configured repo aliases.
- Mutating Coordinator MCP calls must require explicit `allow_mutation:true`.
- Mutation classes must stay explicit (`sessions`, `questions`, `reports`).
- Incomplete requests must not be treated as execution approval.
- ralplan approval and post-approval execution must remain separate phases.

## PR checklist

- The PR description explains what changed and why.
- Relevant focused tests are listed.
- Full `bun test` result is listed when shared behavior changed.
- GJC compatibility evidence is listed when Coordinator MCP or workflow contracts changed.
- User-facing command/help/config changes update `README.md` and relevant tests.
