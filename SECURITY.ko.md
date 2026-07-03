# Security Policy

English version: [`SECURITY.md`](SECURITY.md)

## Supported versions

이 프로젝트는 현재 stage 기반입니다. tagged release policy가 생기기 전까지는 최신 `main` branch 상태만 security fix 대상으로 지원합니다.

## Reporting a vulnerability

보안 취약점은 public issue로 열지 마세요.

GitHub private vulnerability reporting을 사용하거나 repository maintainer에게 직접 연락하세요.

신고 시 다음 정보를 포함하세요.

- 영향을 받는 commit 또는 version,
- 재현 단계,
- expected vs actual behavior,
- 문제가 Discord input, OpenClaw configuration, GJC Coordinator MCP access 중 무엇을 필요로 하는지,
- secret을 제거한 관련 log.

## Security-sensitive areas

다음 영역은 security-sensitive로 취급합니다.

- repo alias와 allowed-root validation,
- Coordinator MCP mutation gating,
- approval token generation and verification,
- question answer submission,
- final report artifact reading,
- Coordinator MCP process에 주입되는 environment variable construction.

## Response

보안 신고는 best-effort로 처리됩니다. Security fix에는 focused test가 포함되어야 하며, 관련이 있다면 GJC Coordinator MCP behavior compatibility note도 포함해야 합니다.
