import { describe, expect, test } from "bun:test";
import type { JsonObject, RequiredCoordinatorToolName } from "../src/coordinator-mcp-client";
import {
  deliverFinalReportForTask,
  recoverTasksOnStartup,
  type FinalReportCoordinator,
  type FinalReportRenderer,
} from "../src/final-report";
import { InMemoryGjcDiscordStateStore } from "../src/state";

class FakeCoordinator implements FinalReportCoordinator {
  readonly calls: { name: RequiredCoordinatorToolName; args: JsonObject }[] = [];

  constructor(private readonly responses: Partial<Record<RequiredCoordinatorToolName, unknown>>) {}

  async callTool<T = unknown>(name: RequiredCoordinatorToolName, args: JsonObject = {}): Promise<T> {
    this.calls.push({ name, args });
    if (!(name in this.responses)) throw new Error(`missing fake response for ${name}`);
    const response = this.responses[name];
    if (response instanceof Error) throw response;
    return response as T;
  }
}

class FakeFinalReportRenderer implements FinalReportRenderer {
  readonly rendered: unknown[] = [];

  constructor(private readonly response: { discordMessageId: string } | Error = { discordMessageId: "final-message-1" }) {}

  async renderFinalReport(input: Parameters<FinalReportRenderer["renderFinalReport"]>[0]) {
    this.rendered.push(input);
    if (this.response instanceof Error) throw this.response;
    return this.response;
  }
}

function createTask(phase: "awaiting_approval" | "approved" | "executing" | "reporting", taskId = `task-${phase}`) {
  const store = new InMemoryGjcDiscordStateStore();
  store.createTask({
    taskId,
    phase,
    discordChannelId: "channel-1",
    discordRequestMessageId: `${taskId}-request`,
    discordUserId: "requester-1",
    repoAlias: "openclaw",
    cwd: "/repo",
    goalText: "Report terminal ultragoal execution",
    acceptanceCriteriaText: "Complete only after final Discord report",
    scopeSummary: "plugin only",
    scopeCanonicalJson: "{}",
    scopeHash: "scope-hash-1",
    executeTurnId: phase === "awaiting_approval" || phase === "approved" ? undefined : `${taskId}-execute-turn`,
    activeTurnId: phase === "executing" || phase === "reporting" ? `${taskId}-execute-turn` : undefined,
  });
  return store;
}

describe("Stage 7 final report and restart recovery", () => {
  test("renders terminal final report and completes only after Discord message id is stored", async () => {
    const store = createTask("reporting", "task-reporting");
    const renderer = new FakeFinalReportRenderer({ discordMessageId: "final-message-1" });
    const coordinator = new FakeCoordinator({
      gjc_coordinator_read_turn: {
        state: "completed",
        final_response: "Execution summary with verification results.",
        verification_result: "tests passed",
      },
      gjc_coordinator_list_artifacts: {
        artifacts: [{ ref: "artifact-ref:execution-log" }, { path: "artifact-ref:verification" }],
      },
    });

    const result = await deliverFinalReportForTask(store, coordinator, renderer, "task-reporting");

    expect(result).toMatchObject({ ok: true, completed: true, discordMessageId: "final-message-1" });
    expect(coordinator.calls.map((call) => call.name)).toEqual([
      "gjc_coordinator_read_turn",
      "gjc_coordinator_list_artifacts",
    ]);
    expect(renderer.rendered[0]).toMatchObject({
      terminalStatus: "completed",
      terminalCoordinatorState: "completed",
      summary: "Execution summary with verification results.",
      verificationResult: "tests passed",
      evidenceArtifactRefs: ["artifact-ref:execution-log", "artifact-ref:verification"],
      caveats: [],
    });
    expect(store.getTask("task-reporting")).toMatchObject({
      phase: "completed",
      terminalStatus: "completed",
      terminalCoordinatorState: "completed",
      finalResponsePresent: true,
      finalReportMessageId: "final-message-1",
    });
  });

  test("accepts complete as a terminal Coordinator alias without duplicating final report delivery", async () => {
    const store = createTask("reporting", "task-complete-alias");
    const renderer = new FakeFinalReportRenderer({ discordMessageId: "final-message-complete" });
    const result = await deliverFinalReportForTask(
      store,
      new FakeCoordinator({
        gjc_coordinator_read_turn: { state: "complete", final_response: "Alias terminal output." },
        gjc_coordinator_list_artifacts: { artifacts: [] },
      }),
      renderer,
      "task-complete-alias",
    );

    expect(result).toMatchObject({ ok: true, completed: true, discordMessageId: "final-message-complete" });
    expect(renderer.rendered).toHaveLength(1);
    expect(store.getTask("task-complete-alias")).toMatchObject({
      phase: "completed",
      terminalCoordinatorState: "complete",
      terminalStatus: "completed",
      finalReportMessageId: "final-message-complete",
    });
  });

  test("missing final payload or failed final report delivery cannot mark completed", async () => {
    const missingPayload = createTask("reporting", "task-missing-payload");
    const missingResult = await deliverFinalReportForTask(
      missingPayload,
      new FakeCoordinator({
        gjc_coordinator_read_turn: { state: "completed" },
      }),
      new FakeFinalReportRenderer(),
      "task-missing-payload",
    );
    expect(missingResult).toMatchObject({ ok: false, completed: false, reason: "missing_final_payload" });
    expect(missingPayload.getTask("task-missing-payload")).toMatchObject({ phase: "reporting" });
    expect(missingPayload.getTask("task-missing-payload")?.finalReportMessageId).toBeUndefined();

    const failedDelivery = createTask("reporting", "task-failed-delivery");
    const failedResult = await deliverFinalReportForTask(
      failedDelivery,
      new FakeCoordinator({
        gjc_coordinator_read_turn: { state: "completed", final_response: "done" },
        gjc_coordinator_list_artifacts: { artifacts: [] },
      }),
      new FakeFinalReportRenderer(new Error("discord delivery failed")),
      "task-failed-delivery",
    );
    expect(failedResult).toMatchObject({ ok: false, completed: false, reason: "final_report_delivery_failed" });
    expect(failedDelivery.getTask("task-failed-delivery")).toMatchObject({ phase: "reporting" });
    expect(failedDelivery.getTask("task-failed-delivery")?.finalReportMessageId).toBeUndefined();
  });

  test("active execution turns and await timeouts remain non-completed", async () => {
    const active = createTask("executing", "task-active");
    const activeResult = await deliverFinalReportForTask(
      active,
      new FakeCoordinator({ gjc_coordinator_read_turn: { state: "running" } }),
      new FakeFinalReportRenderer(),
      "task-active",
    );
    expect(activeResult).toMatchObject({ ok: true, completed: false, reason: "coordinator_state_not_terminal" });
    expect(active.getTask("task-active")).toMatchObject({ phase: "executing" });

    const timeout = createTask("executing", "task-timeout");
    const timeoutResult = await deliverFinalReportForTask(
      timeout,
      new FakeCoordinator({ gjc_coordinator_read_turn: new Error("timeout while reading turn") }),
      new FakeFinalReportRenderer(),
      "task-timeout",
    );
    expect(timeoutResult).toMatchObject({ ok: true, completed: false, reason: "execution_timeout" });
    expect(timeout.getTask("task-timeout")).toMatchObject({ phase: "executing" });
  });

  test("startup recovery never auto-executes approval-only states and recovers terminal/reporting states", async () => {
    const store = new InMemoryGjcDiscordStateStore();
    store.createTask({
      taskId: "task-awaiting",
      phase: "awaiting_approval",
      discordChannelId: "channel-1",
      discordRequestMessageId: "awaiting-request",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Await approval",
      acceptanceCriteriaText: "No auto execute",
      scopeSummary: "plugin only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
    });
    store.createTask({
      taskId: "task-approved",
      phase: "approved",
      discordChannelId: "channel-1",
      discordRequestMessageId: "approved-request",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Approved without execute turn",
      acceptanceCriteriaText: "No auto execute",
      scopeSummary: "plugin only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
    });
    store.createTask({
      taskId: "task-executing",
      phase: "executing",
      discordChannelId: "channel-1",
      discordRequestMessageId: "executing-request",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Terminal execution",
      acceptanceCriteriaText: "Move to reporting",
      scopeSummary: "plugin only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
      executeTurnId: "execute-turn-terminal",
      activeTurnId: "execute-turn-terminal",
    });
    store.createTask({
      taskId: "task-reporting",
      phase: "reporting",
      discordChannelId: "channel-1",
      discordRequestMessageId: "reporting-request",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Retry report",
      acceptanceCriteriaText: "Complete after report",
      scopeSummary: "plugin only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
      executeTurnId: "execute-turn-reporting",
      activeTurnId: "execute-turn-reporting",
    });
    const coordinator = new FakeCoordinator({
      gjc_coordinator_read_turn: { state: "completed", final_response: "Recovered terminal output." },
      gjc_coordinator_list_artifacts: { artifacts: [{ ref: "artifact-ref:recovered" }] },
    });
    const renderer = new FakeFinalReportRenderer({ discordMessageId: "recovered-final-message" });

    const results = await recoverTasksOnStartup(store, coordinator, renderer, { now: "2026-01-01T00:00:00.000Z" });

    expect(results.map((result) => [result.taskId, result.action])).toEqual([
      ["task-awaiting", "left_awaiting_approval"],
      ["task-approved", "left_approved_without_execute_turn"],
      ["task-executing", "moved_to_reporting"],
      ["task-reporting", "retried_final_report"],
    ]);
    expect(coordinator.calls.some((call) => call.name === "gjc_delegate_execute")).toBe(false);
    expect(store.getTask("task-awaiting")).toMatchObject({ phase: "awaiting_approval", recoveredAt: "2026-01-01T00:00:00.000Z" });
    expect(store.getTask("task-approved")).toMatchObject({ phase: "approved", recoveredAt: "2026-01-01T00:00:00.000Z" });
    expect(store.getTask("task-executing")).toMatchObject({ phase: "reporting", recoveredAt: "2026-01-01T00:00:00.000Z" });
    expect(store.getTask("task-reporting")).toMatchObject({ phase: "completed", finalReportMessageId: "recovered-final-message" });
  });
});
