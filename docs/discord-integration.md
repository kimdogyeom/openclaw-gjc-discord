# Discord Integration Guide

This guide is for maintainers wiring Discord/OpenClaw usage to GJC through this plugin. It follows the upstream GJC external-controller guide shape, narrowed to the plugin's supported path.

Korean version: [`discord-integration.ko.md`](discord-integration.ko.md)

## Integration surface

Use this plugin when the controller is Discord-facing and OpenClaw is the plugin host:

```text
Discord user
  └─ OpenClaw command event
      └─ gjc-discord plugin
          ├─ validates repo alias and request fields
          ├─ records approval/question/execution state
          └─ calls GJC Coordinator MCP tools
              └─ GJC session / workflow
```

Do not scrape terminal scrollback to infer completion. Coordinator turn state, question records, approval records, and final report artifacts are the integration contract.

## Supported command paths

| Command | Meaning |
| --- | --- |
| `/gjc help` | Show usage and configured repo aliases. |
| `/gjc status` | Return plugin health/status summary. |
| `/gjc health` | Alias-like health/status request. |
| `/gjc repo:<alias> goal:"..." acceptance:"..." scope:"..."` | Submit a complete request for planning/execution routing. |

A complete request requires:

- configured `repo` alias,
- `goal`,
- `acceptance` / `acceptance_criteria` / `criteria`,
- `scope`.

Incomplete requests are treated as clarification-needed. They are not execution approval.

## Repo alias policy

Discord input must not contain raw absolute repository paths. Configure aliases in OpenClaw plugin config:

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

The alias must resolve inside the configured allowed roots. This keeps Discord-visible inputs stable while avoiding arbitrary filesystem access.

## Coordinator MCP process

The plugin starts or connects to Coordinator MCP using the configured command and args:

```json
{
  "coordinator": {
    "command": "gjc",
    "args": ["mcp-serve", "coordinator"]
  }
}
```

It injects Coordinator MCP environment variables from plugin config. See [`environment-variables.md`](environment-variables.md).

## Mutation policy

Mutating Coordinator MCP calls require both:

1. startup opt-in through configured mutation classes, and
2. per-call `allow_mutation:true`.

Mutation classes used by this plugin:

| Class | Used for |
| --- | --- |
| `sessions` | start/register session, send prompt, delegate workflow. |
| `questions` | submit structured question answers. |
| `reports` | write coordinator status/final report records. |

Missing either startup opt-in or per-call permission should fail closed.

## Workflow routing

| Input state | Plugin behavior |
| --- | --- |
| Missing required fields | Propose clarification/deep-interview style flow. |
| Complete request | Prepare ralplan-ready routing. |
| Approved ralplan | Continue into approved execution path. |
| Waiting for question | Link Discord answer to Coordinator question id. |
| Terminal turn | Recover final report/evidence and expose summary. |

## Smoke strategy

Use provider-independent smokes first:

```bash
bun test
gjc coordinator check --json
gjc coordinator tools --json
```

`gjc coordinator doctor --json` is useful only when the shell environment is configured like the plugin runtime. A bare shell can return `ok:false` because plugin-injected env vars are absent.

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

Discord notifications should include only sanitized public summaries:

- current phase,
- missing fields,
- approval required,
- question prompt/answer options when explicitly surfaced,
- terminal success/failure summary,
- safe evidence path references when intended.

Do not post raw prompts, hidden instructions, full transcripts, environment variables, local absolute paths, channel tokens, webhook URLs, provider keys, or unredacted artifact contents.

## Failure handling

| Failure | Expected handling |
| --- | --- |
| Unknown repo alias | Reject request and show configured aliases. |
| Raw absolute path in `repo` | Reject request. |
| Missing required fields | Return clarification-needed response. |
| Missing Coordinator tool | Fail readiness/contract smoke. |
| Mutation class disabled | Fail mutating call before remote execution. |
| `allow_mutation:true` missing | Fail mutating call before remote execution. |
| Doctor `ok:false` in bare shell | Treat as environment diagnosis, not compatibility failure by itself. |

## Compatibility updates

When GJC changes, follow [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md) before claiming the Discord integration is still safe.
