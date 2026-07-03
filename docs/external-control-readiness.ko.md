# External Control Surface Readiness

이 문서는 Discord/OpenClaw에서 GJC를 제어하기 위해 플러그인이 노출하는 public surface를 분류합니다. Upstream GJC readiness matrix를 integration-adapter 규모에 맞게 모방합니다.

English version: [`external-control-readiness.md`](external-control-readiness.md)

## Readiness matrix

| Surface | Current readiness | Entry point | Use when | Do not use when | Provider-independent smoke path |
| --- | --- | --- | --- | --- | --- |
| OpenClaw `/gjc` command | Primary plugin surface. | `src/command.ts` registered by `src/index.ts` | Discord user가 OpenClaw를 통해 goal 제출, status 확인, help 요청. | Host가 OpenClaw 없이 direct GJC CLI behavior를 원함. | `bun test test/stage2-command.test.ts` |
| Coordinator MCP client | Required backend bridge. | `src/coordinator-mcp-client.ts` | Plugin이 tool discovery, bounded tool call, root check, mutation check를 필요로 함. | Host가 Coordinator MCP를 우회하고 GJC RPC를 직접 embed함. | `bun test test/stage1-contract.test.ts`; `gjc coordinator check --json`; `gjc coordinator tools --json` |
| Durable plugin state | Required for approval/question/execution tracking. | `src/state.ts` | Discord interaction이 approval, question, execution, final report 사이에서 유지되어야 함. | One-shot script라 approval/question state가 필요 없음. | `bun test test/stage3-state.test.ts` |
| Ralplan approval bridge | Ready as staged approval surface. | `src/ralplan-approval.ts`; `src/approval-token.ts` | Planned workflow가 execution 전 explicit human approval을 필요로 함. | User가 plan을 보거나 승인하지 않음. | `bun test test/stage5-ralplan-approval.test.ts`; `bun test test/stage3-approval-token.test.ts` |
| Approval execution bridge | Ready for post-approval delegation. | `src/approval-execution.ts` | Approved plan을 execution/team delegation으로 보내야 함. | Approval이 없거나 만료됐거나 검증 불가능함. | `bun test test/stage6-approval-execution.test.ts` |
| Final report recovery | Ready as evidence recovery helper. | `src/final-report.ts` | Discord surface가 terminal turn summary/evidence를 필요로 함. | Raw artifact content에 secret이 있거나 Discord에 의도된 정보가 아님. | `bun test test/stage7-final-report-recovery.test.ts` |
| Observability | Ready for health/status output. | `src/observability.ts` | Operator가 disabled/enabled status, source gate result, smoke summary를 필요로 함. | Caller가 full GJC logs 또는 private runtime details를 필요로 함. | `bun test test/stage8-observability.test.ts` |
| Live Discord bot behavior | Integration-dependent. | OpenClaw host and Discord plugin runtime | 실제 OpenClaw/Discord deployment가 설정되어 있음. | CI 또는 PR validation이 provider-independent proof를 필요로 함. | Manual smoke only; CI 필수 아님. |

## Surface details

### OpenClaw `/gjc` command

Command는 text 또는 structured arguments를 받을 수 있습니다. Help/status request는 plugin enabled 여부와 무관하게 지원하지만, 일반 workflow request는 enabled configuration을 요구합니다.

Readiness claim:

- Public Discord-facing command contract로 ready.
- Complete request에는 `repo`, `goal`, `acceptance`, `scope`가 필요합니다.
- Repo value는 raw path가 아니라 alias여야 합니다.

### Coordinator MCP client

Client는 remote tool call 전에 plugin-local check를 수행합니다.

- tool name이 `REQUIRED_COORDINATOR_TOOLS`에 속함,
- root-like field가 configured allowed roots 내부임,
- mutating tool은 matching mutation class와 `allow_mutation:true`를 요구함.

Readiness claim:

- GJC Coordinator MCP로 가는 plugin backend bridge로 ready.
- GJC 업데이트마다 compatibility를 다시 확인해야 합니다.
- Tool name이 같아도 tool schema 변경은 plugin patch를 요구할 수 있습니다.

### Durable plugin state

State layer는 plugin-specific task, question link, approval token, execution handoff, final report를 기록합니다. Upstream `.gjc` workflow artifact와는 별도입니다.

Readiness claim:

- Plugin lifecycle state 용도로 ready.
- GJC Coordinator MCP state 또는 `.gjc` workflow artifact의 대체물이 아닙니다.

### Approval and execution bridge

Approval path는 plan review와 execution 사이의 hard boundary를 보존합니다. Approval token은 bounded/hash 처리되어 Discord callback을 arbitrary text 신뢰 없이 검증할 수 있습니다.

Readiness claim:

- Staged approval 및 post-approval execution test 기준 ready.
- Approval context가 없거나 mutation이 허용되지 않으면 fail closed해야 합니다.

### Live Discord behavior

Live Discord behavior는 OpenClaw deployment, Discord credentials, channel, permission, installed GJC runtime에 의존합니다. Live smoke는 operator diagnostics로 취급하고 mandatory CI gate로 두지 않습니다.

## PR smoke checklist

1. **Command surface:** parser/help/status/alias behavior focused command test 통과.
2. **Coordinator MCP contract:** GJC update 관련 변경이면 required tool list가 `openclaw.plugin.json`과 upstream `COORDINATOR_MCP_TOOL_NAMES`와 일치.
3. **Mutation safety:** mutating call이 configured mutation class와 `allow_mutation:true` 둘 다 요구.
4. **State schema:** approval/question/execution record 변경 시 durable state test 통과.
5. **Approval boundary:** ralplan approval과 post-approval execution이 분리 유지.
6. **Docs-to-code alignment:** command/config/compatibility 변경이 README와 docs에 반영.
7. **Local leak audit:** docs/tests에 private token, webhook URL, private callback artifact path, unredacted secret 포함 금지.

Optional live smoke는 유용하지만 provider-independent test를 대체하면 안 됩니다.
