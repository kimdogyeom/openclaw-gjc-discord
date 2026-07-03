# GJC 업데이트 정합성 확인 가이드

이 문서는 GJC 업데이트가 발생했을 때 `@openclaw/gjc-discord` 플러그인이 그대로 사용 가능한지, 패치가 필요한지, 또는 일시 중단해야 하는지를 반복 가능하게 판정하기 위한 체크리스트다.

English version: [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md)

## 판정 기준

- **사용 가능**: GJC Coordinator MCP 도구명, 입력 스키마, 환경 변수, 상태/이벤트 의미, 워크플로 진입점이 현재 플러그인 기대와 호환된다.
- **패치 필요**: 플러그인에서 사용하는 계약이 바뀌었지만 코드/테스트/매니페스트 수정으로 따라갈 수 있다.
- **중단 필요**: 안전 정책, mutation gate, 승인/실행 경계, 워크플로 의미가 바뀌어 Discord 경유 실행을 안전하게 보장할 수 없다.

## 기준 소스

### 현재 플러그인 쪽 확인 파일

- `openclaw.plugin.json`: OpenClaw 매니페스트, 노출 계약, 설정 스키마.
- `src/coordinator-mcp-client.ts`: 필수 Coordinator MCP 도구 목록, JSON-RPC transport, mutation class 매핑.
- `src/config.ts`: OpenClaw 설정을 GJC Coordinator MCP 환경 변수로 변환하는 로직.
- `src/command.ts`: `/gjc` 입력 파싱, repo alias 제한, deep-interview/ralplan triage.
- `src/smoke.ts`: contract smoke 및 fake lifecycle readiness.
- `src/state.ts`: Discord 작업/질문/승인/실행 상태 저장 계약.
- `src/deep-interview-bridge.ts`, `src/ralplan-approval.ts`, `src/approval-execution.ts`, `src/final-report.ts`: 단계별 workflow bridge.
- `src/observability.ts`: 상태/헬스/스모크 결과 표면.
- `test/stage*.test.ts`: 단계별 회귀 테스트.

### GJC upstream 쪽 우선 확인 파일

업데이트마다 GJC canonical source를 새로 받거나 최신화한 뒤 아래 파일을 우선 비교한다.

- `packages/coding-agent/src/coordinator/contract.ts`
  - `COORDINATOR_MCP_PROTOCOL_VERSION`
  - `COORDINATOR_MCP_SERVER_NAME`
  - `COORDINATOR_MCP_TOOL_NAMES`
- `packages/coding-agent/src/coordinator-mcp/server.ts`
  - `toolSchema(...)`
  - `createCoordinatorMcpServer(...)`
  - turn/session/event 상태값
  - delegate workflow prompt/skill 매핑
- `packages/coding-agent/src/coordinator-mcp/policy.ts`
  - `CoordinatorMutationClass`
  - `GJC_COORDINATOR_MCP_*` 환경 변수
  - allowed root / artifact path / mutation gate 정책
- `packages/coding-agent/src/commands/coordinator.ts`
  - `gjc coordinator check|tools|doctor --json` 출력 계약
- `packages/coding-agent/src/defaults/gjc/skills/deep-interview/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/ralplan/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/ultragoal/SKILL.md`
- `packages/coding-agent/src/defaults/gjc/skills/team/SKILL.md`

## 1. 업데이트 정보 수집

- [ ] GJC 업데이트 버전, commit SHA, 릴리즈 노트, 변경 범위를 기록한다.
- [ ] GJC canonical source를 `/tmp` 아래에 최신 상태로 준비한다.
- [ ] 이번 업데이트가 Coordinator MCP, workflow skill, state layout, CLI, safety policy 중 어디를 건드렸는지 분류한다.
- [ ] 분석 결과 파일/커밋/라인 기준을 보고서에 남긴다.

권장 준비 명령:

```bash
git clone --depth 1 https://github.com/Yeachan-Heo/gajae-code /tmp/gajae-code-update-check
```

이미 fresh clone이 있으면 같은 clone을 재사용하고, stale 여부만 확인한다.

## 2. Coordinator MCP 계약 체크리스트

### 2.1 도구 목록

- [ ] upstream `COORDINATOR_MCP_TOOL_NAMES`와 플러그인 `REQUIRED_COORDINATOR_TOOLS`가 동일한지 확인한다.
- [ ] `openclaw.plugin.json`의 `contracts.tools`가 동일한 목록을 선언하는지 확인한다.
- [ ] 도구가 추가되었으면 플러그인이 실제로 호출해야 하는 필수 도구인지, 선택 도구인지 분류한다.
- [ ] 도구가 제거/이름변경되었으면 즉시 **패치 필요**로 판정한다.

현재 플러그인이 기대하는 핵심 도구군:

- read/status: `gjc_coordinator_list_sessions`, `gjc_coordinator_read_status`, `gjc_coordinator_read_tail`
- questions/artifacts/reports/events: `gjc_coordinator_list_questions`, `gjc_coordinator_list_artifacts`, `gjc_coordinator_read_artifact`, `gjc_coordinator_read_coordination_status`, `gjc_coordinator_watch_events`
- session/turn mutation: `gjc_coordinator_register_session`, `gjc_coordinator_start_session`, `gjc_coordinator_send_prompt`, `gjc_coordinator_read_turn`, `gjc_coordinator_await_turn`
- question/report mutation: `gjc_coordinator_submit_question_answer`, `gjc_coordinator_report_status`
- workflow delegation: `gjc_delegate_plan`, `gjc_delegate_execute`, `gjc_delegate_team`

### 2.2 입력 스키마

`server.ts`의 `toolSchema(...)`를 기준으로 확인한다.

- [ ] 각 도구의 `required` 필드가 바뀌었는지 확인한다.
- [ ] `allow_mutation` 요구 여부가 바뀌었는지 확인한다.
- [ ] `cwd`, `session_id`, `turn_id`, `question_id`, `timeout_ms`, `poll_interval_ms`, `lines` 의미가 바뀌었는지 확인한다.
- [ ] delegate 도구의 `task`/`prompt` alias, `await_completion`, `queue`, `force`, `model` 의미가 바뀌었는지 확인한다.
- [ ] 플러그인 `CoordinatorMcpClient.callTool(...)`의 사전 검증이 upstream 스키마보다 느슨하거나 엄격해져 실제 호출을 막지 않는지 확인한다.

패치 트리거:

- 새 required field 추가.
- `allow_mutation` 필드명/요구조건 변경.
- `cwd` 대신 다른 workdir field 도입.
- delegate 도구의 required field 변경.
- timeout cap 또는 watch/await 응답 shape 변경.

### 2.3 JSON-RPC/MCP transport

- [ ] `tools/list` 응답이 `{ tools: [...] }` 형태를 유지하는지 확인한다.
- [ ] `tools/call` 요청이 `{ name, arguments }` 형태를 유지하는지 확인한다.
- [ ] stdio newline JSON-RPC 방식이 유지되는지 확인한다.
- [ ] error 응답 shape가 `CoordinatorMcpError`에서 표시 가능한 형태인지 확인한다.

## 3. 안전 정책 및 환경 변수 체크리스트

`policy.ts`와 `src/config.ts`를 대조한다.

- [ ] `GJC_COORDINATOR_MCP_WORKDIR_ROOTS`가 여전히 allowed root 입력인지 확인한다.
- [ ] `GJC_COORDINATOR_MCP_MUTATIONS`가 여전히 mutation class 입력인지 확인한다.
- [ ] legacy `GJC_COORDINATOR_MCP_ENABLE_MUTATION_CLASSES` 지원이 제거되었는지 확인한다.
- [ ] `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP` 의미와 최대값이 바뀌었는지 확인한다.
- [ ] `GJC_COORDINATOR_MCP_PROFILE`, `GJC_COORDINATOR_MCP_REPO`, `GJC_COORDINATOR_MCP_STATE_ROOT`, `GJC_COORDINATOR_MCP_SESSION_COMMAND` 의미가 유지되는지 확인한다.
- [ ] mutation class 집합이 `sessions`, `questions`, `reports` 그대로인지 확인한다.
- [ ] allowed root canonicalization이 symlink/realpath 기준으로 강화되었는지 확인한다.

패치 트리거:

- 환경 변수 이름 변경.
- mutation class 추가/삭제/의미 변경.
- allowed root 검증 기준 변경으로 repo alias가 오탐/누락될 수 있음.
- artifact byte cap 기본값/상한 변경으로 Discord 보고가 잘릴 수 있음.

## 4. 워크플로 의미 체크리스트

### 4.1 deep-interview

- [ ] `/skill:deep-interview`가 여전히 요구사항 수집 전용인지 확인한다.
- [ ] deep-interview가 product code mutation을 금지하고, spec/handoff를 생성하는 흐름을 유지하는지 확인한다.
- [ ] 모호한 요청을 deep-interview로 보내는 현재 `/gjc` triage가 GJC 정책과 충돌하지 않는지 확인한다.

### 4.2 ralplan

- [ ] `/skill:ralplan`이 여전히 계획/합의/승인 대기 workflow인지 확인한다.
- [ ] `pending approval` 경계가 유지되는지 확인한다.
- [ ] `planner -> architect -> critic` sequencing 또는 final approval gate가 바뀌었는지 확인한다.
- [ ] `gjc_delegate_plan`이 ralplan로 연결되는 의미를 유지하는지 확인한다.

### 4.3 ultragoal/team

- [ ] `gjc_delegate_execute`가 ultragoal 실행으로 연결되는지 확인한다.
- [ ] `gjc_delegate_team`이 team 실행으로 연결되는지 확인한다.
- [ ] 승인 이후 실행 경계, team worker 조건, durable ledger 조건이 바뀌었는지 확인한다.

패치 트리거:

- workflow skill 이름 변경.
- delegate 도구와 skill 매핑 변경.
- 승인 없이 실행되는 흐름 도입 또는 승인 gate shape 변경.
- deep-interview/ralplan의 출력 경로 또는 approval artifact 의미 변경.

## 5. 상태/이벤트/질문 계약 체크리스트

`server.ts`의 상태 타입과 `src/state.ts`를 대조한다.

- [ ] turn status 값이 `queued`, `delivering`, `active`, `waiting_for_answer`, `completing`, `completed`, `failed`, `cancelled`, `superseded`와 호환되는지 확인한다.
- [ ] session state 값이 `booting`, `ready_for_input`, `running`, `needs_user_input`, `completed`, `errored`, `stale`, `unknown`과 호환되는지 확인한다.
- [ ] event kind 값이 `session.*`, `turn.*`, `question.*`, `report.written`, `tmux.*`, `delegation.started` 범위에서 바뀌었는지 확인한다.
- [ ] question answer payload가 플러그인 approval/question link 모델과 호환되는지 확인한다.
- [ ] final response 누락 advisory, timeout reason, terminal status 의미가 바뀌었는지 확인한다.

패치 트리거:

- 새 terminal/non-terminal status 추가.
- 질문/답변 ID format 변경.
- event journal shape 변경.
- final report/recovery가 기대하는 turn completion shape 변경.

## 6. OpenClaw 플러그인 표면 체크리스트

- [ ] `openclaw.plugin.json`의 설정 스키마가 현재 코드와 일치하는지 확인한다.
- [ ] `activation.onConfigPaths`가 실제 활성화 설정 경로와 일치하는지 확인한다.
- [ ] `contracts.tools`가 upstream 도구 목록과 일치하는지 확인한다.
- [ ] package export 목록이 실제 공개 모듈과 일치하는지 확인한다.
- [ ] `/gjc help`, `/gjc status`, `/gjc health`가 disabled/enabled 상태 모두에서 동작하는지 확인한다.
- [ ] 절대경로가 repo alias 입력으로 들어올 때 계속 거부되는지 확인한다.

## 7. 필수 검증 명령

플러그인 루트에서 실행한다.

```bash
bun test
```

GJC가 설치된 환경에서는 다음 smoke도 확인한다.

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

검증 기준:

- [ ] `bun test`가 통과한다.
- [ ] `gjc coordinator check --json`의 `server.name`이 `gjc-coordinator-mcp`인지 확인한다.
- [ ] `protocolVersion` 변경 여부를 기록한다.
- [ ] `tools --json` 결과와 플러그인 필수 도구 목록이 일치한다.
- [ ] `doctor --json`에서 `workdir_roots`, `session_mutations`, `session_command`, `namespace` check 결과를 기록한다.

`gjc coordinator doctor --json`은 플러그인 코드 자체를 검사하는 명령이 아니라, 현재 shell 환경에서 Coordinator MCP를 실제로 실행할 준비가 되었는지 검사하는 환경 진단이다. 따라서 수동으로 실행했을 때 `GJC_COORDINATOR_MCP_WORKDIR_ROOTS`, `GJC_COORDINATOR_MCP_MUTATIONS`, `GJC_COORDINATOR_MCP_SESSION_COMMAND`, `GJC_COORDINATOR_MCP_PROFILE`, `GJC_COORDINATOR_MCP_REPO` 등이 설정되어 있지 않으면 `ok:false`가 나올 수 있다. 이 경우는 GJC 업데이트 불일치가 아니라 “현재 shell이 coordinator 실행 환경으로 세팅되지 않음”을 뜻한다. 플러그인 경유 실행에서는 `src/config.ts`의 `buildCoordinatorMcpEnv(...)`가 OpenClaw 설정을 위 환경 변수로 변환해 Coordinator MCP process에 주입한다.

doctor 결과 해석:

- `workdir_roots=fail`: `GJC_COORDINATOR_MCP_WORKDIR_ROOTS`가 비어 있다. Coordinator가 접근 가능한 repo/root가 없으므로 artifact/workdir 검증을 통과할 수 없다.
- `session_mutations=fail`: `GJC_COORDINATOR_MCP_MUTATIONS`에 `sessions`가 없다. 새 session 시작, prompt 전송, delegate 실행 같은 mutating 도구가 막힌다.
- `session_command=warn`: `GJC_COORDINATOR_MCP_SESSION_COMMAND`가 없다. 기존 visible session 재사용은 가능할 수 있지만 새 session 시작 명령이 명시되지 않았다.
- `namespace=warn`: `GJC_COORDINATOR_MCP_PROFILE` 또는 `GJC_COORDINATOR_MCP_REPO`가 없다. 상태 저장 namespace가 unscoped fallback으로 잡힐 수 있다.

수동 smoke에서 plugin-config와 가까운 조건을 만들려면 예시처럼 환경 변수를 명시한다.

```bash
GJC_COORDINATOR_MCP_WORKDIR_ROOTS="$PWD" \
GJC_COORDINATOR_MCP_MUTATIONS="sessions,questions,reports" \
GJC_COORDINATOR_MCP_SESSION_COMMAND="gjc" \
GJC_COORDINATOR_MCP_PROFILE="openclaw-gjc-discord" \
GJC_COORDINATOR_MCP_REPO="local" \
gjc coordinator doctor --json
```

## 8. 테스트 매핑

- `stage1-contract.test.ts`: 매니페스트/패키지 계약.
- `stage1-fake-lifecycle.test.ts`: fake lifecycle readiness.
- `stage2-command.test.ts`: `/gjc` 파서, help/status, repo alias 제한.
- `stage3-state.test.ts`: durable state schema/constraint.
- `stage3-approval-token.test.ts`: approval token 안정성.
- `stage4-deep-interview-bridge.test.ts`: deep-interview bridge.
- `stage5-ralplan-approval.test.ts`: ralplan 승인 연결.
- `stage6-approval-execution.test.ts`: 승인 후 실행 연결.
- `stage7-final-report-recovery.test.ts`: final report/recovery.
- `stage8-observability.test.ts`: health/status/observability.

업데이트로 변경된 영역과 대응 stage 테스트가 없으면 테스트를 추가한 뒤 패치한다.

## 9. 패치 범위 결정 규칙

- 도구 목록만 추가되고 기존 도구가 그대로면: 선택 도구면 문서/스모크만 갱신, 필수 도구면 `REQUIRED_COORDINATOR_TOOLS`, manifest, tests 패치.
- 입력 스키마 required field가 추가되면: client call site, bridge state, tests 패치.
- mutation 정책이 강화되면: `mutationClassForTool`, `assertMutationAllowed`, config schema, approval tests 패치.
- workflow skill 의미가 바뀌면: command triage, deep-interview/ralplan/approval bridge, user-facing help 패치.
- state/event shape가 바뀌면: `state.ts`, final-report recovery, observability, stage tests 패치.
- 승인 경계가 불명확하면: 플러그인 활성화를 보류하고 **중단 필요**로 판정한다.

## 10. 분석 보고서 템플릿

```markdown
# GJC 업데이트 정합성 분석

- GJC version/commit:
- 분석 일시:
- 분석자:
- 플러그인 버전/commit:
- 판정: 사용 가능 / 패치 필요 / 중단 필요

## 변경 요약

## 계약 비교

- Protocol version:
- Server name:
- Tool list:
- Tool schema:
- Env/safety policy:
- Workflow skill mapping:
- State/event shape:

## 영향 파일

- 플러그인 수정 필요 파일:
- 테스트 수정/추가 필요 파일:

## 검증 결과

- `bun test`:
- `gjc coordinator check --json`:
- `gjc coordinator tools --json`:
- `gjc coordinator doctor --json`:

## 최종 조치

- [ ] 그대로 사용
- [ ] 패치 적용
- [ ] 활성화 보류

## 근거

- upstream source path/line:
- plugin source path/line:
- test evidence:
```
