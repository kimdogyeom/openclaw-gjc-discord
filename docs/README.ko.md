# 문서

이 디렉토리는 Gajae-Code 문서 구성을 이 작은 플러그인에 맞게 모방합니다. architecture overview, external-controller integration, readiness classification, environment variables, repository tree, update compatibility 문서를 포함합니다.

English version: [`README.md`](README.md)

## 먼저 읽기

| 문서 | 목적 |
| --- | --- |
| [`codebase-overview.md`](codebase-overview.md) / [`codebase-overview.ko.md`](codebase-overview.ko.md) | 플러그인 repository architecture map. |
| [`discord-integration.md`](discord-integration.md) / [`discord-integration.ko.md`](discord-integration.ko.md) | Discord/OpenClaw controller를 위한 실전 integration guide. |
| [`external-control-readiness.md`](external-control-readiness.md) / [`external-control-readiness.ko.md`](external-control-readiness.ko.md) | 플러그인의 public integration surface readiness matrix. |
| [`environment-variables.md`](environment-variables.md) / [`environment-variables.ko.md`](environment-variables.ko.md) | plugin config에서 생성되는 Coordinator MCP environment variables. |
| [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md) / [`gjc-update-compatibility-guide.ko.md`](gjc-update-compatibility-guide.ko.md) | GJC 업데이트 후 compatibility validation checklist. |
| [`tree.md`](tree.md) / [`tree.ko.md`](tree.ko.md) | repository tree와 file responsibilities. |

## GJC 문서와의 관계

이 디렉토리는 upstream GJC docs의 형태를 따르되, 이 플러그인에 필요한 범위만 유지합니다. GJC는 coding-agent runtime과 Coordinator MCP implementation을 소유하고, 이 플러그인은 그 runtime을 Discord/OpenClaw에서 안전하게 사용하는 adapter contract를 소유합니다.
