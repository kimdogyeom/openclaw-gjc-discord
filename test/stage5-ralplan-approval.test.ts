import { describe, expect, test } from "bun:test";
import {
  delegateRalplanForTask,
  renderApprovalForTerminalRalplan,
  type ApprovalRenderer,
  type RalplanCoordinator,
} from "../src/ralplan-approval";
import { InMemoryGjcDiscordStateStore } from "../src/state";
import type { JsonObject, RequiredCoordinatorToolName } from "../src/coordinator-mcp-client";

class FakeCoordinator implements RalplanCoordinator {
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

class FakeApprovalRenderer implements ApprovalRenderer {
  readonly rendered: unknown[] = [];

  async renderApproval(input: Parameters<ApprovalRenderer["renderApproval"]>[0]) {
    this.rendered.push(input);
    return { discordMessageId: "approval-message-1" };
  }
}

function createRalplanTask() {
  const store = new InMemoryGjcDiscordStateStore();
  store.createTask({
    taskId: "task-1",
    phase: "ralplan_running",
    discordChannelId: "channel-1",
    discordRequestMessageId: "request-message-1",
    discordUserId: "requester-1",
    repoAlias: "openclaw",
    cwd: "/repo",
    goalText: "Implement approval rendering",
    acceptanceCriteriaText: "Only after terminal ralplan",
    scopeSummary: "plugin only",
    scopeCanonicalJson: "{}",
    scopeHash: "scope-hash-1",
  });
  return store;
}

describe("Stage 5 ralplan delegation and approval rendering", () => {
  test("delegates ralplan for complete requests and records the turn id", async () => {
    const store = createRalplanTask();
    const coordinator = new FakeCoordinator({ gjc_delegate_plan: { turn_id: "ralplan-turn-1" } });

    const result = await delegateRalplanForTask(store, coordinator, { taskId: "task-1" });

    expect(result).toMatchObject({ ok: true, delegated: true, ralplanTurnId: "ralplan-turn-1" });
    expect(coordinator.calls).toHaveLength(1);
    expect(coordinator.calls[0]).toMatchObject({ name: "gjc_delegate_plan", args: { cwd: "/repo", allow_mutation: true } });
    expect(String(coordinator.calls[0]?.args.task)).toContain("Implement approval rendering");
    expect(store.getTask("task-1")).toMatchObject({ phase: "ralplan_running", ralplanTurnId: "ralplan-turn-1" });
  });

  test("keeps task non-terminal when delegate result lacks a turn id", async () => {
    const store = createRalplanTask();
    const coordinator = new FakeCoordinator({ gjc_delegate_plan: {} });

    const result = await delegateRalplanForTask(store, coordinator, { taskId: "task-1" });

    expect(result).toMatchObject({ ok: false, delegated: false, reason: "missing_ralplan_turn_id" });
    expect(store.getTask("task-1")?.phase).toBe("ralplan_running");
    expect(store.getTask("task-1")?.ralplanTurnId).toBeUndefined();
  });

  test("treats delegate timeout as non-terminal and keeps task recoverable", async () => {
    const store = createRalplanTask();
    const coordinator = new FakeCoordinator({ gjc_delegate_plan: new Error("timeout while delegating") });

    const result = await delegateRalplanForTask(store, coordinator, { taskId: "task-1" });

    expect(result).toMatchObject({ ok: true, delegated: false, reason: "delegate_timeout" });
    expect(store.getTask("task-1")?.phase).toBe("ralplan_running");
    expect(store.getTask("task-1")?.ralplanTurnId).toBeUndefined();
  });

  test("does not render approval for non-terminal or missing final ralplan responses", async () => {
    const nonTerminal = createRalplanTask();
    nonTerminal.recordTaskProgress({ taskId: "task-1", ralplanTurnId: "ralplan-turn-1", activeTurnId: "ralplan-turn-1" });
    const nonTerminalResult = await renderApprovalForTerminalRalplan(
      nonTerminal,
      new FakeCoordinator({ gjc_coordinator_read_turn: { state: "running" } }),
      new FakeApprovalRenderer(),
      "task-1",
    );
    expect(nonTerminalResult).toMatchObject({ ok: true, renderedApproval: false, reason: "turn_not_terminal" });
    expect(nonTerminal.getTask("task-1")?.phase).toBe("ralplan_running");

    const missingFinal = createRalplanTask();
    missingFinal.recordTaskProgress({ taskId: "task-1", ralplanTurnId: "ralplan-turn-1", activeTurnId: "ralplan-turn-1" });
    const missingFinalResult = await renderApprovalForTerminalRalplan(
      missingFinal,
      new FakeCoordinator({ gjc_coordinator_read_turn: { state: "completed" } }),
      new FakeApprovalRenderer(),
      "task-1",
    );
    expect(missingFinalResult).toMatchObject({ ok: true, renderedApproval: false, reason: "missing_final_response" });
    expect(missingFinal.getTask("task-1")?.phase).toBe("ralplan_running");
  });

  test("builds stored token and renders approval only after terminal ralplan artifact is usable", async () => {
    const store = createRalplanTask();
    store.recordTaskProgress({ taskId: "task-1", ralplanTurnId: "ralplan-turn-1", activeTurnId: "ralplan-turn-1" });
    const renderer = new FakeApprovalRenderer();
    const coordinator = new FakeCoordinator({
      gjc_coordinator_read_turn: { state: "completed", final_response: "Plan summary with impact and tests." },
      gjc_coordinator_list_artifacts: { artifacts: [{ ref: "artifact://plan", kind: "plan", hash: "c".repeat(64) }] },
    });

    const result = await renderApprovalForTerminalRalplan(store, coordinator, renderer, "task-1");

    expect(result).toMatchObject({ ok: true, renderedApproval: true, discordMessageId: "approval-message-1" });
    expect(coordinator.calls.map((call) => call.name)).toEqual([
      "gjc_coordinator_read_turn",
      "gjc_coordinator_list_artifacts",
    ]);
    expect(renderer.rendered).toHaveLength(1);
    expect(renderer.rendered[0]).toMatchObject({
      planSummary: "Plan summary with impact and tests.",
      planArtifactRef: "artifact://plan",
      artifactHashSource: "metadata",
      callbackPayload: { kind: "gjc_plan_approval", act: "approve", task: "task-1" },
    });
    expect(String((renderer.rendered[0] as { tokenDigest: string }).tokenDigest)).toHaveLength(64);
    expect(store.getTask("task-1")).toMatchObject({
      phase: "awaiting_approval",
      approvalState: "pending",
      approvedPlanArtifactRef: "artifact://plan",
      approvedPlanArtifactHash: "c".repeat(64),
    });
    expect(store.snapshot().approvals).toHaveLength(1);
    expect(store.snapshot().artifacts).toMatchObject([{ artifactPath: "artifact://plan", artifactKind: "plan" }]);
  });

  test("reads bounded artifact text and shows ref-only caveat when bytes are unavailable", async () => {
    const exactTextStore = createRalplanTask();
    exactTextStore.recordTaskProgress({ taskId: "task-1", ralplanTurnId: "ralplan-turn-1", activeTurnId: "ralplan-turn-1" });
    const exactTextRenderer = new FakeApprovalRenderer();
    await renderApprovalForTerminalRalplan(
      exactTextStore,
      new FakeCoordinator({
        gjc_coordinator_read_turn: { state: "completed", final_response: "Plan summary." },
        gjc_coordinator_list_artifacts: { artifacts: [{ ref: "artifact://plan", kind: "plan" }] },
        gjc_coordinator_read_artifact: { text: "exact plan text", byte_cap_read_at: 4096 },
      }),
      exactTextRenderer,
      "task-1",
    );
    expect(exactTextRenderer.rendered[0]).toMatchObject({ artifactHashSource: "exact_text" });
    expect(exactTextStore.snapshot().artifacts[0]).toMatchObject({ byteCapReadAt: 4096 });

    const refOnlyStore = createRalplanTask();
    refOnlyStore.recordTaskProgress({ taskId: "task-1", ralplanTurnId: "ralplan-turn-1", activeTurnId: "ralplan-turn-1" });
    const refOnlyRenderer = new FakeApprovalRenderer();
    await renderApprovalForTerminalRalplan(
      refOnlyStore,
      new FakeCoordinator({
        gjc_coordinator_read_turn: { state: "completed", final_response: "Plan summary." },
        gjc_coordinator_list_artifacts: { artifacts: [{ ref: "artifact://plan", kind: "plan" }] },
        gjc_coordinator_read_artifact: new Error("artifact unavailable"),
      }),
      refOnlyRenderer,
      "task-1",
    );
    expect(refOnlyRenderer.rendered[0]).toMatchObject({ artifactHashSource: "ref_only" });
    expect(String((refOnlyRenderer.rendered[0] as { artifactHashCaveat: string }).artifactHashCaveat)).toContain("artifact reference");
  });
});
