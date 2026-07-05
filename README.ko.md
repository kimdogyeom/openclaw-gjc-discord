<h1 align="center">OpenClaw GJC Discord Plugin</h1>

<p align="center">
  <strong>이 repo는 GJC 자체가 아니라, OpenClaw Discord에서 GJC를 쓰기 위한 플러그인입니다.</strong><br />
  Discord-facing <code>/gjc</code> 요청을 GJC Coordinator MCP로 전달하는 default-disabled OpenClaw plugin adapter입니다.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Apache-2.0 license" src="https://img.shields.io/badge/license-Apache--2.0-green?style=flat-square"></a>
  <a href="https://github.com/kimdogyeom/openclaw-gjc-discord/actions/workflows/test.yml"><img alt="test workflow" src="https://img.shields.io/github/actions/workflow/status/kimdogyeom/openclaw-gjc-discord/test.yml?branch=main&style=flat-square&label=test"></a>
  <img alt="stage" src="https://img.shields.io/badge/status-stage1-orange?style=flat-square">
  <img alt="runtime" src="https://img.shields.io/badge/runtime-Bun-black?style=flat-square&logo=bun">
</p>

English version: [`README.md`](README.md)

> 이 repository는 OpenClaw Discord integration plugin입니다. GJC core도 아니고, GJC fork도 아니며, standalone Discord bot도 아니고, `gjc` CLI의 대체물도 아닙니다.

## 이 repository는 무엇인가요?

`openclaw-gjc-discord`는 OpenClaw Discord 환경에서 안전한 `/gjc` command surface를 노출하고, 그 명령을 GJC Coordinator MCP에 연결하도록 돕습니다.

```text
Discord
  -> OpenClaw Discord integration / command event
  -> this OpenClaw plugin
  -> GJC Coordinator MCP
  -> installed GJC runtime/session
```

Coding-agent runtime, workflow, tool, `.gjc` artifact, Coordinator MCP server, 실제 session execution은 여전히 GJC가 소유합니다. 이 repository는 OpenClaw/Discord input 주변 adapter layer만 소유합니다.

## 이 repository가 아닌 것

| 아님 | 대신 사용할 것 |
| --- | --- |
| GJC source repository | [`Yeachan-Heo/gajae-code`](https://github.com/Yeachan-Heo/gajae-code) |
| GJC fork 또는 patchset | GJC는 별도로 install/update합니다. |
| Standalone Discord bot | OpenClaw와 OpenClaw Discord integration을 통해 load합니다. |
| General MCP server | GJC Coordinator MCP를 시작/호출할 뿐 GJC 자체를 구현하지 않습니다. |
| Execution approval bypass | repo alias, mutation, approval boundary를 보존합니다. |

## Adapter responsibilities

이 plugin은 의도적으로 좁은 범위를 가집니다. 이 repo가 소유하는 것은 다음입니다.

- OpenClaw plugin manifest와 configuration schema.
- OpenClaw용 Discord-facing `/gjc` command parsing.
- Discord user가 raw absolute path를 넘기지 못하게 하는 repo alias validation.
- OpenClaw config -> `GJC_COORDINATOR_MCP_*` environment mapping.
- Coordinator MCP client-side tool/root/mutation checks.
- readiness와 contract smoke checks.
- question, approval, execution handoff, final-report recovery를 위한 plugin-side durable state helpers.
- GJC update 이후 이 plugin을 검사하기 위한 compatibility documentation.

이 repo는 GJC, Discord credentials, provider credentials, OpenClaw host runtime을 bundle하지 않습니다.

## Current stage

Package는 accidental npm publication을 막기 위해 `0.0.0-stage1` 및 `private: true`로 표시되어 있습니다. GitHub 공개와 local OpenClaw plugin loading에는 적합하지만, package distribution은 아직 확정하지 않았습니다.

## Command surface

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

Complete request에 필요한 필드:

| Field | Meaning |
| --- | --- |
| `repo` | Configured repo alias. Raw absolute path는 거부됩니다. |
| `goal` | GJC로 보낼 user-facing objective. |
| `acceptance` / `acceptance_criteria` / `criteria` | 관측 가능한 완료 조건. |
| `scope` | 요청의 bounded work area. |

Incomplete request는 execution approval로 취급하지 않고 clarification-needed로 triage합니다.

## Package

```json
{
  "name": "@openclaw/gjc-discord",
  "version": "0.0.0-stage1",
  "private": true,
  "license": "Apache-2.0"
}
```

## Repository layout

```text
.
├── openclaw.plugin.json          # OpenClaw plugin manifest and config schema
├── src/                          # Plugin adapter implementation
├── test/                         # Stage-based Bun tests
├── docs/                         # Compatibility and maintenance docs
├── .github/workflows/test.yml     # GitHub Actions test workflow
├── CONTRIBUTING.md
├── SECURITY.md
├── NOTICE.md
└── LICENSE
```

Key modules:

| File | Responsibility |
| --- | --- |
| `src/index.ts` | OpenClaw plugin registration and readiness gate. |
| `src/config.ts` | Config normalization and Coordinator MCP environment construction. |
| `src/coordinator-mcp-client.ts` | JSON-RPC/MCP client and required tool contract. |
| `src/command.ts` | `/gjc` parsing, help/status handling, and triage. |
| `src/state.ts` | Durable SQLite-backed plugin state. |
| `src/deep-interview-bridge.ts` | Plugin-side clarification/deep-interview bridge records. |
| `src/ralplan-approval.ts` | Plugin-side ralplan approval capture and token handling. |
| `src/approval-execution.ts` | Plugin-side post-approval execution handoff. |
| `src/final-report.ts` | Final report/evidence recovery helper. |
| `src/observability.ts` | Health/status/smoke observability. |
| `src/smoke.ts` | Contract smoke and fake lifecycle smoke checks. |

## Configuration

Plugin은 기본적으로 disabled입니다. OpenClaw plugin entry configuration에서 활성화합니다.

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

Plugin은 이 설정을 Coordinator MCP environment variables로 변환합니다.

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

이 repository는 OpenClaw plugin으로 load되는 것을 전제로 합니다. Package publication flow가 확정되기 전까지는 OpenClaw plugins workspace에 checkout을 유지하거나 OpenClaw local plugin flow를 사용하세요.

일반적인 local development 위치:

```text
~/.openclaw/plugins/openclaw-gjc-discord
```

## Verification

Repository root에서 plugin test suite를 실행합니다.

```bash
bun test
```

Optional GJC Coordinator MCP smoke checks:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

`doctor`는 현재 shell environment를 검사합니다. Bare shell에서는 Coordinator MCP environment variables가 없어서 `ok:false`가 나올 수 있습니다. Plugin runtime은 OpenClaw configuration에서 이 값을 주입합니다.

Configured plugin environment를 수동으로 시뮬레이션하려면:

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
| `test/stage4-deep-interview-bridge.test.ts` | deep-interview bridge records. |
| `test/stage5-ralplan-approval.test.ts` | ralplan approval records. |
| `test/stage6-approval-execution.test.ts` | post-approval execution handoff. |
| `test/stage7-final-report-recovery.test.ts` | final report recovery behavior. |
| `test/stage8-observability.test.ts` | health/status/observability. |

## GJC update compatibility

GJC가 업데이트될 때마다 compatibility guide를 사용하세요.

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

Guide는 Coordinator MCP tool/schema check, mutation policy, workflow compatibility, state/event compatibility, smoke commands, stage tests, patch rules, update analysis template을 다룹니다.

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

이 plugin은 GJC core 바깥에서 GJC Coordinator MCP를 사용하도록 만든 adapter입니다. 역사적 attribution과 boundary note는 [`NOTICE.md`](NOTICE.md) / [`NOTICE.ko.md`](NOTICE.ko.md)에 있습니다.

## License

Apache-2.0. [`LICENSE`](LICENSE)를 참고하세요.
