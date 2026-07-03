import { describe, expect, test } from "bun:test";
import {
  feedTerminalInterviewOutputIntoRalplan,
  startDeepInterviewAfterUserAction,
  submitDeepInterviewAnswerOnce,
  syncOnePendingDeepInterviewQuestion,
  type DeepInterviewCoordinator,
  type DeepInterviewQuestionRenderer,
} from "../src/deep-interview-bridge";
import { InMemoryGjcDiscordStateStore } from "../src/state";
import type { JsonObject, RequiredCoordinatorToolName } from "../src/coordinator-mcp-client";

class FakeCoordinator implements DeepInterviewCoordinator {
  readonly calls: { name: RequiredCoordinatorToolName; args: JsonObject }[] = [];

  constructor(private readonly responses: Partial<Record<RequiredCoordinatorToolName, unknown>>) {}

  async callTool<T = unknown>(name: RequiredCoordinatorToolName, args: JsonObject = {}): Promise<T> {
    this.calls.push({ name, args });
    if (!(name in this.responses)) throw new Error(`missing fake response for ${name}`);
    return this.responses[name] as T;
  }
}

class FakeRenderer implements DeepInterviewQuestionRenderer {
  readonly rendered: unknown[] = [];

  async renderQuestion(input: Parameters<DeepInterviewQuestionRenderer["renderQuestion"]>[0]) {
    this.rendered.push(input);
    return { discordMessageId: `discord-question-${this.rendered.length}` };
  }
}

function createIncompleteTask() {
  const store = new InMemoryGjcDiscordStateStore();
  store.createTask({
    taskId: "task-1",
    phase: "deep_interview_proposed",
    discordChannelId: "channel-1",
    discordRequestMessageId: "request-message-1",
    discordUserId: "requester-1",
    repoAlias: "openclaw",
    cwd: "/repo",
    goalText: "Implement the bridge",
    acceptanceCriteriaText: "Ask missing details once",
    scopeSummary: "plugin only",
    scopeCanonicalJson: "{}",
    scopeHash: "scope-hash-1",
  });
  return store;
}

describe("Stage 4 deep-interview bridge", () => {
  test("does not start a low-level session without explicit user action", async () => {
    const store = createIncompleteTask();
    const coordinator = new FakeCoordinator({});

    const result = await startDeepInterviewAfterUserAction(store, coordinator, {
      taskId: "task-1",
      startedByDiscordUserId: "user-1",
      userAction: "not_start" as "start_deep_interview",
    });

    expect(result).toEqual({ ok: false, didStartSession: false, reason: "missing_user_action" });
    expect(coordinator.calls).toEqual([]);
    expect(store.getTask("task-1")?.phase).toBe("deep_interview_proposed");
  });

  test("starts deep-interview only after user action and records session and turn", async () => {
    const store = createIncompleteTask();
    const coordinator = new FakeCoordinator({
      gjc_coordinator_start_session: { session_id: "session-1" },
      gjc_coordinator_send_prompt: { turn_id: "turn-1" },
    });

    const result = await startDeepInterviewAfterUserAction(store, coordinator, {
      taskId: "task-1",
      startedByDiscordUserId: "user-1",
      userAction: "start_deep_interview",
    });

    expect(result).toMatchObject({ ok: true, didStartSession: true, sessionId: "session-1", turnId: "turn-1" });
    expect(coordinator.calls.map((call) => call.name)).toEqual([
      "gjc_coordinator_start_session",
      "gjc_coordinator_send_prompt",
    ]);
    expect(coordinator.calls[0]?.args).toMatchObject({ cwd: "/repo", allow_mutation: true, purpose: "deep_interview" });
    expect(coordinator.calls[1]?.args).toMatchObject({ session_id: "session-1", allow_mutation: true });
    expect(String(coordinator.calls[1]?.args.prompt)).toContain("/skill:deep-interview");
    expect(store.getTask("task-1")).toMatchObject({
      phase: "deep_interview_running",
      gjcSessionId: "session-1",
      activeTurnId: "turn-1",
    });
  });

  test("does not mark interview running when Coordinator start omits a session id", async () => {
    const store = createIncompleteTask();
    const coordinator = new FakeCoordinator({
      gjc_coordinator_start_session: {},
    });

    const result = await startDeepInterviewAfterUserAction(store, coordinator, {
      taskId: "task-1",
      startedByDiscordUserId: "user-1",
      userAction: "start_deep_interview",
    });

    expect(result).toMatchObject({ ok: false, didStartSession: false, reason: "missing_session_id" });
    expect(coordinator.calls.map((call) => call.name)).toEqual(["gjc_coordinator_start_session"]);
    expect(store.getTask("task-1")?.phase).toBe("deep_interview_proposed");
  });

  test("renders exactly one pending question and preserves the single-question invariant", async () => {
    const store = createIncompleteTask();
    store.recordTaskProgress({ taskId: "task-1", phase: "deep_interview_running", gjcSessionId: "session-1", activeTurnId: "turn-1" });
    const coordinator = new FakeCoordinator({
      gjc_coordinator_list_questions: {
        questions: [{ id: "question-1", turn_id: "turn-1", session_id: "session-1", text: "What scope?", status: "open" }],
      },
    });
    const renderer = new FakeRenderer();

    const first = await syncOnePendingDeepInterviewQuestion(store, coordinator, renderer, "task-1");
    const duplicateSync = await syncOnePendingDeepInterviewQuestion(store, coordinator, renderer, "task-1");

    expect(first).toMatchObject({ ok: true, renderedQuestion: true, questionLink: { questionId: "question-1" } });
    expect(duplicateSync).toMatchObject({ ok: true, renderedQuestion: false, reason: "question_already_rendered" });
    expect(renderer.rendered).toHaveLength(1);
    expect(renderer.rendered[0]).toMatchObject({ questionLinkId: "task-1:question-1" });
    expect(store.getTask("task-1")).toMatchObject({ phase: "question_pending", pendingQuestionId: "question-1" });
  });

  test("rejects multiple open questions before rendering", async () => {
    const store = createIncompleteTask();
    store.recordTaskProgress({ taskId: "task-1", phase: "deep_interview_running", gjcSessionId: "session-1", activeTurnId: "turn-1" });
    const coordinator = new FakeCoordinator({
      gjc_coordinator_list_questions: {
        questions: [
          { id: "question-1", turn_id: "turn-1", session_id: "session-1", text: "One", status: "open" },
          { id: "question-2", turn_id: "turn-1", session_id: "session-1", text: "Two", status: "open" },
        ],
      },
    });
    const renderer = new FakeRenderer();

    const result = await syncOnePendingDeepInterviewQuestion(store, coordinator, renderer, "task-1");

    expect(result).toMatchObject({ ok: false, renderedQuestion: false, reason: "multiple_open_questions" });
    expect(renderer.rendered).toHaveLength(0);
  });

  test("submits exactly one answer through CAS and ignores stale duplicates", async () => {
    const store = createIncompleteTask();
    store.recordTaskProgress({ taskId: "task-1", phase: "deep_interview_running", gjcSessionId: "session-1", activeTurnId: "turn-1" });
    const renderer = new FakeRenderer();
    await syncOnePendingDeepInterviewQuestion(
      store,
      new FakeCoordinator({ gjc_coordinator_list_questions: { questions: [{ id: "question-1", turn_id: "turn-1", session_id: "session-1", text: "What scope?" }] } }),
      renderer,
      "task-1",
    );
    const coordinator = new FakeCoordinator({ gjc_coordinator_submit_question_answer: { ok: true } });

    const first = await submitDeepInterviewAnswerOnce(store, coordinator, {
      questionLinkId: "task-1:question-1",
      answerText: "Only plugin files.",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    });
    const duplicate = await submitDeepInterviewAnswerOnce(store, coordinator, {
      questionLinkId: "task-1:question-1",
      answerText: "Duplicate should be ignored.",
      answerSubmissionId: "answer-submission-2",
      discordInteractionId: "answer-interaction-2",
      answeredByDiscordUserId: "user-2",
    });

    expect(first).toMatchObject({ ok: true, shouldSubmitAnswer: true });
    expect(duplicate).toMatchObject({ ok: false, shouldSubmitAnswer: false, reason: "question_not_open" });
    expect(coordinator.calls.map((call) => call.name)).toEqual(["gjc_coordinator_submit_question_answer"]);
    expect(coordinator.calls[0]?.args).toMatchObject({ allow_mutation: true, question_id: "question-1", answer: "Only plugin files." });
    expect(store.getTask("task-1")).toMatchObject({ phase: "deep_interview_running", pendingQuestionId: null });
  });

  test("feeds terminal interview output into ralplan", async () => {
    const store = createIncompleteTask();
    store.recordTaskProgress({ taskId: "task-1", phase: "deep_interview_running", gjcSessionId: "session-1", activeTurnId: "turn-1" });
    const coordinator = new FakeCoordinator({
      gjc_coordinator_read_turn: { state: "completed", final_response: "Approved implementation brief from interview." },
      gjc_delegate_plan: { turn_id: "ralplan-turn-1" },
    });

    const result = await feedTerminalInterviewOutputIntoRalplan(store, coordinator, { taskId: "task-1" });

    expect(result).toMatchObject({ ok: true, shouldDelegatePlan: true, ralplanTurnId: "ralplan-turn-1" });
    expect(coordinator.calls.map((call) => call.name)).toEqual(["gjc_coordinator_read_turn", "gjc_delegate_plan"]);
    expect(coordinator.calls[1]?.args).toMatchObject({ allow_mutation: true, source: "deep_interview", source_session_id: "session-1" });
    expect(String(coordinator.calls[1]?.args.task)).toContain("Approved implementation brief from interview.");
    expect(store.getTask("task-1")).toMatchObject({ phase: "ralplan_running", ralplanTurnId: "ralplan-turn-1" });
  });
});
