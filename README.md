# OpenClaw GJC Discord Coordinator

OpenClaw plugin that bridges Discord-facing workflows to GJC Coordinator MCP.

This repository is an integration adapter, not a fork of GJC core. It keeps Discord/OpenClaw specific command handling, safety checks, smoke tests, and GJC update compatibility guidance outside the GJC upstream repository.

## What it does

- Registers a reserved `/gjc` OpenClaw command surface for Discord usage.
- Routes complete requests toward GJC planning/execution workflows through Coordinator MCP.
- Sends vague or incomplete requests into a clarification-first flow instead of executing blindly.
- Enforces repo alias usage instead of accepting raw absolute paths from Discord input.
- Mirrors Coordinator MCP mutation safety with explicit `allow_mutation` and mutation class checks.
- Provides staged tests for contract, command parsing, durable state, approvals, execution, recovery, and observability.

## Package

```json
{
  "name": "@openclaw/gjc-discord",
  "version": "0.0.0-stage1"
}
```

The package is currently marked `private: true` to prevent accidental npm publication while the integration contract is still stage-based.

## Repository layout

```text
.
├── openclaw.plugin.json          # OpenClaw plugin manifest and config schema
├── src/                          # Plugin implementation
├── test/                         # Stage-based Bun tests
└── docs/
    └── gjc-update-compatibility-guide.md
```

Key modules:

- `src/index.ts`: plugin registration and readiness gate.
- `src/config.ts`: config normalization and Coordinator MCP environment construction.
- `src/coordinator-mcp-client.ts`: JSON-RPC/MCP client and required tool contract.
- `src/command.ts`: `/gjc` parsing, help/status handling, and triage.
- `src/state.ts`: durable SQLite-backed task/question/approval state.
- `src/deep-interview-bridge.ts`: deep-interview bridge.
- `src/ralplan-approval.ts`: ralplan approval bridge.
- `src/approval-execution.ts`: post-approval execution bridge.
- `src/final-report.ts`: final report and recovery handling.
- `src/observability.ts`: health/status/smoke observability.

## Configuration summary

The plugin is disabled by default. Enable it through the OpenClaw plugin entry configuration:

```json
{
  "plugins": {
    "entries": {
      "gjc-discord": {
        "enabled": true,
        "repoAliases": {
          "example": "/absolute/path/to/repo"
        },
        "coordinator": {
          "command": "gjc",
          "args": ["mcp-serve", "coordinator"],
          "profile": "openclaw-gjc-discord",
          "repo": "example",
          "allowedRoots": ["/absolute/path/to/repo"],
          "mutationClasses": ["sessions", "questions", "reports"],
          "sessionCommand": "gjc"
        }
      }
    }
  }
}
```

The plugin maps this configuration into Coordinator MCP environment variables such as:

- `GJC_COORDINATOR_MCP_WORKDIR_ROOTS`
- `GJC_COORDINATOR_MCP_MUTATIONS`
- `GJC_COORDINATOR_MCP_SESSION_COMMAND`
- `GJC_COORDINATOR_MCP_PROFILE`
- `GJC_COORDINATOR_MCP_REPO`
- `GJC_COORDINATOR_MCP_STATE_ROOT`
- `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP`

## Discord command shape

```text
/gjc repo:<alias> goal:"<goal>" acceptance:"<acceptance criteria>" scope:"<scope>"
```

Examples:

```text
/gjc help
/gjc status
/gjc repo:example goal:"Fix payment failure recovery" acceptance:"Relevant tests pass" scope:"payment flow only"
```

The `repo` field must be a configured alias. Raw absolute paths are rejected.

## Compatibility maintenance

Use the compatibility guide whenever GJC is updated:

```text
docs/gjc-update-compatibility-guide.md
```

The guide covers:

- Coordinator MCP tool list and input schema checks.
- mutation policy and environment variable checks.
- deep-interview / ralplan / ultragoal / team workflow compatibility.
- state/event/question contract compatibility.
- required smoke commands.
- stage test mapping.
- patch decision rules.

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

## License

Apache-2.0. See `LICENSE`.
