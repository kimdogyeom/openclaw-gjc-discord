# Discord Integration Guide

이 문서는 Discord/OpenClaw 사용을 이 플러그인을 통해 GJC로 연결하는 maintainer를 위한 guide입니다. upstream GJC external-controller guide 형태를 따르되, 이 플러그인이 지원하는 경로로 범위를 좁혔습니다.

English version: [`discord-integration.md`](discord-integration.md)

## Integration surface

Controller가 Discord-facing이고 OpenClaw가 plugin host일 때 이 플러그인을 사용합니다.

```text
Discord user
  └─ OpenClaw command event
      └─ gjc-discord plugin
          ├─ validates repo alias and request fields
          ├─ records approval/question/execution state
          └─ calls GJC Coordinator MCP tools
              └─ GJC session / workflow
```

Terminal scrollback을 scraping해서 completion을 추론하지 마세요. Coordinator turn state, question record, approval record, final report artifact가 integration contract입니다.

## Supported command paths

| Command | Meaning |
| --- | --- |
| `/gjc help` | usage와 configured repo aliases 표시. |
| `/gjc status` | plugin health/status summary 반환. |
| `/gjc health` | health/status request. |
| `/gjc repo:<alias> goal:"..." acceptance:"..." scope:"..."` | complete request를 planning/execution routing으로 제출. |

Complete request에는 다음이 필요합니다.

- configured `repo` alias,
- `goal`,
- `acceptance` / `acceptance_criteria` / `criteria`,
- `scope`.

Incomplete request는 clarification-needed로 취급합니다. Execution approval이 아닙니다.

## Repo alias policy

Discord input은 raw absolute repository path를 포함하면 안 됩니다. OpenClaw plugin config에서 alias를 설정하세요.

```json
{
  "repoAliases": {
    "commerce": "/absolute/path/to/commerce"
  },
  "coordinator": {
    "allowedRoots": ["/absolute/path/to/commerce"]
  }
}
```

Alias는 configured allowed roots 내부로 resolve되어야 합니다. 이렇게 하면 Discord-visible input은 안정적으로 유지하면서 arbitrary filesystem access를 피할 수 있습니다.

## Coordinator MCP process

Plugin은 configured command와 args를 사용해 Coordinator MCP를 시작하거나 연결합니다.

```json
{
  "coordinator": {
    "command": "gjc",
    "args": ["mcp-serve", "coordinator"]
  }
}
```

Plugin은 plugin config에서 Coordinator MCP environment variables를 주입합니다. [`environment-variables.md`](environment-variables.md)를 참고하세요.

## Mutation policy

Mutating Coordinator MCP call은 두 가지를 모두 요구합니다.

1. configured mutation class를 통한 startup opt-in,
2. per-call `allow_mutation:true`.

이 plugin이 사용하는 mutation class:

| Class | Used for |
| --- | --- |
| `sessions` | start/register session, send prompt, delegate workflow. |
| `questions` | structured question answer 제출. |
| `reports` | coordinator status/final report record 작성. |

Startup opt-in 또는 per-call permission이 빠지면 fail closed해야 합니다.

## Workflow routing

| Input state | Plugin behavior |
| --- | --- |
| Required field 누락 | clarification/deep-interview style flow 제안. |
| Complete request | ralplan-ready routing 준비. |
| Approved ralplan | approved execution path로 진행. |
| Waiting for question | Discord answer를 Coordinator question id에 연결. |
| Terminal turn | final report/evidence 복구 및 summary 노출. |

## Smoke strategy

Provider-independent smoke를 먼저 사용합니다.

```bash
bun test
gjc coordinator check --json
gjc coordinator tools --json
```

`gjc coordinator doctor --json`은 shell environment가 plugin runtime처럼 설정되어 있을 때 유용합니다. bare shell에서는 plugin-injected env vars가 없어서 `ok:false`가 나올 수 있습니다.

Plugin-like manual smoke:

```bash
GJC_COORDINATOR_MCP_WORKDIR_ROOTS="$PWD" \
GJC_COORDINATOR_MCP_MUTATIONS="sessions,questions,reports" \
GJC_COORDINATOR_MCP_SESSION_COMMAND="gjc" \
GJC_COORDINATOR_MCP_PROFILE="openclaw-gjc-discord" \
GJC_COORDINATOR_MCP_REPO="local" \
gjc coordinator doctor --json
```

## Public-safe notifications

Discord notification에는 sanitized public summary만 포함해야 합니다.

- current phase,
- missing fields,
- approval required,
- 명시적으로 surface된 question prompt/answer options,
- terminal success/failure summary,
- 의도된 safe evidence path references.

Raw prompt, hidden instruction, full transcript, environment variables, local absolute path, channel token, webhook URL, provider key, unredacted artifact contents는 게시하지 마세요.

## Failure handling

| Failure | Expected handling |
| --- | --- |
| Unknown repo alias | request reject 후 configured aliases 표시. |
| `repo`에 raw absolute path 입력 | request reject. |
| Required field 누락 | clarification-needed response 반환. |
| Missing Coordinator tool | readiness/contract smoke fail. |
| Mutation class disabled | remote execution 전에 mutating call fail. |
| `allow_mutation:true` 누락 | remote execution 전에 mutating call fail. |
| bare shell에서 Doctor `ok:false` | 그 자체로 compatibility failure가 아니라 environment diagnosis로 취급. |

## Compatibility updates

GJC가 변경되면 Discord integration이 여전히 안전하다고 말하기 전에 [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md)를 따르세요.
