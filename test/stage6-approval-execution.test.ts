import { describe, expect, test } from "bun:test";
import { buildApprovalCallbackPayload } from "../src/approval-token";
import {
  handleApprovalCallbackAndExecute,
  type ApprovalExecutionCoordinator,
} from "../src/approval-execution";
import type { JsonObject, RequiredCoordinatorToolName } from "../src/coordinator-mcp-client";
import { InMemoryGjcDiscordStateStore } from "../src/state";

const TOKEN = "a".repeat(64);
const PLAN_HASH = "b".repeat(64);
const SCOPE_HASH = "c".repeat(64);

class FakeCoordinator implements ApprovalExecutionCoordinator {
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

function createAwaitingApprovalTask(phase: "awaiting_approval" | "ralplan_running" = "awaiting_approval") {
  const store = new InMemoryGjcDiscordStateStore();
  store.createTask({
    taskId: "task-1",
    phase,
    discordChannelId: "channel-1",
    discordRequestMessageId: "request-message-1",
    discordUserId: "requester-1",
    repoAlias: "openclaw",
    cwd: "/repo",
    goalText: "Execute approved ultragoal plan",
    acceptanceCriteriaText: "Execute exactly once after approval",
    scopeSummary: "plugin only",
    scopeCanonicalJson: "{}",
    scopeHash: SCOPE_HASH,
    ralplanTurnId: "ralplan-turn-1",
  });
  store.createApproval({
    approvalId: `task-1:${TOKEN}`,
    taskId: "task-1",
    tokenDigest: TOKEN,
    planArtifactRef: "artifact://plan",
    planArtifactHash: PLAN_HASH,
    scopeHash: SCOPE_HASH,
    scopeSummary: "plugin only",
  });
  return store;
}

function approvePayload() {
  return buildApprovalCallbackPayload({ taskId: "task-1", tokenDigest: TOKEN, action: "approve" });
}

describe("Stage 6 approval gate and ultragoal execution", () => {
  test("validates approval, stores approver before execution, delegates once, and moves terminal executions to reporting", async () => {
    const store = createAwaitingApprovalTask();
    const coordinator = new FakeCoordinator({
      gjc_delegate_execute: { turn_id: "execute-turn-1" },
      gjc_coordinator_await_turn: { state: "completed", final_response: "Execution finished." },
    });

    const result = await handleApprovalCallbackAndExecute(store, coordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-1",
      approvedByDiscordUserId: "requester-1",
    });

    expect(result).toMatchObject({ ok: true, executed: true, terminal: true, executeTurnId: "execute-turn-1" });
    expect(coordinator.calls.map((call) => call.name)).toEqual([
      "gjc_delegate_execute",
      "gjc_coordinator_await_turn",
    ]);
    expect(coordinator.calls[0]?.args).toMatchObject({
      cwd: "/repo",
      repo: "/repo",
      task_id: "task-1",
      approval_id: `task-1:${TOKEN}`,
      plan_artifact_ref: "artifact://plan",
      plan_artifact_hash: PLAN_HASH,
      scope_hash: SCOPE_HASH,
      approval_token_digest: TOKEN,
      approved_by_discord_user_id: "requester-1",
      allow_mutation: true,
    });
    expect(coordinator.calls[1]?.args).toEqual({ turn_id: "execute-turn-1" });
    expect(store.getTask("task-1")).toMatchObject({
      phase: "reporting",
      approvalState: "approved",
      executeTurnId: "execute-turn-1",
      activeTurnId: "execute-turn-1",
      approverDiscordUserId: "requester-1",
    });
    expect(typeof store.getTask("task-1")?.approvedAt).toBe("string");
    expect(store.getApproval(`task-1:${TOKEN}`)).toMatchObject({
      decision: "approved",
      approverDiscordUserId: "requester-1",
      discordInteractionId: "interaction-1",
    });
  });

  test("mismatched, stale, replayed, and unauthorized approvals never call delegate_execute", async () => {
    const tokenMismatch = createAwaitingApprovalTask();
    const tokenCoordinator = new FakeCoordinator({});
    expect(await handleApprovalCallbackAndExecute(tokenMismatch, tokenCoordinator, {
      callbackPayload: buildApprovalCallbackPayload({ taskId: "task-1", tokenDigest: "d".repeat(64), action: "approve" }),
      discordInteractionId: "interaction-token",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: false, reason: "approval_not_found" });
    expect(tokenCoordinator.calls).toHaveLength(0);

    const taskMismatch = new InMemoryGjcDiscordStateStore();
    for (const taskId of ["task-1", "task-2"]) {
      taskMismatch.createTask({
        taskId,
        phase: "awaiting_approval",
        discordChannelId: "channel-1",
        discordRequestMessageId: `${taskId}-request`,
        discordUserId: `${taskId}-requester`,
        repoAlias: "openclaw",
        cwd: "/repo",
        goalText: "Execute approved ultragoal plan",
        acceptanceCriteriaText: "Execute exactly once after approval",
        scopeSummary: "plugin only",
        scopeCanonicalJson: "{}",
        scopeHash: SCOPE_HASH,
      });
    }
    taskMismatch.createApproval({
      approvalId: `task-1:${TOKEN}`,
      taskId: "task-2",
      tokenDigest: TOKEN,
      planArtifactRef: "artifact://plan",
      planArtifactHash: PLAN_HASH,
      scopeHash: SCOPE_HASH,
      scopeSummary: "plugin only",
    });
    const taskMismatchCoordinator = new FakeCoordinator({});
    expect(await handleApprovalCallbackAndExecute(taskMismatch, taskMismatchCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-task-mismatch",
      approvedByDiscordUserId: "task-1-requester",
    })).toMatchObject({ ok: false, executed: false, reason: "approval_not_found" });
    expect(taskMismatchCoordinator.calls).toHaveLength(0);

    const stalePhase = createAwaitingApprovalTask("ralplan_running");
    const staleCoordinator = new FakeCoordinator({});
    expect(await handleApprovalCallbackAndExecute(stalePhase, staleCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-stale",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: false, reason: "task_not_awaiting_approval" });
    expect(staleCoordinator.calls).toHaveLength(0);

    const unauthorized = createAwaitingApprovalTask();
    const unauthorizedCoordinator = new FakeCoordinator({});
    expect(await handleApprovalCallbackAndExecute(unauthorized, unauthorizedCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-unauthorized",
      approvedByDiscordUserId: "intruder-1",
    })).toMatchObject({ ok: false, executed: false, reason: "unauthorized_approver" });
    expect(unauthorizedCoordinator.calls).toHaveLength(0);

    const duplicate = createAwaitingApprovalTask();
    const duplicateCoordinator = new FakeCoordinator({
      gjc_delegate_execute: { turn_id: "execute-turn-1" },
      gjc_coordinator_await_turn: { state: "completed", final_response: "Execution finished." },
    });
    expect(await handleApprovalCallbackAndExecute(duplicate, duplicateCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-duplicate",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: true, executed: true, terminal: true });
    expect(await handleApprovalCallbackAndExecute(duplicate, duplicateCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-duplicate-2",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: false, reason: "approval_not_pending" });
    expect(duplicateCoordinator.calls.filter((call) => call.name === "gjc_delegate_execute")).toHaveLength(1);
  });

  test("unknown callback versions and malformed payloads are rejected before state or MCP mutation", async () => {
    const store = createAwaitingApprovalTask();
    const coordinator = new FakeCoordinator({});

    expect(await handleApprovalCallbackAndExecute(store, coordinator, {
      callbackPayload: { kind: "gjc_plan_approval", v: "gjc-approval-v0", task: "task-1", tok: TOKEN, act: "approve" },
      discordInteractionId: "interaction-version",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: false, reason: "unknown_token_version" });

    expect(await handleApprovalCallbackAndExecute(store, coordinator, {
      callbackPayload: { kind: "gjc_plan_approval", v: "gjc-approval-v1", task: "task-1", tok: TOKEN },
      discordInteractionId: "interaction-shape",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: false, reason: "invalid_callback_payload" });

    expect(coordinator.calls).toHaveLength(0);
    expect(store.getTask("task-1")).toMatchObject({ phase: "awaiting_approval", approvalState: "pending" });
  });

  test("execution polling remains recoverable when terminal state is unavailable", async () => {
    const nonTerminal = createAwaitingApprovalTask();
    const nonTerminalCoordinator = new FakeCoordinator({
      gjc_delegate_execute: { turn_id: "execute-turn-1" },
      gjc_coordinator_await_turn: { state: "running" },
    });
    expect(await handleApprovalCallbackAndExecute(nonTerminal, nonTerminalCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-non-terminal",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: true, executed: true, terminal: false, reason: "execution_not_terminal" });
    expect(nonTerminal.getTask("task-1")).toMatchObject({ phase: "executing", executeTurnId: "execute-turn-1" });

    const timeout = createAwaitingApprovalTask();
    const timeoutCoordinator = new FakeCoordinator({
      gjc_delegate_execute: { turn_id: "execute-turn-1" },
      gjc_coordinator_await_turn: new Error("timeout while awaiting execution"),
    });
    expect(await handleApprovalCallbackAndExecute(timeout, timeoutCoordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-timeout",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: true, executed: true, terminal: false, reason: "execution_timeout" });
    expect(timeout.getTask("task-1")).toMatchObject({ phase: "executing", executeTurnId: "execute-turn-1" });
  });

  test("delegate_execute without a turn id does not mark the task executing or reporting", async () => {
    const store = createAwaitingApprovalTask();
    const coordinator = new FakeCoordinator({ gjc_delegate_execute: {} });

    expect(await handleApprovalCallbackAndExecute(store, coordinator, {
      callbackPayload: approvePayload(),
      discordInteractionId: "interaction-missing-turn",
      approvedByDiscordUserId: "requester-1",
    })).toMatchObject({ ok: false, executed: true, reason: "missing_execute_turn_id" });

    expect(coordinator.calls.map((call) => call.name)).toEqual(["gjc_delegate_execute"]);
    expect(store.getTask("task-1")).toMatchObject({ phase: "approved", approvalState: "approved" });
    expect(store.getTask("task-1")?.executeTurnId).toBeUndefined();
  });
});
