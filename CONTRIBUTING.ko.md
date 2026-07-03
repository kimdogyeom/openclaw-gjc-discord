# OpenClaw GJC Discord Coordinator 기여 가이드

English version: [`CONTRIBUTING.md`](CONTRIBUTING.md)

기여해 주셔서 감사합니다. 이 repository는 작고 integration 중심으로 유지됩니다. 변경은 Discord/OpenClaw adapter가 GJC Coordinator MCP와 호환되도록 유지하면서 approval boundary와 mutation safety boundary를 보존해야 합니다.

## Branch policy

별도의 development branch가 만들어지기 전까지 pull request는 `main`을 대상으로 열어 주세요.

## Local setup

이 repository는 Bun을 사용합니다.

```bash
bun install
bun test
```

현재 package에는 runtime npm dependency가 없습니다. 대부분의 변경은 `test/` 아래 stage test로 검증되어야 합니다.

## Focused tests

PR을 열기 전에 변경을 커버하는 가장 작은 test command를 먼저 실행하세요.

예시:

```bash
bun test test/stage1-contract.test.ts
bun test test/stage2-command.test.ts
bun test test/stage6-approval-execution.test.ts
bun test
```

shared config, Coordinator MCP client behavior, durable state, approval execution, observability를 변경했다면 full `bun test`를 실행하세요.

## GJC compatibility checks

GJC 업데이트와 관련된 변경이면 다음 문서를 따릅니다.

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

최소한 다음을 기록하세요.

- 확인한 GJC source commit 또는 version.
- `gjc coordinator check --json` 결과.
- `gjc coordinator tools --json` 결과.
- `REQUIRED_COORDINATOR_TOOLS`, `openclaw.plugin.json`의 `contracts.tools`, upstream `COORDINATOR_MCP_TOOL_NAMES`가 여전히 일치하는지.
- `doctor --json` 환경 실패가 bare-shell에서 기대되는 실패인지, plugin-runtime configuration 문제인지.

## Safety boundaries

명확한 compatibility note와 test 없이 아래 경계를 약화하지 마세요.

- Discord 입력의 raw absolute path는 계속 거부되어야 하며 configured repo alias를 사용해야 합니다.
- Mutating Coordinator MCP call은 explicit `allow_mutation:true`를 요구해야 합니다.
- Mutation class는 명시적이어야 합니다: `sessions`, `questions`, `reports`.
- 불완전한 요청을 execution approval로 취급하면 안 됩니다.
- ralplan approval과 post-approval execution은 별도 phase로 유지되어야 합니다.

## PR checklist

- PR description이 무엇을 왜 바꿨는지 설명합니다.
- 관련 focused test가 기록되어 있습니다.
- shared behavior를 바꿨다면 full `bun test` 결과가 기록되어 있습니다.
- Coordinator MCP 또는 workflow contract를 바꿨다면 GJC compatibility evidence가 기록되어 있습니다.
- user-facing command/help/config 변경은 `README.md`와 관련 test를 업데이트합니다.
