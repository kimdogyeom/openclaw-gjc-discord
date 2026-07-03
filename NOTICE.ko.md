# Notices

English version: [`NOTICE.md`](NOTICE.md)

OpenClaw GJC Discord Coordinator는 Discord/OpenClaw에서 GJC Coordinator MCP를 사용하기 위한 독립 integration adapter입니다.

## Project boundary

이 repository는 GJC core가 아니며, GJC fork도 아니고, `gjc` CLI의 대체물도 아닙니다. 이 프로젝트는 GJC Coordinator MCP의 public behavior에 의존하며 Discord/OpenClaw specific command handling, approval state, compatibility check를 별도 repository에서 유지합니다.

## Upstream projects

- Gajae-Code / `gjc`: https://github.com/Yeachan-Heo/gajae-code
- OpenClaw plugin runtime: 사용자의 OpenClaw installation을 통해 load됨

## Compatibility policy

GJC Coordinator MCP compatibility는 GJC 업데이트마다 다음 문서로 확인해야 합니다.

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

plugin test suite가 통과했다는 사실만으로 새 GJC runtime과의 compatibility가 증명되지는 않습니다. Coordinator MCP tool list, tool schema, mutation policy, environment variable, workflow routing, state/event shape가 모두 호환되어야 합니다.
