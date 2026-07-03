# Documentation

This directory mirrors the documentation shape used by Gajae-Code where it is useful for this smaller plugin: architecture overview, external-controller integration, readiness classification, environment variables, repository tree, and update compatibility.

Korean version: [`README.ko.md`](README.ko.md)

## Start here

| Document | Purpose |
| --- | --- |
| [`codebase-overview.md`](codebase-overview.md) | Architecture-oriented map of the plugin repository. |
| [`discord-integration.md`](discord-integration.md) | Practical guide for Discord/OpenClaw controllers using this plugin. |
| [`external-control-readiness.md`](external-control-readiness.md) | Readiness matrix for the plugin's public integration surfaces. |
| [`environment-variables.md`](environment-variables.md) | Coordinator MCP environment variables built from plugin config. |
| [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md) | Checklist for validating the plugin after GJC updates. |
| [`tree.md`](tree.md) | Repository tree and file responsibilities. |

## Korean documents

| English | Korean |
| --- | --- |
| [`README.md`](README.md) | [`README.ko.md`](README.ko.md) |
| [`codebase-overview.md`](codebase-overview.md) | [`codebase-overview.ko.md`](codebase-overview.ko.md) |
| [`discord-integration.md`](discord-integration.md) | [`discord-integration.ko.md`](discord-integration.ko.md) |
| [`external-control-readiness.md`](external-control-readiness.md) | [`external-control-readiness.ko.md`](external-control-readiness.ko.md) |
| [`environment-variables.md`](environment-variables.md) | [`environment-variables.ko.md`](environment-variables.ko.md) |
| [`gjc-update-compatibility-guide.md`](gjc-update-compatibility-guide.md) | [`gjc-update-compatibility-guide.ko.md`](gjc-update-compatibility-guide.ko.md) |
| [`tree.md`](tree.md) | [`tree.ko.md`](tree.ko.md) |

## Relationship to GJC docs

This directory intentionally follows the same style as the upstream GJC docs without copying unrelated product internals. GJC owns the coding-agent runtime and Coordinator MCP implementation; this plugin owns the Discord/OpenClaw adapter contract around that runtime.
