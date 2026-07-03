# Environment Variables

This document maps OpenClaw plugin configuration to the GJC Coordinator MCP environment variables used by this adapter.

Korean version: [`environment-variables.ko.md`](environment-variables.ko.md)

## Source of truth

Plugin configuration is normalized in `src/config.ts`. Coordinator MCP policy is defined upstream in GJC under:

```text
packages/coding-agent/src/coordinator-mcp/policy.ts
```

The plugin translates OpenClaw config into process env through `buildCoordinatorMcpEnv(...)` before starting Coordinator MCP.

## Mapping

| Environment variable | Plugin config | Required for | Notes |
| --- | --- | --- | --- |
| `GJC_COORDINATOR_MCP_WORKDIR_ROOTS` | `coordinator.allowedRoots` | Workdir and artifact path allowlist | Joined with the platform path delimiter. Empty roots make `doctor` fail. |
| `GJC_COORDINATOR_MCP_MUTATIONS` | `coordinator.mutationClasses` | Mutating Coordinator tools | Comma-separated classes such as `sessions,questions,reports`. |
| `GJC_COORDINATOR_MCP_SESSION_COMMAND` | `coordinator.sessionCommand` | Starting managed GJC sessions | Defaults to `coordinator.command` in plugin config. |
| `GJC_COORDINATOR_MCP_PROFILE` | `coordinator.profile` | State namespace | Defaults to `openclaw-gjc-discord`. |
| `GJC_COORDINATOR_MCP_REPO` | `coordinator.repo` | State namespace | Optional; should match the selected repo/alias scope when configured. |
| `GJC_COORDINATOR_MCP_STATE_ROOT` | `coordinator.stateRoot` | Coordinator state location | Optional; omitted values let GJC choose its default state root. |
| `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP` | `coordinator.artifactByteCap` | Artifact read bounding | Defaults to `65536` in plugin config. |

## OpenClaw config example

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

## Mutation classes

| Class | Enables |
| --- | --- |
| `sessions` | `gjc_coordinator_register_session`, `gjc_coordinator_start_session`, `gjc_coordinator_send_prompt`, `gjc_delegate_plan`, `gjc_delegate_execute`, `gjc_delegate_team` |
| `questions` | `gjc_coordinator_submit_question_answer` |
| `reports` | `gjc_coordinator_report_status` |

A configured mutation class is not enough by itself. Each mutating tool call must also pass `allow_mutation:true`.

## Doctor interpretation

`gjc coordinator doctor --json` reads the current shell environment. If you run it directly in a bare shell, it can return:

```json
{
  "ok": false,
  "checks": [
    { "id": "workdir_roots", "status": "fail" },
    { "id": "session_mutations", "status": "fail" },
    { "id": "session_command", "status": "warn" },
    { "id": "namespace", "status": "warn" }
  ]
}
```

That means the shell is not configured like the plugin runtime. It does not automatically mean GJC compatibility is broken.

Manual plugin-like smoke:

```bash
GJC_COORDINATOR_MCP_WORKDIR_ROOTS="$PWD" \
GJC_COORDINATOR_MCP_MUTATIONS="sessions,questions,reports" \
GJC_COORDINATOR_MCP_SESSION_COMMAND="gjc" \
GJC_COORDINATOR_MCP_PROFILE="openclaw-gjc-discord" \
GJC_COORDINATOR_MCP_REPO="local" \
gjc coordinator doctor --json
```

## Compatibility checks

After a GJC update, verify that upstream still reads the same variables and interprets them the same way. Follow [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md).
