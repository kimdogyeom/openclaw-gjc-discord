# External Control Surface Readiness

This document classifies the public surfaces exposed by the plugin for Discord/OpenClaw control of GJC. It mirrors the upstream GJC readiness matrix at integration-adapter scale.

Korean version: [`external-control-readiness.ko.md`](external-control-readiness.ko.md)

## Readiness matrix

| Surface | Current readiness | Entry point | Use when | Do not use when | Provider-independent smoke path |
| --- | --- | --- | --- | --- | --- |
| OpenClaw `/gjc` command | Primary plugin surface. | `src/command.ts` registered by `src/index.ts` | Discord users submit goals, check status, or request help through OpenClaw. | The host needs direct GJC CLI behavior without OpenClaw. | `bun test test/stage2-command.test.ts` |
| Coordinator MCP client | Required backend bridge. | `src/coordinator-mcp-client.ts` | The plugin needs tool discovery, bounded tool calls, root checks, and mutation checks. | The host bypasses Coordinator MCP and embeds GJC RPC directly. | `bun test test/stage1-contract.test.ts`; `gjc coordinator check --json`; `gjc coordinator tools --json` |
| Durable plugin state | Required for approval/question/execution tracking. | `src/state.ts` | Discord interactions must survive across approval, questions, execution, and final reports. | A one-shot script does not need approval/question state. | `bun test test/stage3-state.test.ts` |
| Ralplan approval bridge | Ready as staged approval surface. | `src/ralplan-approval.ts`; `src/approval-token.ts` | A planned workflow needs explicit human approval before execution. | The user has not seen or approved a plan. | `bun test test/stage5-ralplan-approval.test.ts`; `bun test test/stage3-approval-token.test.ts` |
| Approval execution bridge | Ready for post-approval delegation. | `src/approval-execution.ts` | An approved plan should be sent to execution/team delegation. | Approval is missing, expired, or unverifiable. | `bun test test/stage6-approval-execution.test.ts` |
| Final report recovery | Ready as evidence recovery helper. | `src/final-report.ts` | A Discord surface needs terminal turn summary/evidence. | Raw artifact content contains secrets or was not intended for Discord. | `bun test test/stage7-final-report-recovery.test.ts` |
| Observability | Ready for health/status output. | `src/observability.ts` | Operators need disabled/enabled status, source gate result, and smoke summaries. | The caller needs full GJC logs or private runtime details. | `bun test test/stage8-observability.test.ts` |
| Live Discord bot behavior | Integration-dependent. | OpenClaw host and Discord plugin runtime | A real OpenClaw/Discord deployment is configured. | CI or PR validation needs provider-independent proof. | Manual smoke only; not required for CI. |

## Surface details

### OpenClaw `/gjc` command

The command accepts either text or structured arguments. It supports help/status requests without requiring the plugin to be enabled, but normal workflow requests require enabled configuration.

Readiness claim:

- Ready as the public Discord-facing command contract.
- Complete requests must include `repo`, `goal`, `acceptance`, and `scope`.
- Repo values must be aliases, not raw paths.

### Coordinator MCP client

The client owns plugin-local checks before remote tool calls:

- tool name belongs to `REQUIRED_COORDINATOR_TOOLS`,
- root-like fields are inside configured allowed roots,
- mutating tools require matching mutation class and `allow_mutation:true`.

Readiness claim:

- Ready as the plugin backend bridge to GJC Coordinator MCP.
- Compatibility must be rechecked after every GJC update.
- Tool schema changes can require plugin patches even when tool names still match.

### Durable plugin state

The state layer records plugin-specific tasks, question links, approval tokens, execution handoffs, and final reports. It is separate from upstream `.gjc` workflow artifacts.

Readiness claim:

- Ready for plugin lifecycle state.
- Not a replacement for GJC Coordinator MCP state or `.gjc` workflow artifacts.

### Approval and execution bridge

The approval path preserves a hard boundary between plan review and execution. Approval tokens are bounded and hashed so Discord callbacks can be validated without trusting arbitrary text.

Readiness claim:

- Ready for staged approval and post-approval execution tests.
- Must fail closed when approval context is missing or mutation is not allowed.

### Live Discord behavior

Live Discord behavior depends on the OpenClaw deployment, Discord credentials, channels, permissions, and the installed GJC runtime. Treat live smokes as operator diagnostics, not mandatory CI gates.

## PR smoke checklist

1. **Command surface:** focused command tests pass for parser/help/status/alias behavior.
2. **Coordinator MCP contract:** required tool list matches `openclaw.plugin.json` and upstream `COORDINATOR_MCP_TOOL_NAMES` when a GJC update is involved.
3. **Mutation safety:** mutating calls still require both configured mutation class and `allow_mutation:true`.
4. **State schema:** durable state tests pass when approval/question/execution records change.
5. **Approval boundary:** ralplan approval and post-approval execution remain separate.
6. **Docs-to-code alignment:** README and docs reflect any command/config/compatibility changes.
7. **Local leak audit:** docs/tests should not contain private tokens, webhook URLs, private callback artifact paths, or unredacted secrets.

Optional live smokes are useful, but they must not replace provider-independent tests.
