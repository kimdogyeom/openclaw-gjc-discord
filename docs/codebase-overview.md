# Codebase Overview

This document maps the main parts of the `openclaw-gjc-discord` repository. The root README stays product-oriented; this file is the architecture-oriented companion.

Korean version: [`codebase-overview.ko.md`](codebase-overview.ko.md)

## Product shape

`openclaw-gjc-discord` is an OpenClaw plugin that exposes a Discord-facing `/gjc` command and bridges it to GJC Coordinator MCP.

```text
Discord -> OpenClaw command -> plugin triage/state -> GJC Coordinator MCP -> GJC session
```

The repository is intentionally outside GJC core. GJC owns Coordinator MCP and the workflow runtime. This plugin owns Discord/OpenClaw command handling, repo alias safety, approval state, execution handoff, final report recovery, and compatibility checks.

## Runtime boundaries

| Boundary | Owned here | Owned upstream |
| --- | --- | --- |
| Discord/OpenClaw command surface | `/gjc` command parsing, help/status output, repo alias policy | OpenClaw host runtime |
| Coordinator MCP client | required tool list, JSON-RPC transport, local root/mutation prechecks | GJC Coordinator MCP server/tool schemas |
| Workflow routing | complete vs clarification-needed triage, approval/execution bridge state | deep-interview, ralplan, ultragoal, team semantics |
| Durable plugin state | task, question, approval, execution, final report records | `.gjc` workflow artifacts and Coordinator MCP state |
| Compatibility docs | update checklist and plugin-specific smoke expectations | GJC source contracts and release behavior |

## Source modules

### `src/index.ts`

Plugin registration entrypoint. It resolves configuration, registers the `/gjc` command, and installs the readiness service when the plugin is enabled.

### `src/config.ts`

Configuration normalization and safety helpers:

- default disabled state,
- repo alias canonicalization,
- allowed root canonicalization,
- Coordinator MCP environment construction,
- mutation class validation,
- source gate normalization.

### `src/coordinator-mcp-client.ts`

Coordinator MCP client and contract guard:

- required Coordinator tool list,
- newline JSON-RPC transport,
- in-memory transport for tests,
- `tools/list` parsing,
- `tools/call` wrapper,
- root and mutation prechecks,
- mutation class mapping.

### `src/command.ts`

User-facing `/gjc` command logic:

- text and structured input parsing,
- help/status/health handling,
- repo alias resolution,
- required field detection,
- phase triage into clarification-needed vs ralplan-ready.

### `src/state.ts`

Durable SQLite-backed plugin state. It stores logical records for tasks, question links, approval tokens, execution handoffs, and final reports. It also owns schema metadata and constraint behavior covered by stage 3 tests.

### Workflow bridge modules

| File | Role |
| --- | --- |
| `src/deep-interview-bridge.ts` | Tracks clarification/deep-interview style bridge records. |
| `src/ralplan-approval.ts` | Captures ralplan approval records and approval token linkage. |
| `src/approval-token.ts` | Builds stable, bounded approval tokens and hashes. |
| `src/approval-execution.ts` | Converts approved plans into execution/delegation calls. |
| `src/final-report.ts` | Reads terminal state and recovers final reports/evidence. |
| `src/observability.ts` | Builds health/status summaries and source-gate/smoke observations. |
| `src/smoke.ts` | Runs provider-independent contract and fake lifecycle smoke checks. |

## Tests

Tests are grouped by integration stage rather than by file type:

| Stage | File | Coverage |
| --- | --- | --- |
| Stage 1 | `stage1-contract.test.ts` | Manifest/package contract. |
| Stage 1 | `stage1-fake-lifecycle.test.ts` | Fake lifecycle readiness. |
| Stage 2 | `stage2-command.test.ts` | `/gjc` parsing, help/status, repo alias restrictions. |
| Stage 3 | `stage3-state.test.ts` | Durable state schema and constraints. |
| Stage 3 | `stage3-approval-token.test.ts` | Approval token stability. |
| Stage 4 | `stage4-deep-interview-bridge.test.ts` | deep-interview bridge. |
| Stage 5 | `stage5-ralplan-approval.test.ts` | ralplan approval flow. |
| Stage 6 | `stage6-approval-execution.test.ts` | post-approval execution. |
| Stage 7 | `stage7-final-report-recovery.test.ts` | final report recovery. |
| Stage 8 | `stage8-observability.test.ts` | health/status/observability. |

## Verification gates

Run the full plugin suite:

```bash
bun test
```

When a change touches Coordinator MCP or GJC workflow compatibility, also follow:

```text
docs/gjc-update-compatibility-guide.md
```

Provider-independent GJC checks:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

`doctor` is environment-sensitive. A bare shell can fail when Coordinator MCP env vars are not set; plugin runtime injects those values from OpenClaw configuration.
