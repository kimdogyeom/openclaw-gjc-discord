<h1 align="center">OpenClaw GJC Discord Coordinator</h1>

<p align="center">
  <strong>Bring GJC's reviewed workflow loop to Discord.</strong><br />
  An OpenClaw plugin that bridges Discord-facing commands to GJC Coordinator MCP.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Apache-2.0 license" src="https://img.shields.io/badge/license-Apache--2.0-green?style=flat-square"></a>
  <a href="https://github.com/Yeachan-Heo/openclaw-gjc-discord/actions/workflows/test.yml"><img alt="test workflow" src="https://img.shields.io/github/actions/workflow/status/Yeachan-Heo/openclaw-gjc-discord/test.yml?branch=main&style=flat-square&label=test"></a>
  <img alt="stage" src="https://img.shields.io/badge/status-stage1-orange?style=flat-square">
  <img alt="runtime" src="https://img.shields.io/badge/runtime-Bun-black?style=flat-square&logo=bun">
</p>

<p align="center">
  <a href="README.ko.md">한국어</a>
</p>

> This plugin is experimental and intentionally maintained outside the GJC core repository. Verify GJC Coordinator MCP compatibility after every GJC update before relying on it for important Discord-driven workflows.

## What is this?

`openclaw-gjc-discord` is an integration adapter between three surfaces:

```text
Discord -> OpenClaw plugin command -> GJC Coordinator MCP -> GJC workflow session
```

It is not a fork of [Gajae-Code](https://github.com/Yeachan-Heo/gajae-code) and it does not patch GJC core. The repository owns the Discord/OpenClaw side of the bridge: command parsing, repo alias safety, readiness checks, durable approval state, staged tests, and update compatibility documentation.

## Why it exists

GJC (`gjc`) already provides a focused workflow surface:

```text
deep-interview -> ralplan -> ultragoal
                         └─ team when coordinated tmux workers help
```

Discord is a convenient place for humans to submit goals, answer clarification questions, approve plans, and receive final reports. This plugin keeps that integration explicit and reviewable instead of relying on terminal scrollback scraping or ad-hoc bot behavior.

## Core capabilities

- **Reserved `/gjc` command surface** for Discord-facing OpenClaw usage.
- **Repo alias gate** so Discord users select configured repositories without passing raw absolute paths.
- **Clarification-first routing** for incomplete requests instead of unsafe autonomous execution.
- **Coordinator MCP contract checks** for required GJC tools and JSON-RPC transport behavior.
- **Mutation safety mirror** for `sessions`, `questions`, and `reports` mutation classes.
- **Approval-aware state** for ralplan approval, post-approval execution, question links, and final report recovery.
- **Observability surface** for disabled/enabled health, source-gate state, and smoke results.
- **Compatibility guide** for checking whether a new GJC update is still safe for the plugin.

## Command surface

```text
/gjc help
/gjc status
/gjc health
/gjc repo:<alias> goal:"<goal>" acceptance:"<acceptance criteria>" scope:"<scope>"
```

Example:

```text
/gjc repo:commerce goal:"Fix payment failure recovery" acceptance:"Relevant tests pass" scope:"payment flow only"
```

Required fields for a complete request:

| Field | Meaning |
| --- | --- |
| `repo` | Configured repo alias. Raw absolute paths are rejected. |
| `goal` | User-facing objective to send toward GJC. |
| `acceptance` / `acceptance_criteria` / `criteria` | Observable done condition. |
| `scope` | Bounded work area for the request. |

Incomplete requests are triaged as clarification-needed instead of being treated as execution approval.

## Workflow bridge

| Plugin area | GJC surface | Purpose |
| --- | --- | --- |
| command triage | `deep-interview` / `ralplan` policy boundary | Decide whether the request is complete enough to plan. |
| ralplan approval | `/skill:ralplan` output and approval gate | Preserve explicit approval before execution. |
| approval execution | `gjc_delegate_execute` / `gjc_delegate_team` | Send approved work to the selected execution route. |
| final report recovery | Coordinator turn/session state | Recover final report evidence when a session completes or fails. |
| observability | Coordinator status/smoke checks | Expose safe health summaries to OpenClaw/Discord. |

## Package

```json
{
  "name": "@openclaw/gjc-discord",
  "version": "0.0.0-stage1",
  "private": true,
  "license": "Apache-2.0"
}
```

The package is currently private to prevent accidental npm publication while the OpenClaw/GJC integration contract is still stage-based.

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

Key modules:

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

The plugin is disabled by default. Enable it through the OpenClaw plugin entry configuration:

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

The plugin maps this configuration into Coordinator MCP environment variables:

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

This repository is intended to be loaded as an OpenClaw plugin. Until a package publication flow is finalized, use the local plugin flow for your OpenClaw installation or keep the checkout in the OpenClaw plugins workspace.

Typical local development location:

```text
~/.openclaw/plugins/openclaw-gjc-discord
```

## Verification

Run the plugin test suite from the repository root:

```bash
bun test
```

Optional GJC Coordinator MCP smoke checks:

```bash
gjc coordinator check --json
gjc coordinator tools --json
gjc coordinator doctor --json
```

`doctor` checks the current shell environment. A bare shell may return `ok:false` when Coordinator MCP environment variables are not set; plugin runtime injects those variables from OpenClaw configuration.

To simulate a configured plugin environment manually:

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

Use the compatibility guide whenever GJC is updated:

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

The guide covers:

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

For focused work, run the stage test closest to the changed behavior:

```bash
bun test test/stage2-command.test.ts
bun test test/stage6-approval-execution.test.ts
```

Before publishing or opening a pull request, record:

- the focused test command used,
- full `bun test` result,
- any relevant `gjc coordinator check/tools/doctor --json` output,
- whether GJC compatibility was checked against a fresh GJC source clone.

## Good to read together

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

Contributions, compatibility reports, and Discord/OpenClaw integration validation are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.ko.md`](CONTRIBUTING.ko.md).

## Inspirations and lineage

This plugin is built around GJC Coordinator MCP and the GJC workflow model while staying outside GJC core. Historical attribution and boundary notes are kept in [`NOTICE.md`](NOTICE.md) / [`NOTICE.ko.md`](NOTICE.ko.md).

## License

Apache-2.0. See [`LICENSE`](LICENSE).
