import { describe, expect, test } from "bun:test";
import { REQUIRED_COORDINATOR_TOOLS } from "../src/coordinator-mcp-client";
import {
  assertConnectorReadyForRuntimeRequest,
  runContractSmoke,
} from "../src/smoke";
import { buildCoordinatorMcpEnv, resolveGjcDiscordConfig } from "../src/config";
import { createEnabledConfigInput, FakeSmokeClient } from "./fixtures";
import { selectGjcDiscordContractSmokeRoot } from "../src/index";

const PASSING_SMOKE = { ok: true, errors: [] };

describe("Stage 1 coordinator contract smoke", () => {
  test("succeeds with initialized fake client, required tools, allowed root, and mutation guards", async () => {
    const result = await runContractSmoke({
      configInput: createEnabledConfigInput(),
      client: new FakeSmokeClient(),
      root: process.cwd(),
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.details?.requiredToolCount).toBe(REQUIRED_COORDINATOR_TOOLS.length);
  });

  test("accepts direct MCP tool arrays returned by CoordinatorMcpClient", async () => {
    const result = await runContractSmoke({
      configInput: createEnabledConfigInput(),
      client: {
        async initialize() {},
        async listTools() {
          return REQUIRED_COORDINATOR_TOOLS.map((name) => ({ name }));
        },
        async assertAllowedRoot() {},
        async assertMutationAllowed(_mutationClass, allowMutation) {
          if (!allowMutation) throw new Error("requires allow_mutation:true");
        },
      },
      root: process.cwd(),
    });

    expect(result.ok).toBe(true);
  });

  test("builds coordinator stdio env with delimiter-compatible roots and mutation classes", () => {
    const config = resolveGjcDiscordConfig(createEnabledConfigInput({
      coordinator: {
        allowedRoots: [process.cwd()],
        mutationClasses: ["sessions", "questions", "reports"],
        sessionCommand: "gjc",
        profile: "stage1-profile",
        repo: "repo alias!",
        stateRoot: "./state-root",
        artifactByteCap: 12345,
      },
    }));
    const env = buildCoordinatorMcpEnv(config, { EXISTING_SAFE: "kept" });

    expect(env.EXISTING_SAFE).toBe("kept");
    expect(env.GJC_COORDINATOR_MCP_WORKDIR_ROOTS).toContain(process.cwd());
    expect(env.GJC_COORDINATOR_MCP_WORKDIR_ROOTS).not.toContain("[");
    expect(env.GJC_COORDINATOR_MCP_MUTATIONS).toBe("sessions,questions,reports");
    expect(env.GJC_COORDINATOR_MCP_SESSION_COMMAND).toBe("gjc");
    expect(env.GJC_COORDINATOR_MCP_PROFILE).toBe("stage1-profile");
    expect(env.GJC_COORDINATOR_MCP_REPO).toBe("repo-alias-");
    expect(env.GJC_COORDINATOR_MCP_STATE_ROOT).toContain("state-root");
    expect(env.GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP).toBe("12345");
  });

  test("selects a configured allowed root for startup contract smoke", () => {
    const config = resolveGjcDiscordConfig(createEnabledConfigInput({
      coordinator: {
        allowedRoots: ["/home/gyeom/.openclaw/workspace", "/home/gyeom/fun"],
        mutationClasses: ["sessions", "questions", "reports"],
      },
    }));

    expect(selectGjcDiscordContractSmokeRoot(config)).toBe("/home/gyeom/.openclaw/workspace");
  });

  test("fails closed when a required tool is missing", async () => {
    const result = await runContractSmoke({
      configInput: createEnabledConfigInput(),
      client: new FakeSmokeClient(["gjc_coordinator_list_sessions"]),
      root: process.cwd(),
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("missing");
  });

  test("fails closed when the current root is not allowed", async () => {
    const result = await runContractSmoke({
      configInput: createEnabledConfigInput({
        coordinator: {
          allowedRoots: ["/definitely/not/the/openclaw/cwd"],
          mutationClasses: ["sessions", "questions", "reports"],
        },
      }),
      client: new FakeSmokeClient(),
      root: process.cwd(),
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n").toLowerCase()).toContain("root");
  });

  test("fails closed when startup mutation classes are incomplete", async () => {
    const result = await runContractSmoke({
      configInput: createEnabledConfigInput({
        coordinator: {
          allowedRoots: [process.cwd()],
          mutationClasses: ["sessions", "questions"],
        },
      }),
      client: new FakeSmokeClient(),
      root: process.cwd(),
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("reports");
  });

  test("fails closed when connector config is disabled", () => {
    const result = assertConnectorReadyForRuntimeRequest({
      configInput: createEnabledConfigInput({ enabled: false }),
      root: process.cwd(),
      toolName: "gjc_coordinator_read_status",
      args: {},
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("disabled");
  });

  test("fails closed when contract or fake lifecycle readiness is absent", () => {
    const result = assertConnectorReadyForRuntimeRequest({
      configInput: createEnabledConfigInput(),
      root: process.cwd(),
      toolName: "gjc_coordinator_read_status",
      args: {},
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("contract smoke");
  });

  test("fails closed when a mutating runtime request omits allow_mutation:true", () => {
    const result = assertConnectorReadyForRuntimeRequest({
      configInput: createEnabledConfigInput(),
      root: process.cwd(),
      toolName: "gjc_coordinator_report_status",
      args: { status: "ok" },
      contractSmoke: PASSING_SMOKE,
      fakeLifecycleSmoke: PASSING_SMOKE,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join("\n")).toContain("allow_mutation:true");
  });

  test("accepts a mutating runtime request only when allow_mutation:true is present", () => {
    const result = assertConnectorReadyForRuntimeRequest({
      configInput: createEnabledConfigInput(),
      root: process.cwd(),
      toolName: "gjc_coordinator_report_status",
      args: { allow_mutation: true, status: "ok" },
      contractSmoke: PASSING_SMOKE,
      fakeLifecycleSmoke: PASSING_SMOKE,
    });

    expect(result.ok).toBe(true);
  });
});
