import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GJC_APPROVAL_TOKEN_VERSION,
  GJC_DISCORD_STATE_SCHEMA,
  InMemoryGjcDiscordStateStore,
  SqliteGjcDiscordStateStore,
  type GjcDiscordTaskPhase,
} from "../src/state";

function createStoreWithTask(phase: GjcDiscordTaskPhase = "received") {
  const store = new InMemoryGjcDiscordStateStore();
  const task = store.createTask({
    taskId: "task-1",
    phase,
    discordAccountId: "discord-account-1",
    discordGuildId: "guild-1",
    discordChannelId: "channel-1",
    discordThreadId: "thread-1",
    discordRequestMessageId: "request-message-1",
    discordUserId: "requester-1",
    repoAlias: "openclaw",
    cwd: "/repo",
    goalText: "Ship Stage 3",
    acceptanceCriteriaText: "CAS is deterministic",
    scopeSummary: "plugin state only",
    scopeCanonicalJson: JSON.stringify({ repoAlias: "openclaw", scopeSummary: "plugin state only" }),
    scopeHash: "scope-hash-1",
    gjcSessionId: "session-1",
  });
  return { store, task };
}

function moveToAwaitingApproval(store: InMemoryGjcDiscordStateStore | SqliteGjcDiscordStateStore) {
  expect(store.transitionTaskPhase("task-1", "ralplan_running").ok).toBe(true);
  expect(store.transitionTaskPhase("task-1", "awaiting_approval").ok).toBe(true);
}

function createPendingApproval(store: InMemoryGjcDiscordStateStore | SqliteGjcDiscordStateStore) {
  return store.createApproval({
    approvalId: "approval-1",
    taskId: "task-1",
    tokenDigest: "digest-1",
    planArtifactRef: "artifact://plan",
    planArtifactHash: "plan-hash-1",
    scopeHash: "scope-hash-1",
    scopeSummary: "plugin state only",
    discordMessageId: "approval-message-1",
  });
}

function withSqliteStore<T>(run: (path: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "gjc-discord-state-"));
  try {
    return run(join(dir, "state.sqlite"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("Stage 3 durable GJC Discord state", () => {
  test("exports a schema descriptor for the four logical durable tables and constraints", () => {
    expect(GJC_DISCORD_STATE_SCHEMA.version).toBe(1);
    expect(Object.keys(GJC_DISCORD_STATE_SCHEMA.tables).sort()).toEqual([
      "gjc_discord_approvals",
      "gjc_discord_artifacts",
      "gjc_discord_question_links",
      "gjc_discord_tasks",
    ]);
    expect(GJC_DISCORD_STATE_SCHEMA.tables.gjc_discord_tasks).toEqual(expect.arrayContaining([
      "discordAccountId",
      "discordChannelId",
      "discordRequestMessageId",
      "discordUserId",
      "scopeCanonicalJson",
      "scopeHash",
      "approvalState",
      "approvalTokenDigest",
      "approvedPlanArtifactHash",
      "terminalCoordinatorState",
      "finalReportMessageId",
    ]));
    expect(GJC_DISCORD_STATE_SCHEMA.tables.gjc_discord_question_links).toEqual(expect.arrayContaining([
      "questionId",
      "turnId",
      "sessionId",
      "status",
      "answerSubmissionId",
      "discordInteractionId",
    ]));
    expect(GJC_DISCORD_STATE_SCHEMA.tables.gjc_discord_approvals).toEqual(expect.arrayContaining([
      "approvalTokenVersion",
      "approvalTokenDigest",
      "planArtifactHash",
      "scopeHash",
      "decision",
      "discordInteractionId",
      "delegateExecuteTurnId",
    ]));
    expect(GJC_DISCORD_STATE_SCHEMA.tables.gjc_discord_artifacts).toEqual(expect.arrayContaining([
      "turnId",
      "artifactPath",
      "artifactKind",
      "displayLabel",
      "artifactHash",
      "byteCapReadAt",
    ]));
    expect(GJC_DISCORD_STATE_SCHEMA.migrations[0]?.creates).toEqual([
      "gjc_discord_tasks",
      "gjc_discord_question_links",
      "gjc_discord_approvals",
      "gjc_discord_artifacts",
    ]);
    expect(GJC_DISCORD_STATE_SCHEMA.migrations[0]?.constraints).toEqual(expect.arrayContaining([
      "gjc_discord_question_links.answer_submission_id unique where not null",
      "gjc_discord_approvals unique active approval per task_id and approval_token_digest",
      "gjc_discord_approvals unique non-null delegate_execute_turn_id per task_id",
    ]));
  });

  test("validates allowed task phase transitions deterministically", () => {
    const { store } = createStoreWithTask();

    expect(store.transitionTaskPhase("task-1", "ralplan_running")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "awaiting_approval")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "approved")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "executing")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "reporting")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "completed")).toMatchObject({ ok: true });

    expect(store.transitionTaskPhase("task-1", "executing")).toEqual({
      ok: false,
      reason: "invalid_transition",
      currentPhase: "completed",
    });
  });

  test("supports the incomplete request question path phases", () => {
    const { store } = createStoreWithTask();

    expect(store.transitionTaskPhase("task-1", "triage_incomplete")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "deep_interview_proposed")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "deep_interview_running")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "question_pending")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "deep_interview_running")).toMatchObject({ ok: true });
    expect(store.transitionTaskPhase("task-1", "ralplan_running")).toMatchObject({ ok: true });
  });

  test("rejects invalid phase jumps before state mutation", () => {
    const { store } = createStoreWithTask();

    expect(store.transitionTaskPhase("task-1", "executing")).toEqual({
      ok: false,
      reason: "invalid_transition",
      currentPhase: "received",
    });
    expect(store.getTask("task-1")?.phase).toBe("received");
  });

  test("answer CAS opens submit gate exactly once", () => {
    const { store } = createStoreWithTask("question_pending");
    store.createQuestionLink({
      questionLinkId: "ql-1",
      taskId: "task-1",
      questionId: "coordinator-question-1",
      turnId: "turn-question-1",
      sessionId: "session-1",
      discordMessageId: "question-message-1",
    });

    const first = store.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "Use boring state records.",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    });
    const duplicate = store.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "Duplicate answer must not call MCP.",
      answerSubmissionId: "answer-submission-2",
      discordInteractionId: "answer-interaction-2",
      answeredByDiscordUserId: "user-2",
    });

    expect(first).toMatchObject({ ok: true, shouldSubmitAnswer: true });
    expect(duplicate).toMatchObject({ ok: false, shouldSubmitAnswer: false, reason: "question_not_open" });
    expect(store.getQuestionLink("ql-1")).toMatchObject({
      status: "answered",
      answerText: "Use boring state records.",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
    });
    expect(store.getTask("task-1")).toMatchObject({ pendingQuestionId: null });
  });

  test("answer CAS rejects replayed answer submissions and Discord interactions before MCP submit", () => {
    const firstStore = createStoreWithTask("question_pending").store;
    firstStore.createQuestionLink({
      questionLinkId: "ql-1",
      taskId: "task-1",
      questionId: "coordinator-question-1",
      turnId: "turn-question-1",
      sessionId: "session-1",
      discordMessageId: "question-message-1",
    });
    expect(firstStore.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "first",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    })).toMatchObject({ ok: true, shouldSubmitAnswer: true });
    expect(firstStore.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "replay",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-2",
      answeredByDiscordUserId: "user-1",
    })).toMatchObject({ ok: false, shouldSubmitAnswer: false, reason: "answer_submission_replayed" });

    const secondStore = createStoreWithTask("question_pending").store;
    secondStore.createQuestionLink({
      questionLinkId: "ql-1",
      taskId: "task-1",
      questionId: "coordinator-question-1",
      turnId: "turn-question-1",
      sessionId: "session-1",
      discordMessageId: "question-message-1",
    });
    expect(secondStore.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "first",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    })).toMatchObject({ ok: true, shouldSubmitAnswer: true });
    expect(secondStore.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "replay",
      answerSubmissionId: "answer-submission-2",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    })).toMatchObject({ ok: false, shouldSubmitAnswer: false, reason: "interaction_replayed" });
  });

  test("approval CAS opens execute gate exactly once and rejects stale duplicates", () => {
    const { store } = createStoreWithTask();
    moveToAwaitingApproval(store);
    createPendingApproval(store);

    const first = store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      planArtifactRef: "artifact://plan",
      planArtifactHash: "plan-hash-1",
      scopeHash: "scope-hash-1",
      discordInteractionId: "interaction-1",
      approvedByDiscordUserId: "approver-1",
      delegateExecuteTurnId: "execute-turn-1",
    });
    const duplicate = store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      planArtifactRef: "artifact://plan",
      planArtifactHash: "plan-hash-1",
      scopeHash: "scope-hash-1",
      discordInteractionId: "interaction-2",
      approvedByDiscordUserId: "approver-1",
    });

    expect(first).toMatchObject({
      ok: true,
      shouldExecuteDelegate: true,
      approval: {
        decision: "approved",
        discordInteractionId: "interaction-1",
        delegateExecuteTurnId: "execute-turn-1",
      },
      task: { phase: "approved", approvalState: "approved", executeTurnId: "execute-turn-1" },
    });
    expect(duplicate).toMatchObject({
      ok: false,
      shouldExecuteDelegate: false,
      reason: "approval_not_pending",
    });
    expect(store.getApproval("approval-1")).toMatchObject({
      decision: "approved",
      discordInteractionId: "interaction-1",
    });
  });

  test("approval CAS rejects token, artifact, scope, authorization, stale phase, and replay issues", () => {
    const unknownVersion = createStoreWithTask();
    moveToAwaitingApproval(unknownVersion.store);
    createPendingApproval(unknownVersion.store);
    expect(unknownVersion.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: "gjc-approval-v0",
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-version",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "unknown_token_version" });

    const mismatch = createStoreWithTask();
    moveToAwaitingApproval(mismatch.store);
    createPendingApproval(mismatch.store);
    expect(mismatch.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "wrong-digest",
      discordInteractionId: "interaction-hash",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "token_digest_mismatch" });

    const artifactMismatch = createStoreWithTask();
    moveToAwaitingApproval(artifactMismatch.store);
    createPendingApproval(artifactMismatch.store);
    expect(artifactMismatch.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      planArtifactHash: "different-plan-hash",
      discordInteractionId: "interaction-artifact",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "approval_artifact_mismatch" });

    const scopeMismatch = createStoreWithTask();
    moveToAwaitingApproval(scopeMismatch.store);
    createPendingApproval(scopeMismatch.store);
    expect(scopeMismatch.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      scopeHash: "different-scope-hash",
      discordInteractionId: "interaction-scope",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "approval_scope_mismatch" });

    const unauthorized = createStoreWithTask();
    moveToAwaitingApproval(unauthorized.store);
    createPendingApproval(unauthorized.store);
    expect(unauthorized.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-unauthorized",
      approvedByDiscordUserId: "approver-1",
      authorized: false,
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "unauthorized_approver" });

    const stalePhase = createStoreWithTask("ralplan_running");
    createPendingApproval(stalePhase.store);
    expect(stalePhase.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-stale-phase",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "task_not_awaiting_approval" });

    const replay = createStoreWithTask();
    moveToAwaitingApproval(replay.store);
    createPendingApproval(replay.store);
    expect(replay.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-replay",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: true, shouldExecuteDelegate: true });
    expect(replay.store.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-replay",
      approvedByDiscordUserId: "approver-1",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "interaction_replayed" });
  });

  test("approval creation enforces one active row per task and token", () => {
    const { store } = createStoreWithTask();
    createPendingApproval(store);

    expect(() => createPendingApproval(store)).toThrow(/Active approval already exists/);
  });

  test("artifacts persist references and update task artifact paths without large bodies", () => {
    const { store } = createStoreWithTask("ralplan_running");
    const artifact = store.createArtifact({
      artifactId: "artifact-1",
      taskId: "task-1",
      turnId: "turn-1",
      artifactPath: "artifact://plan",
      artifactKind: "plan",
      displayLabel: "Pending plan",
      artifactHash: "plan-hash-1",
      byteCapReadAt: 4096,
    });

    expect(artifact).toMatchObject({
      table: "gjc_discord_artifacts",
      taskId: "task-1",
      turnId: "turn-1",
      artifactPath: "artifact://plan",
      artifactKind: "plan",
      displayLabel: "Pending plan",
      artifactHash: "plan-hash-1",
      byteCapReadAt: 4096,
    });
    expect(store.getTask("task-1")?.artifactPaths).toEqual(["artifact://plan"]);
  });

  test("completion CAS requires terminal Coordinator state, final payload, and final Discord report id", () => {
    const nonTerminal = createStoreWithTask("executing");
    expect(nonTerminal.store.completeTaskOnce({
      taskId: "task-1",
      coordinatorState: "running",
      finalResponsePayload: { text: "done" },
      finalReportMessageId: "report-message-1",
    })).toMatchObject({ ok: false, completed: false, reason: "coordinator_state_not_terminal" });

    const missingPayload = createStoreWithTask("executing");
    expect(missingPayload.store.completeTaskOnce({
      taskId: "task-1",
      coordinatorState: "completed",
      finalReportMessageId: "report-message-1",
    })).toMatchObject({ ok: false, completed: false, reason: "missing_final_payload" });

    const missingReport = createStoreWithTask("executing");
    expect(missingReport.store.completeTaskOnce({
      taskId: "task-1",
      coordinatorState: "completed",
      finalStatusReportPayload: { status: "complete" },
      finalReportMessageId: "",
    })).toMatchObject({ ok: false, completed: false, reason: "missing_final_report_message_id" });

    const complete = createStoreWithTask("executing");
    expect(complete.store.completeTaskOnce({
      taskId: "task-1",
      coordinatorState: "completed",
      finalResponsePayload: { text: "done" },
      finalReportMessageId: "report-message-1",
    })).toMatchObject({
      ok: true,
      completed: true,
      task: {
        phase: "completed",
        terminalStatus: "completed",
        terminalCoordinatorState: "completed",
        finalResponsePresent: true,
        finalReportMessageId: "report-message-1",
      },
    });
    expect(complete.store.completeTaskOnce({
      taskId: "task-1",
      coordinatorState: "completed",
      finalResponsePayload: { text: "duplicate" },
      finalReportMessageId: "report-message-2",
    })).toMatchObject({ ok: false, completed: false, reason: "already_terminal" });
  });

  test("SQLite store persists answer CAS across restart", () => withSqliteStore((path) => {
    const store = new SqliteGjcDiscordStateStore(path);
    store.createTask({
      taskId: "task-1",
      phase: "question_pending",
      discordChannelId: "channel-1",
      discordRequestMessageId: "request-message-1",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Ship Stage 3",
      acceptanceCriteriaText: "CAS is deterministic",
      scopeSummary: "plugin state only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
    });
    store.createQuestionLink({
      questionLinkId: "ql-1",
      taskId: "task-1",
      questionId: "coordinator-question-1",
      turnId: "turn-question-1",
      sessionId: "session-1",
      discordMessageId: "question-message-1",
    });
    expect(store.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "first",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
      answeredByDiscordUserId: "user-1",
    })).toMatchObject({ ok: true, shouldSubmitAnswer: true });
    store.close();

    const restarted = new SqliteGjcDiscordStateStore(path);
    expect(restarted.getQuestionLink("ql-1")).toMatchObject({
      status: "answered",
      answerSubmissionId: "answer-submission-1",
      discordInteractionId: "answer-interaction-1",
    });
    expect(restarted.answerQuestionOnce({
      questionLinkId: "ql-1",
      answerText: "duplicate after restart",
      answerSubmissionId: "answer-submission-2",
      discordInteractionId: "answer-interaction-2",
      answeredByDiscordUserId: "user-2",
    })).toMatchObject({ ok: false, shouldSubmitAnswer: false, reason: "question_not_open" });
    restarted.close();
  }));

  test("SQLite store persists approval CAS across restart", () => withSqliteStore((path) => {
    const store = new SqliteGjcDiscordStateStore(path);
    store.createTask({
      taskId: "task-1",
      discordChannelId: "channel-1",
      discordRequestMessageId: "request-message-1",
      discordUserId: "requester-1",
      repoAlias: "openclaw",
      cwd: "/repo",
      goalText: "Ship Stage 3",
      acceptanceCriteriaText: "CAS is deterministic",
      scopeSummary: "plugin state only",
      scopeCanonicalJson: "{}",
      scopeHash: "scope-hash-1",
    });
    moveToAwaitingApproval(store);
    createPendingApproval(store);
    store.close();

    const restarted = new SqliteGjcDiscordStateStore(path);
    expect(restarted.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      planArtifactRef: "artifact://plan",
      planArtifactHash: "plan-hash-1",
      scopeHash: "scope-hash-1",
      discordInteractionId: "interaction-1",
      approvedByDiscordUserId: "approver-1",
      delegateExecuteTurnId: "execute-turn-1",
    })).toMatchObject({
      ok: true,
      shouldExecuteDelegate: true,
      approval: { decision: "approved", delegateExecuteTurnId: "execute-turn-1" },
      task: { phase: "approved", approvalState: "approved" },
    });
    restarted.close();

    const afterApprovalRestart = new SqliteGjcDiscordStateStore(path);
    expect(afterApprovalRestart.approvePlanOnce({
      approvalId: "approval-1",
      tokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      tokenDigest: "digest-1",
      discordInteractionId: "interaction-2",
      approvedByDiscordUserId: "approver-2",
    })).toMatchObject({ ok: false, shouldExecuteDelegate: false, reason: "approval_not_pending" });
    afterApprovalRestart.close();
  }));
});
