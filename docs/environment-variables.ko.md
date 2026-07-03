# Environment Variables

이 문서는 OpenClaw plugin configuration이 이 adapter에서 사용하는 GJC Coordinator MCP environment variables로 어떻게 변환되는지 설명합니다.

English version: [`environment-variables.md`](environment-variables.md)

## Source of truth

Plugin configuration은 `src/config.ts`에서 normalize됩니다. Coordinator MCP policy는 upstream GJC의 다음 파일에 정의됩니다.

```text
packages/coding-agent/src/coordinator-mcp/policy.ts
```

Plugin은 Coordinator MCP를 시작하기 전에 `buildCoordinatorMcpEnv(...)`를 통해 OpenClaw config를 process env로 변환합니다.

## Mapping

| Environment variable | Plugin config | Required for | Notes |
| --- | --- | --- | --- |
| `GJC_COORDINATOR_MCP_WORKDIR_ROOTS` | `coordinator.allowedRoots` | Workdir and artifact path allowlist | Platform path delimiter로 join됩니다. Empty roots는 `doctor` fail 원인입니다. |
| `GJC_COORDINATOR_MCP_MUTATIONS` | `coordinator.mutationClasses` | Mutating Coordinator tools | `sessions,questions,reports` 같은 comma-separated classes. |
| `GJC_COORDINATOR_MCP_SESSION_COMMAND` | `coordinator.sessionCommand` | Managed GJC session 시작 | Plugin config에서는 `coordinator.command`를 default로 사용합니다. |
| `GJC_COORDINATOR_MCP_PROFILE` | `coordinator.profile` | State namespace | 기본값은 `openclaw-gjc-discord`. |
| `GJC_COORDINATOR_MCP_REPO` | `coordinator.repo` | State namespace | Optional; 설정 시 선택된 repo/alias scope와 맞추는 것이 좋습니다. |
| `GJC_COORDINATOR_MCP_STATE_ROOT` | `coordinator.stateRoot` | Coordinator state location | Optional; 없으면 GJC default state root를 사용합니다. |
| `GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP` | `coordinator.artifactByteCap` | Artifact read bounding | Plugin config 기본값은 `65536`. |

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

Configured mutation class만으로는 충분하지 않습니다. 각 mutating tool call은 `allow_mutation:true`도 전달해야 합니다.

## Doctor interpretation

`gjc coordinator doctor --json`은 현재 shell environment를 읽습니다. Bare shell에서 직접 실행하면 다음처럼 나올 수 있습니다.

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

이는 shell이 plugin runtime처럼 설정되어 있지 않다는 뜻입니다. 그 자체로 GJC compatibility가 깨졌다는 의미는 아닙니다.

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

GJC 업데이트 후 upstream이 같은 변수를 같은 의미로 읽는지 확인하세요. [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md)를 따릅니다.
