# GJC Update Compatibility Guide

This guide is the repeatable checklist for deciding whether `@openclaw/gjc-discord` still works after a GJC update, needs a compatibility patch, or should be paused until the contract is clarified.

Korean version: [`gjc-update-compatibility-guide.ko.md`](gjc-update-compatibility-guide.ko.md)

## Verdicts

- **Usable**: GJC Coordinator MCP tool names, input schemas, environment variables, state/event semantics, and workflow entrypoints remain compatible with the plugin.
- **Patch required**: A contract used by the plugin changed, but the plugin can follow it with code, test, or manifest updates.
- **Pause required**: Safety policy, mutation gates, approval/execution boundaries, or workflow semantics changed enough that Discord-driven execution cannot be considered safe.

## Source references

### Plugin files to check

- `openclaw.plugin.json`: OpenClaw manifest, exposed contract, and configuration schema.
- `src/coordinator-mcp-client.ts`: required Coordinator MCP tool list, JSON-RPC transport, and mutation class mapping.
- `src/config.ts`: OpenClaw configuration normalization and Coordinator MCP environment construction.
- `src/command.ts`: `/gjc` input parsing, repo alias restriction, and deep-interview/ralplan triage.
- `src/smoke.ts`: contract smoke and fake lifecycle readiness checks.
- `src/state.ts`: durable Discord task/question/approval/execution state.
- `src/deep-interview-bridge.ts`, `src/ralplan-approval.ts`, `src/approval-execution.ts`, `src/final-report.ts`: workflow bridge stages.
- `src/observability.ts`: health, status, and smoke observability.
- `test/stage*.test.ts`: stage-based regression tests.

### Upstream GJC files to check first

Refresh or clone the canonical GJC source, then compare these files first:

- `packages/coding-agent/src/coordinator/contract.ts`
  - `COORDINATOR_MCP_PROTOCOL_VERSION`
  - `COORDINATOR_MCP_SERVER_NAME`
  - `COORDINATOR_MCP_TOOL_NAMES`
- `packages/coding-agent/src/coordinator-mcp/server.ts`
  - `toolSchema(...)`
  - `createCoordinatorMcpServer(...)`
  - turn/session/event status values
  - delegate workflow prompt and skill mapping
- `packages/coding-agent/src/coordinator-mcp/policy.ts`
  - `CoordinatorMutationClass`
  - `GJC_COORDINATOR_MCP_*` environment variables
  - allowed root, artifact path, and mutation gate policy
- `packages/coding-agent/src/commands/coordinator.ts`
  - `gjc coordinator check|tools|doctor --json` output contract
- `packages/coding-agent/src/defaults/gjc/skills/deep-interview/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/ralplan/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/ultragoal/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/team/SKILL.md`

## 1. Collect update facts

- [ ] Record the GJC version, commit SHA, release notes, and changed areas.
- [ ] Prepare a fresh GJC canonical source clone under `/tmp`, or confirm an existing clone is fresh.
- [ ] Classify whether the update touches Coordinator MCP, workflow skills, state layout, CLI, or safety policy.
- [ ] Record file, commit, and line references in the compatibility report.

Recommended setup:

```bash
git clone --depth 1 https://github.com/Yeachan-Heo/gajae-code /tmp/gajae-code-update-check
```

Reuse an existing fresh clone when available; just verify it is not stale.

## 2. Coordinator MCP contract checklist

### 2.1 Tool list

- [ ] Compare upstream `COORDINATOR_MCP_TOOL_NAMES` with plugin `REQUIRED_COORDINATOR_TOOLS`.
- [ ] Confirm `openclaw.plugin.json` `contracts.tools` declares the same list.
- [ ] If tools were added, classify each new tool as optional or required by the plugin.
- [ ] If tools were removed or renamed, mark the result as **Patch required**.

Current core tool groups expected by the plugin:

- read/status: `gjc_coordinator_list_sessions`, `gjc_coordinator_read_status`, `gjc_coordinator_read_tail`
- questions/artifacts/reports/events: `gjc_coordinator_list_questions`, `gjc_coordinator_list_artifacts`, `gjc_coordinator_read_artifact`, `gjc_coordinator_read_coordination_status`, `gjc_coordinator_watch_events`
- session/turn mutation: `gjc_coordinator_register_session`, `gjc_coordinator_start_session`, `gjc_coordinator_send_prompt`, `gjc_coordinator_read_turn`, `gjc_coordinator_await_turn`
- question/report mutation: `gjc_coordinator_submit_question_answer`, `gjc_coordinator_report_status`
- workflow delegation: `gjc_delegate_plan`, `gjc_delegate_execute`, `gjc_delegate_team`

### 2.2 Input schemas

Use `toolSchema(...)` in upstream `server.ts` as the source of truth.

- [ ] Check whether any tool `required` field changed.
- [ ] Check whether `allow_mutation` requirements changed.
- [ ] Check whether `cwd`, `session_id`, `turn_id`, `question_id`, `timeout_ms`, `poll_interval_ms`, or `lines` semantics changed.
- [ ] Check whether delegate tool `task`/`prompt`, `await_completion`, `queue`, `force`, or `model` semantics changed.
- [ ] Check whether `CoordinatorMcpClient.callTool(...)` is now stricter or looser than upstream schemas in a way that blocks valid calls or permits invalid ones.

Patch triggers:

- New required field.
- `allow_mutation` field rename or requirement change.
- `cwd` replaced by another workdir field.
- Delegate tool required fields changed.
- Timeout caps or watch/await response shape changed.

### 2.3 JSON-RPC/MCP transport

- [ ] Confirm `tools/list` still returns `{ tools: [...] }`.
- [ ] Confirm `tools/call` still accepts `{ name, arguments }`.
- [ ] Confirm stdio newline-delimited JSON-RPC remains supported.
- [ ] Confirm error responses remain displayable through `CoordinatorMcpError`.

## 3. Safety policy and environment checklist

Compare upstream `policy.ts` with plugin `src/config.ts`.

- [ ] Confirm `GJC_COORDINATOR_MCP_WORKDIR_ROOTS` still provides allowed roots.
- [ ] Confirm `GJC_COORDINATOR_MCP_MUTATIONS` still provides mutation classes.
- [ ] Check whether legacy `GJC_COORDINATOR_MCP_ENABLE_MUTATION_CLASSES` support was removed.
- [ ] Check `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP` semantics and maximum value.
- [ ] Confirm `GJC_COORDINATOR_MCP_PROFILE`, `GJC_COORDINATOR_MCP_REPO`, `GJC_COORDINATOR_MCP_STATE_ROOT`, and `GJC_COORDINATOR_MCP_SESSION_COMMAND` semantics.
- [ ] Confirm mutation classes are still `sessions`, `questions`, and `reports`.
- [ ] Check whether allowed root canonicalization changed, especially around symlinks and realpaths.

Patch triggers:

- Environment variable rename.
- Mutation class added, removed, or redefined.
- Allowed-root validation changed in a way that can cause repo alias false positives or false negatives.
- Artifact byte cap defaults or limits changed enough to affect Discord reports.

## 4. Workflow semantics checklist

### 4.1 deep-interview

- [ ] Confirm `/skill:deep-interview` is still requirements gathering only.
- [ ] Confirm deep-interview still forbids product-code mutation and produces a spec/handoff.
- [ ] Confirm current `/gjc` triage of vague requests into clarification does not conflict with GJC policy.

### 4.2 ralplan

- [ ] Confirm `/skill:ralplan` is still the planning, consensus, and pending-approval workflow.
- [ ] Confirm the `pending approval` boundary remains intact.
- [ ] Check whether `planner -> architect -> critic` sequencing or the final approval gate changed.
- [ ] Confirm `gjc_delegate_plan` still maps to ralplan semantics.

### 4.3 ultragoal/team

- [ ] Confirm `gjc_delegate_execute` still maps to ultragoal execution.
- [ ] Confirm `gjc_delegate_team` still maps to team execution.
- [ ] Check whether post-approval execution boundaries, team worker rules, or durable ledger rules changed.

Patch triggers:

- Workflow skill rename.
- Delegate tool to skill mapping changed.
- Approval gate shape changed or an approval-free execution path was introduced.
- deep-interview/ralplan output paths or approval artifact semantics changed.

## 5. State, event, and question contract checklist

Compare status/event types in upstream `server.ts` with plugin `src/state.ts`.

- [ ] Confirm turn statuses remain compatible with `queued`, `delivering`, `active`, `waiting_for_answer`, `completing`, `completed`, `failed`, `cancelled`, and `superseded`.
- [ ] Confirm session states remain compatible with `booting`, `ready_for_input`, `running`, `needs_user_input`, `completed`, `errored`, `stale`, and `unknown`.
- [ ] Check whether event kinds changed around `session.*`, `turn.*`, `question.*`, `report.written`, `tmux.*`, or `delegation.started`.
- [ ] Confirm question answer payloads remain compatible with the plugin approval/question link model.
- [ ] Check whether missing-final-response advisories, timeout reasons, or terminal status semantics changed.

Patch triggers:

- New terminal or non-terminal status.
- Question or answer ID format changed.
- Event journal shape changed.
- Turn completion shape changed in a way that affects final report recovery.

## 6. OpenClaw plugin surface checklist

- [ ] Confirm `openclaw.plugin.json` configuration schema matches current code.
- [ ] Confirm `activation.onConfigPaths` matches the actual enablement path.
- [ ] Confirm `contracts.tools` matches the upstream tool list.
- [ ] Confirm package exports match real public modules.
- [ ] Confirm `/gjc help`, `/gjc status`, and `/gjc health` work in disabled and enabled states.
- [ ] Confirm raw absolute paths are still rejected when supplied as repo aliases.

## 7. Required verification commands

Run from the plugin root:

```bash
bun test
```

When GJC is installed, also run:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

Verification criteria:

- [ ] `bun test` passes.
- [ ] `gjc coordinator check --json` reports `server.name` as `gjc-coordinator-mcp`.
- [ ] Record any `protocolVersion` change.
- [ ] `tools --json` matches the plugin required tool list.
- [ ] Record `doctor --json` checks for `workdir_roots`, `session_mutations`, `session_command`, and `namespace`.

`gjc coordinator doctor --json` is an environment diagnosis, not a direct plugin-code check. It checks whether the current shell is prepared to run Coordinator MCP. In a bare shell, it can return `ok:false` when variables such as `GJC_COORDINATOR_MCP_WORKDIR_ROOTS`, `GJC_COORDINATOR_MCP_MUTATIONS`, `GJC_COORDINATOR_MCP_SESSION_COMMAND`, `GJC_COORDINATOR_MCP_PROFILE`, or `GJC_COORDINATOR_MCP_REPO` are missing. That means the shell is not configured as a coordinator runtime; it does not by itself mean a GJC update broke the plugin. Plugin runtime injects these variables through `buildCoordinatorMcpEnv(...)` in `src/config.ts`.

Doctor result interpretation:

- `workdir_roots=fail`: `GJC_COORDINATOR_MCP_WORKDIR_ROOTS` is empty. Coordinator cannot validate artifact/workdir access.
- `session_mutations=fail`: `GJC_COORDINATOR_MCP_MUTATIONS` does not include `sessions`. Starting sessions, sending prompts, and delegate execution are blocked.
- `session_command=warn`: `GJC_COORDINATOR_MCP_SESSION_COMMAND` is unset. Existing visible sessions might still be reusable, but starting a new session is not explicitly configured.
- `namespace=warn`: `GJC_COORDINATOR_MCP_PROFILE` or `GJC_COORDINATOR_MCP_REPO` is unset. State may fall back to an unscoped namespace.

To simulate plugin-like configuration manually:

```bash
GJC_COORDINATOR_MCP_WORKDIR_ROOTS="$PWD" \
GJC_COORDINATOR_MCP_MUTATIONS="sessions,questions,reports" \
GJC_COORDINATOR_MCP_SESSION_COMMAND="gjc" \
GJC_COORDINATOR_MCP_PROFILE="openclaw-gjc-discord" \
GJC_COORDINATOR_MCP_REPO="local" \
gjc coordinator doctor --json
```

## 8. Test map

- `stage1-contract.test.ts`: manifest and package contract.
- `stage1-fake-lifecycle.test.ts`: fake lifecycle readiness.
- `stage2-command.test.ts`: `/gjc` parser, help/status, and repo alias restrictions.
- `stage3-state.test.ts`: durable state schema and constraints.
- `stage3-approval-token.test.ts`: approval token stability.
- `stage4-deep-interview-bridge.test.ts`: deep-interview bridge.
- `stage5-ralplan-approval.test.ts`: ralplan approval bridge.
- `stage6-approval-execution.test.ts`: post-approval execution bridge.
- `stage7-final-report-recovery.test.ts`: final report and recovery.
- `stage8-observability.test.ts`: health, status, and observability.

If a GJC update changes an area without corresponding stage coverage, add or update tests before patching.

## 9. Patch-scope rules

- Tool list only added new tools: update docs/smoke only for optional tools; update `REQUIRED_COORDINATOR_TOOLS`, manifest, and tests for required tools.
- Required input field added: patch client call sites, bridge state, and tests.
- Mutation policy strengthened: patch `mutationClassForTool`, `assertMutationAllowed`, config schema, and approval tests.
- Workflow skill semantics changed: patch command triage, deep-interview/ralplan/approval bridge, and user-facing help.
- State/event shape changed: patch `state.ts`, final report recovery, observability, and stage tests.
- Approval boundary unclear: pause plugin enablement and mark the result as **Pause required**.

## 10. Analysis report template

```markdown
# GJC Update Compatibility Analysis

- GJC version/commit:
- Analysis date:
- Analyst:
- Plugin version/commit:
- Verdict: Usable / Patch required / Pause required

## Change summary

## Contract comparison

- Protocol version:
- Server name:
- Tool list:
- Tool schema:
- Env/safety policy:
- Workflow skill mapping:
- State/event shape:

## Impacted files

- Plugin files requiring changes:
- Tests requiring changes/additions:

## Verification results

- `bun test`:
- `gjc coordinator check --json`:
- `gjc coordinator tools --json`:
- `gjc coordinator doctor --json`:

## Final action

- [ ] Use as-is
- [ ] Apply patch
- [ ] Pause enablement

## Evidence

- upstream source path/line:
- plugin source path/line:
- test evidence:
```
