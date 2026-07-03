# Notices

Korean version: [`NOTICE.ko.md`](NOTICE.ko.md)

OpenClaw GJC Discord Coordinator is an independent integration adapter for Discord/OpenClaw usage of GJC Coordinator MCP.

## Project boundary

This repository is not GJC core, not a fork of GJC, and not a replacement for the `gjc` CLI. It depends on the public behavior of GJC Coordinator MCP and keeps Discord/OpenClaw specific command handling, approval state, and compatibility checks in a separate repository.

## Upstream projects

- Gajae-Code / `gjc`: https://github.com/Yeachan-Heo/gajae-code
- OpenClaw plugin runtime: loaded through the user's OpenClaw installation

## Compatibility policy

GJC Coordinator MCP compatibility should be checked after every GJC update using:

```text
docs/gjc-update-compatibility-guide.md
docs/gjc-update-compatibility-guide.ko.md
```

A passing plugin test suite does not by itself prove compatibility with a newly updated GJC runtime. The Coordinator MCP tool list, tool schemas, mutation policy, environment variables, workflow routing, and state/event shapes must remain compatible.
