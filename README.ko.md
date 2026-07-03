<h1 align="center">OpenClaw GJC Discord Coordinator</h1>

<p align="center">
  <strong>GJC의 검토 기반 workflow loop를 Discord로 가져오는 OpenClaw 플러그인.</strong><br />
  Discord 명령을 GJC Coordinator MCP로 연결하는 integration adapter입니다.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Apache-2.0 license" src="https://img.shields.io/badge/license-Apache--2.0-green?style=flat-square"></a>
  <a href="https://github.com/Yeachan-Heo/openclaw-gjc-discord/actions/workflows/test.yml"><img alt="test workflow" src="https://img.shields.io/github/actions/workflow/status/Yeachan-Heo/openclaw-gjc-discord/test.yml?branch=main&style=flat-square&label=test"></a>
  <img alt="stage" src="https://img.shields.io/badge/status-stage1-orange?style=flat-square">
  <img alt="runtime" src="https://img.shields.io/badge/runtime-Bun-black?style=flat-square&logo=bun">
</p>

English version: [`README.md`](README.md)

> 이 플러그인은 실험 단계이며 GJC core repository 바깥에서 독립적으로 유지됩니다. 중요한 Discord 기반 workflow에 의존하기 전에 GJC 업데이트마다 Coordinator MCP 호환성을 확인하세요.

## 이 프로젝트는 무엇인가요?

`openclaw-gjc-discord`는 세 표면을 연결하는 integration adapter입니다.

```text
Discord -> OpenClaw plugin command -> GJC Coordinator MCP -> GJC workflow session
```

이 프로젝트는 [Gajae-Code](https://github.com/Yeachan-Heo/gajae-code)의 fork가 아니며 GJC core를 수정하지 않습니다. 이 repo는 Discord/OpenClaw 쪽 bridge를 담당합니다: 명령 파싱, repo alias safety, readiness check, durable approval state, stage-based test, 업데이트 호환성 문서가 여기에 포함됩니다.

## 왜 필요한가요?

GJC (`gjc`)는 이미 다음 workflow surface를 제공합니다.

```text
deep-interview -> ralplan -> ultragoal
                         └─ team when coordinated tmux workers help
```

Discord는 사람이 목표를 제출하고, clarification question에 답하고, plan을 승인하고, final report를 받기 좋은 표면입니다. 이 플러그인은 terminal scrollback scraping이나 임시 bot 로직 대신, 명시적이고 검토 가능한 integration 경로를 제공합니다.

## 핵심 기능

- Discord-facing OpenClaw 사용을 위한 reserved `/gjc` command surface.
- Discord 입력에서 raw absolute path를 받지 않고 configured repo alias만 허용하는 gate.
- 불완전한 요청을 unsafe execution으로 보내지 않고 clarification-first로 triage.
- 필수 GJC tool과 JSON-RPC transport behavior를 확인하는 Coordinator MCP contract check.
- `sessions`, `questions`, `reports` mutation class에 대한 mutation safety mirror.
- ralplan approval, post-approval execution, question link, final report recovery를 위한 approval-aware durable state.
- disabled/enabled health, source-gate state, smoke result를 노출하는 observability surface.
- 새 GJC 업데이트가 플러그인에 안전한지 확인하는 compatibility guide.

## 명령 표면

```text
/gjc help
/gjc status
/gjc health
/gjc repo:<alias> goal:"<goal>" acceptance:"<acceptance criteria>" scope:"<scope>"
```

예시:

```text
/gjc repo:commerce goal:"Fix payment failure recovery" acceptance:"Relevant tests pass" scope:"payment flow only"
```

완전한 요청에 필요한 필드:

| Field | 의미 |
| --- | --- |
| `repo` | 설정된 repo alias. raw absolute path는 거부됩니다. |
| `goal` | GJC로 보낼 사용자 목표. |
| `acceptance` / `acceptance_criteria` / `criteria` | 관측 가능한 완료 조건. |
| `scope` | 요청의 제한된 작업 범위. |

필드가 부족한 요청은 execution approval로 취급하지 않고 clarification-needed로 triage합니다.

## Workflow bridge

| Plugin area | GJC surface | 목적 |
| --- | --- | --- |
| command triage | `deep-interview` / `ralplan` policy boundary | 요청이 planning으로 갈 만큼 충분히 구체적인지 판단. |
| ralplan approval | `/skill:ralplan` output and approval gate | 실행 전 명시적 승인 보존. |
| approval execution | `gjc_delegate_execute` / `gjc_delegate_team` | 승인된 작업을 선택된 실행 경로로 전달. |
| final report recovery | Coordinator turn/session state | session 완료/실패 시 final report evidence 복구. |
| observability | Coordinator status/smoke checks | OpenClaw/Discord에 안전한 health summary 노출. |

## Package

```json
{
  "name": "@openclaw/gjc-discord",
  "version": "0.0.0-stage1",
  "private": true,
  "license": "Apache-2.0"
}
```

OpenClaw/GJC integration contract가 아직 stage 기반이므로 accidental npm publication을 막기 위해 package는 현재 private입니다.

## Repository layout

```text
.
├── openclaw.plugin.json          # OpenClaw plugin manifest and config schema
├── src/                          # Plugin implementation
├── test/                         # Stage-based Bun tests
├── docs/                         # Compatibility and maintenance docs
├── .github/workflows/test.yml     # GitHub Actions test workflow
├── CONTRIBUTING.md
├── SECURITY.md
├── NOTICE.md
└── LICENSE
```

주요 모듈:

| File | Responsibility |
| --- | --- |
| `src/index.ts` | Plugin registration and readiness gate. |
| `src/config.ts` | Config normalization and Coordinator MCP environment construction. |
| `src/coordinator-mcp-client.ts` | JSON-RPC/MCP client and required tool contract. |
| `src/command.ts` | `/gjc` parsing, help/status handling, and triage. |
| `src/state.ts` | Durable SQLite-backed task/question/approval state. |
| `src/deep-interview-bridge.ts` | deep-interview bridge state and transitions. |
| `src/ralplan-approval.ts` | ralplan approval capture and token handling. |
| `src/approval-execution.ts` | post-approval execution bridge. |
| `src/final-report.ts` | final report and recovery handling. |
| `src/observability.ts` | health/status/smoke observability. |
| `src/smoke.ts` | contract smoke and fake lifecycle smoke checks. |

## Configuration

플러그인은 기본적으로 disabled입니다. OpenClaw plugin entry configuration에서 활성화합니다.

```json
{
  "plugins": {
    "entries": {
      "gjc-discord": {
        "enabled": true,
        "repoAliases": {
          "commerce": "/absolute/path/to/commerce"
        },
        "coordinator": {
          "command": "gjc",
          "args": ["mcp-serve", "coordinator"],
          "profile": "openclaw-gjc-discord",
          "repo": "commerce",
          "allowedRoots": ["/absolute/path/to/commerce"],
          "mutationClasses": ["sessions", "questions", "reports"],
          "sessionCommand": "gjc",
          "artifactByteCap": 65536,
          "smokeTimeoutMs": 5000
        }
      }
    }
  }
}
```

플러그인은 이 설정을 Coordinator MCP 환경 변수로 변환합니다.

| Environment variable | Source |
| --- | --- |
| `GJC_COORDINATOR_MCP_WORKDIR_ROOTS` | `coordinator.allowedRoots` |
| `GJC_COORDINATOR_MCP_MUTATIONS` | `coordinator.mutationClasses` |
| `GJC_COORDINATOR_MCP_SESSION_COMMAND` | `coordinator.sessionCommand` |
| `GJC_COORDINATOR_MCP_PROFILE` | `coordinator.profile` |
| `GJC_COORDINATOR_MCP_REPO` | `coordinator.repo` |
| `GJC_COORDINATOR_MCP_STATE_ROOT` | `coordinator.stateRoot` |
| `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP` | `coordinator.artifactByteCap` |

## Install / load

이 repository는 OpenClaw plugin으로 load되는 것을 전제로 합니다. package publication flow가 확정되기 전까지는 OpenClaw local plugin flow를 사용하거나 OpenClaw plugins workspace에 checkout을 유지하세요.

일반적인 local development 위치:

```text
~/.openclaw/plugins/openclaw-gjc-discord
```

## Verification

repository root에서 plugin test suite를 실행합니다.

```bash
bun test
```

선택적 GJC Coordinator MCP smoke check:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

`doctor`는 현재 shell environment를 검사합니다. bare shell에서는 Coordinator MCP 환경 변수가 없어서 `ok:false`가 나올 수 있습니다. plugin runtime은 OpenClaw configuration에서 이 변수들을 주입합니다.

plugin-like configuration을 수동으로 시뮬레이션하려면:

```bash
GJC_COORDINATOR_MCP_WORKDIR_ROOTS="$PWD" \
GJC_COORDINATOR_MCP_MUTATIONS="sessions,questions,reports" \
GJC_COORDINATOR_MCP_SESSION_COMMAND="gjc" \
GJC_COORDINATOR_MCP_PROFILE="openclaw-gjc-discord" \
GJC_COORDINATOR_MCP_REPO="local" \
gjc coordinator doctor --json
```

## Test map

| Test | Coverage |
| --- | --- |
| `test/stage1-contract.test.ts` | Manifest/package contract. |
| `test/stage1-fake-lifecycle.test.ts` | Fake lifecycle readiness. |
| `test/stage2-command.test.ts` | `/gjc` parser, help/status, repo alias restrictions. |
| `test/stage3-state.test.ts` | Durable state schema and constraints. |
| `test/stage3-approval-token.test.ts` | Approval token stability. |
| `test/stage4-deep-interview-bridge.test.ts` | deep-interview bridge. |
| `test/stage5-ralplan-approval.test.ts` | ralplan approval flow. |
| `test/stage6-approval-execution.test.ts` | post-approval execution. |
| `test/stage7-final-report-recovery.test.ts` | final report and recovery behavior. |
| `test/stage8-observability.test.ts` | health/status/observability. |

## GJC update compatibility

GJC가 업데이트될 때마다 compatibility guide를 사용하세요.

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

Guide는 다음 항목을 다룹니다.

- Coordinator MCP tool list and input schema checks.
- mutation policy and environment variable checks.
- deep-interview / ralplan / ultragoal / team workflow compatibility.
- state/event/question contract compatibility.
- required smoke commands.
- stage test mapping.
- patch decision rules.
- update analysis report template.

## Development

```bash
bun install
bun test
```

작업한 영역에 가까운 stage test를 먼저 실행하세요.

```bash
bun test test/stage2-command.test.ts
bun test test/stage6-approval-execution.test.ts
```

PR 또는 publish 전에는 다음을 기록합니다.

- 실행한 focused test command,
- 전체 `bun test` 결과,
- 관련 `gjc coordinator check/tools/doctor --json` output,
- fresh GJC source clone 기준 compatibility 확인 여부.

## 함께 읽기

- [Gajae-Code](https://github.com/Yeachan-Heo/gajae-code) — upstream GJC project.
- [`docs/README.md`](docs/README.md) / [`docs/README.ko.md`](docs/README.ko.md) — documentation index.
- [`docs/codebase-overview.md`](docs/codebase-overview.md) / [`docs/codebase-overview.ko.md`](docs/codebase-overview.ko.md) — architecture-oriented repository map.
- [`docs/discord-integration.md`](docs/discord-integration.md) / [`docs/discord-integration.ko.md`](docs/discord-integration.ko.md) — Discord/OpenClaw integration guide.
- [`docs/external-control-readiness.md`](docs/external-control-readiness.md) / [`docs/external-control-readiness.ko.md`](docs/external-control-readiness.ko.md) — public surface readiness matrix.
- [`docs/environment-variables.md`](docs/environment-variables.md) / [`docs/environment-variables.ko.md`](docs/environment-variables.ko.md) — Coordinator MCP environment mapping.
- [`docs/gjc-update-compatibility-guide.md`](docs/gjc-update-compatibility-guide.md) / [`docs/gjc-update-compatibility-guide.ko.md`](docs/gjc-update-compatibility-guide.ko.md) — GJC update compatibility checklist.
- [`docs/tree.md`](docs/tree.md) / [`docs/tree.ko.md`](docs/tree.ko.md) — repository tree and file responsibilities.
- [`openclaw.plugin.json`](openclaw.plugin.json) — plugin manifest, tool contract, and config schema.

## Contributors

기여, compatibility report, Discord/OpenClaw integration validation을 환영합니다. [`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.ko.md`](CONTRIBUTING.ko.md)를 참고하세요.

## Inspirations and lineage

이 플러그인은 GJC Coordinator MCP와 GJC workflow model을 기반으로 하지만 GJC core 바깥에서 유지됩니다. 역사적 attribution과 boundary note는 [`NOTICE.md`](NOTICE.md) / [`NOTICE.ko.md`](NOTICE.ko.md)에 있습니다.

## License

Apache-2.0. [`LICENSE`](LICENSE)를 참고하세요.
