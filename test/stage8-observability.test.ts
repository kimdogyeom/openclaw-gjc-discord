import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import { createGjcCommand } from "../src/command";
import { resolveGjcDiscordConfig } from "../src/config";
import {
  buildGjcDiscordHealthStatus,
  createGjcDiscordObservability,
  isGjcStatusRequest,
  renderGjcDiscordHealthStatus,
} from "../src/observability";
import { gjcDiscordPlugin } from "../src/index";
import { createEnabledConfigInput } from "./fixtures";

describe("Stage 8 observability and operational polish", () => {
  test("manifest schema accepts sourceGate config used by status health", () => {
    const manifest = JSON.parse(readFileSync(new URL("../openclaw.plugin.json", import.meta.url), "utf8"));
    expect(manifest.configSchema.properties.sourceGate).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["optionSelected", "goNoGo"],
      properties: {
        optionSelected: { type: "string" },
        goNoGo: { type: "string" },
        decisionRecordRef: { type: "string" },
      },
    });
  });
  test("records structured events and metrics while redacting secrets and artifact bodies", () => {
    const observability = createGjcDiscordObservability({ now: () => "2026-01-01T00:00:00.000Z" });

    observability.record("mcp_call", {
      tool: "gjc_delegate_execute",
      ok: false,
      tokenDigest: "a".repeat(64),
      artifactBody: "raw artifact body must not leak",
      prompt: "oversized prompt must not leak",
      safeRef: "artifact-ref:plan",
      reason: "Authorization: Bearer super-secret-token",
    }, "error");
    observability.recordPhaseTransition({ taskId: "task-1", from: "executing", to: "reporting", reason: "terminal" });
    observability.recordTokenRejection({ taskId: "task-1", reason: "unknown_version", tokenDigest: "b".repeat(64), version: "gjc-approval-v0" });
    observability.recordDuplicateSuppressed({ taskId: "task-1", duplicateKind: "approval", reason: "approval_not_pending" });
    observability.recordApproval({ taskId: "task-1", decision: "approved", approverDiscordUserId: "user-1", ok: true });
    observability.recordExecution({ taskId: "task-1", state: "started", executeTurnId: "execute-turn-1" });
    observability.recordFinalReport({ taskId: "task-1", state: "delivered", finalReportMessageId: "final-message-1" });
    observability.recordRecoveryAction({ taskId: "task-1", action: "retried_final_report", phase: "reporting" });

    const snapshot = observability.snapshot();
    expect(snapshot.metrics["events.mcp_call"]).toBe(1);
    expect(snapshot.metrics["events.mcp_call.error"]).toBe(1);
    expect(snapshot.metrics["phase.reporting"]).toBe(1);
    expect(snapshot.metrics["token_rejection.unknown_version"]).toBe(1);
    expect(snapshot.metrics["duplicates.approval"]).toBe(1);
    expect(snapshot.metrics["final_report.delivered"]).toBe(1);
    expect(snapshot.metrics["recovery.retried_final_report"]).toBe(1);
    expect(snapshot.events[0]).toMatchObject({
      kind: "mcp_call",
      level: "error",
      fields: {
        tool: "gjc_delegate_execute",
        tokenDigest: "[redacted]",
        artifactBody: "[redacted]",
        prompt: "[redacted]",
        safeRef: "artifact-ref:plan",
      },
    });
    expect(JSON.stringify(snapshot)).not.toContain("raw artifact body must not leak");
    expect(JSON.stringify(snapshot)).not.toContain("oversized prompt must not leak");
    expect(JSON.stringify(snapshot)).not.toContain("super-secret-token");
  });

  test("health status exposes enabled state, Stage 0 decision, selected option, and last smoke without secrets", () => {
    const observability = createGjcDiscordObservability({ now: () => "2026-01-01T00:00:00.000Z" });
    observability.recordSourceGateResult({
      optionSelected: "A-in-process",
      goNoGo: "GO",
      decisionRecordRef: "artifacts/ultragoal/stage0-source-map.json",
    });
    observability.recordSmokeResult("contract", { ok: false, errors: ["coordinator failed with token=secret-token"], details: { token: "secret-token" } });
    observability.record("source_gate_result", { apiKey: "super-secret", decision: "GO" });

    const status = buildGjcDiscordHealthStatus({
      config: resolveGjcDiscordConfig(createEnabledConfigInput()),
      observability,
    });
    const rendered = renderGjcDiscordHealthStatus(status);

    expect(status).toMatchObject({
      enabled: true,
      enabledReason: "enabled",
      selectedOption: "A-in-process",
      stage0Decision: "GO",
      stage0DecisionRecordRef: "artifacts/ultragoal/stage0-source-map.json",
      lastSmokeResult: { category: "contract", ok: false },
    });
    expect(rendered).toContain("enabled");
    expect(rendered).toContain("stage0=GO");
    expect(JSON.stringify(status)).not.toContain("super-secret");
    expect(JSON.stringify(status)).not.toContain("secret-token");
  });

  test("/gjc status returns bounded health data instead of triaging a task", () => {
    const observability = createGjcDiscordObservability({ now: () => "2026-01-01T00:00:00.000Z" });
    observability.recordSourceGateResult({ optionSelected: "A-in-process", goNoGo: "GO" });
    observability.recordSmokeResult("fake_lifecycle", { ok: true, errors: [] });
    const command = createGjcCommand({
      resolveConfig: () => resolveGjcDiscordConfig(createEnabledConfigInput()),
      observability,
    });

    expect(isGjcStatusRequest("/gjc status")).toBe(true);
    const result = command.handler({ args: { status: true } }) as { text: string; data: unknown };

    expect(result.text).toContain("GJC Discord connector enabled");
    expect(result.text).toContain("last_smoke=fake_lifecycle:ok");
    expect(result.data).toMatchObject({
      enabled: true,
      selectedOption: "A-in-process",
      stage0Decision: "GO",
      lastSmokeResult: { category: "fake_lifecycle", ok: true },
    });
  });

  test("disabled connector health reports a disabled reason without enabling workflow mutation", () => {
    const command = createGjcCommand({
      resolveConfig: () => resolveGjcDiscordConfig(createEnabledConfigInput({ enabled: false })),
    });

    const statusResult = command.handler({ args: "health" }) as { text: string; data: unknown };
    const normalResult = command.handler({ args: "repo:openclaw goal:x acceptance:y scope:z" }) as { text: string };

    expect(statusResult.text).toContain("disabled");
    expect(statusResult.data).toMatchObject({ enabled: false, enabledReason: "disabled by configuration" });
    expect(normalResult.text).toBe("GJC Discord connector is disabled.");
  });

  test("plugin registration exposes disabled health and source-gate status on the real command surface", () => {
    const disabledCommands: Array<{ handler: (ctx: unknown) => unknown }> = [];
    const disabledServices: unknown[] = [];
    gjcDiscordPlugin.register({
      pluginConfig: createEnabledConfigInput({
        enabled: false,
        sourceGate: {
          optionSelected: "A-in-process",
          goNoGo: "GO",
          decisionRecordRef: "artifacts/ultragoal/stage0-source-map.json",
        },
      }),
      registerCommand: (command) => disabledCommands.push(command as { handler: (ctx: unknown) => unknown }),
      registerService: (service) => disabledServices.push(service),
    });

    expect(disabledCommands).toHaveLength(1);
    expect(disabledServices).toHaveLength(0);
    const disabledStatus = disabledCommands[0]!.handler({ args: "status" }) as { text: string; data: unknown };
    const disabledNormal = disabledCommands[0]!.handler({ args: "repo:openclaw goal:x acceptance:y scope:z" }) as { text: string };
    expect(disabledStatus.data).toMatchObject({
      enabled: false,
      enabledReason: "disabled by configuration",
      selectedOption: "A-in-process",
      stage0Decision: "GO",
      stage0DecisionRecordRef: "artifacts/ultragoal/stage0-source-map.json",
    });
    expect(disabledNormal.text).toBe("GJC Discord connector is disabled.");

    const enabledCommands: Array<{ handler: (ctx: unknown) => unknown }> = [];
    gjcDiscordPlugin.register({
      pluginConfig: createEnabledConfigInput({
        sourceGate: {
          optionSelected: "A-in-process",
          goNoGo: "GO",
        },
      }),
      registerCommand: (command) => enabledCommands.push(command as { handler: (ctx: unknown) => unknown }),
      registerService: () => undefined,
    });
    const enabledStatus = enabledCommands[0]!.handler({ args: { status: true } }) as { data: unknown };
    expect(enabledStatus.data).toMatchObject({
      enabled: true,
      selectedOption: "A-in-process",
      stage0Decision: "GO",
    });
  });
});
