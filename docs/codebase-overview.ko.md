# Codebase Overview

이 문서는 `openclaw-gjc-discord` repository의 주요 영역을 설명합니다. root README는 product 중심으로 유지하고, 이 파일은 architecture companion 역할을 합니다.

English version: [`codebase-overview.md`](codebase-overview.md)

## Product shape

`openclaw-gjc-discord`는 Discord-facing `/gjc` command를 노출하고 이를 GJC Coordinator MCP로 연결하는 OpenClaw plugin입니다.

```text
Discord -> OpenClaw command -> plugin triage/state -> GJC Coordinator MCP -> GJC session
```

이 repository는 GJC core 바깥에 있습니다. GJC는 Coordinator MCP와 workflow runtime을 소유합니다. 이 plugin은 Discord/OpenClaw command handling, repo alias safety, approval state, execution handoff, final report recovery, compatibility check를 소유합니다.

## Runtime boundaries

| Boundary | 이 repo가 소유 | upstream이 소유 |
| --- | --- | --- |
| Discord/OpenClaw command surface | `/gjc` command parsing, help/status output, repo alias policy | OpenClaw host runtime |
| Coordinator MCP client | required tool list, JSON-RPC transport, local root/mutation prechecks | GJC Coordinator MCP server/tool schemas |
| Workflow routing | complete vs clarification-needed triage, approval/execution bridge state | deep-interview, ralplan, ultragoal, team semantics |
| Durable plugin state | task, question, approval, execution, final report records | `.gjc` workflow artifacts and Coordinator MCP state |
| Compatibility docs | update checklist and plugin-specific smoke expectations | GJC source contracts and release behavior |

## Source modules

### `src/index.ts`

Plugin registration entrypoint입니다. configuration을 resolve하고 `/gjc` command를 register하며, plugin이 enabled일 때 readiness service를 설치합니다.

### `src/config.ts`

Configuration normalization과 safety helper입니다.

- default disabled state,
- repo alias canonicalization,
- allowed root canonicalization,
- Coordinator MCP environment construction,
- mutation class validation,
- source gate normalization.

### `src/coordinator-mcp-client.ts`

Coordinator MCP client와 contract guard입니다.

- required Coordinator tool list,
- newline JSON-RPC transport,
- test용 in-memory transport,
- `tools/list` parsing,
- `tools/call` wrapper,
- root and mutation prechecks,
- mutation class mapping.

### `src/command.ts`

User-facing `/gjc` command logic입니다.

- text and structured input parsing,
- help/status/health handling,
- repo alias resolution,
- required field detection,
- phase triage into clarification-needed vs ralplan-ready.

### `src/state.ts`

Durable SQLite-backed plugin state입니다. task, question link, approval token, execution handoff, final report logical record를 저장합니다. Stage 3 test가 schema metadata와 constraint behavior를 검증합니다.

### Workflow bridge modules

| File | Role |
| --- | --- |
| `src/deep-interview-bridge.ts` | clarification/deep-interview style bridge record 추적. |
| `src/ralplan-approval.ts` | ralplan approval record와 approval token linkage capture. |
| `src/approval-token.ts` | stable, bounded approval token과 hash 생성. |
| `src/approval-execution.ts` | 승인된 plan을 execution/delegation call로 변환. |
| `src/final-report.ts` | terminal state를 읽고 final report/evidence 복구. |
| `src/observability.ts` | health/status summary와 source-gate/smoke observation 생성. |
| `src/smoke.ts` | provider-independent contract 및 fake lifecycle smoke check 실행. |

## Tests

Test는 file type이 아니라 integration stage 기준으로 구성됩니다.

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

전체 plugin suite를 실행합니다.

```bash
bun test
```

Coordinator MCP 또는 GJC workflow compatibility를 건드리는 변경은 다음 문서를 따릅니다.

```text
docs/gjc-update-compatibility-guide.md
```

Provider-independent GJC checks:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

`doctor`는 environment-sensitive입니다. bare shell에서는 Coordinator MCP env vars가 없어 실패할 수 있으며, plugin runtime은 OpenClaw configuration에서 값을 주입합니다.
