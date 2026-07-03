# Repository Tree

This file gives a compact map of the repository. It mirrors the upstream GJC `docs/tree.md` idea at plugin scale.

Korean version: [`tree.ko.md`](tree.ko.md)

```text
.
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/
│       └── test.yml
├── docs/
│   ├── README.md
│   ├── README.ko.md
│   ├── codebase-overview.md
│   ├── codebase-overview.ko.md
│   ├── discord-integration.md
│   ├── discord-integration.ko.md
│   ├── environment-variables.md
│   ├── environment-variables.ko.md
│   ├── external-control-readiness.md
│   ├── external-control-readiness.ko.md
│   ├── gjc-update-compatibility-guide.md
│   ├── gjc-update-compatibility-guide.ko.md
│   ├── tree.md
│   └── tree.ko.md
├── src/
│   ├── approval-execution.ts
│   ├── approval-token.ts
│   ├── command.ts
│   ├── config.ts
│   ├── coordinator-mcp-client.ts
│   ├── deep-interview-bridge.ts
│   ├── final-report.ts
│   ├── index.ts
│   ├── observability.ts
│   ├── ralplan-approval.ts
│   ├── smoke.ts
│   └── state.ts
├── test/
│   ├── fixtures.ts
│   ├── stage1-contract.test.ts
│   ├── stage1-fake-lifecycle.test.ts
│   ├── stage2-command.test.ts
│   ├── stage3-approval-token.test.ts
│   ├── stage3-state.test.ts
│   ├── stage4-deep-interview-bridge.test.ts
│   ├── stage5-ralplan-approval.test.ts
│   ├── stage6-approval-execution.test.ts
│   ├── stage7-final-report-recovery.test.ts
│   └── stage8-observability.test.ts
├── CONTRIBUTING.md
├── CONTRIBUTING.ko.md
├── LICENSE
├── NOTICE.md
├── NOTICE.ko.md
├── README.md
├── README.ko.md
├── SECURITY.md
├── SECURITY.ko.md
├── openclaw.plugin.json
└── package.json
```

## High-level ownership

| Path | Purpose |
| --- | --- |
| `.github/` | GitHub PR and CI workflow metadata. |
| `docs/` | Architecture, integration, readiness, environment, and compatibility docs. |
| `src/` | Runtime plugin implementation. |
| `test/` | Provider-independent Bun tests grouped by stage. |
| `openclaw.plugin.json` | OpenClaw plugin manifest, config schema, and declared Coordinator tools. |
| `package.json` | Package metadata, exports, and test scripts. |

## Generated or local-only paths

These paths should stay out of git:

```text
node_modules/
.bun/
coverage/
dist/
build/
.gjc/
*.sqlite
*.sqlite3
.env
.env.*
```

## Docs maintenance

When adding a new top-level doc, update both:

- `docs/README.md`
- `docs/README.ko.md`

When changing command/config behavior, update the root README pair and relevant compatibility docs as well.
