# Security Policy

Korean version: [`SECURITY.ko.md`](SECURITY.ko.md)

## Supported versions

This project is currently stage-based. Only the latest `main` branch state is supported for security fixes until a tagged release policy exists.

## Reporting a vulnerability

Do not open a public issue for security vulnerabilities.

Report privately through GitHub's private vulnerability reporting or contact the repository maintainer directly.

Include:

- affected commit or version,
- steps to reproduce,
- expected vs actual behavior,
- whether the issue requires Discord input, OpenClaw configuration, or GJC Coordinator MCP access,
- any relevant logs with secrets redacted.

## Security-sensitive areas

Treat these areas as security-sensitive:

- repo alias and allowed-root validation,
- Coordinator MCP mutation gating,
- approval token generation and verification,
- question answer submission,
- final report artifact reading,
- environment variable construction for the Coordinator MCP process.

## Response

Reports are handled on a best-effort basis. Security fixes should include focused tests and, when relevant, a compatibility note for GJC Coordinator MCP behavior.
