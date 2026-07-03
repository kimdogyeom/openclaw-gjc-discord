import type { JsonObject, RequiredCoordinatorToolName } from "./coordinator-mcp-client";
import type {
  AnswerQuestionResult,
  GjcDiscordQuestionLinkRecord,
  GjcDiscordTaskRecord,
  GjcDiscordTaskPhase,
  RecordTaskProgressInput,
  RecordTaskProgressResult,
} from "./state";

export interface DeepInterviewCoordinator {
  callTool<T = unknown>(name: RequiredCoordinatorToolName, args?: JsonObject, options?: { timeoutMs?: number }): Promise<T>;
}

export interface DeepInterviewStateStore {
  getTask(taskId: string): GjcDiscordTaskRecord | undefined;
  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult;
  createQuestionLink(input: {
    questionLinkId: string;
    taskId: string;
    questionId: string;
    turnId: string;
    sessionId: string;
    discordMessageId: string;
    now?: string;
  }): GjcDiscordQuestionLinkRecord;
  getQuestionLink(questionLinkId: string): GjcDiscordQuestionLinkRecord | undefined;
  answerQuestionOnce(input: {
    questionLinkId: string;
    answerText: string;
    answerSubmissionId: string;
    discordInteractionId: string;
    answeredByDiscordUserId: string;
    now?: string;
  }): AnswerQuestionResult;
}

export interface DeepInterviewQuestionRenderer {
  renderQuestion(input: {
    task: GjcDiscordTaskRecord;
    question: CoordinatorQuestion;
    questionLinkId: string;
  }): Promise<{ discordMessageId: string }>;
}

export interface CoordinatorQuestion {
  questionId: string;
  turnId: string;
  sessionId: string;
  text: string;
}

export interface StartDeepInterviewInput {
  taskId: string;
  startedByDiscordUserId: string;
  userAction: "start_deep_interview";
  promptText?: string;
}

export type StartDeepInterviewResult =
  | { ok: true; didStartSession: true; task: GjcDiscordTaskRecord; sessionId: string; turnId: string }
  | {
    ok: false;
    didStartSession: false;
    reason: "missing_user_action" | "task_not_found" | "task_not_deep_interview_proposed" | "state_update_failed" | "missing_session_id" | "missing_turn_id";
    task?: GjcDiscordTaskRecord;
  };

export type SyncPendingQuestionResult =
  | { ok: true; renderedQuestion: true; questionLink: GjcDiscordQuestionLinkRecord; task: GjcDiscordTaskRecord }
  | { ok: true; renderedQuestion: false; reason: "no_open_questions" | "question_already_rendered"; questionLink?: GjcDiscordQuestionLinkRecord; task: GjcDiscordTaskRecord }
  | {
    ok: false;
    renderedQuestion: false;
    reason: "task_not_found" | "task_not_interview_active" | "multiple_open_questions" | "pending_question_conflict" | "state_update_failed";
    task?: GjcDiscordTaskRecord;
  };

export type SubmitDeepInterviewAnswerResult =
  | { ok: true; shouldSubmitAnswer: true; questionLink: GjcDiscordQuestionLinkRecord; task: GjcDiscordTaskRecord }
  | { ok: false; shouldSubmitAnswer: false; reason: AnswerQuestionResult extends { ok: false; reason: infer R } ? R : never; questionLink?: GjcDiscordQuestionLinkRecord; task?: GjcDiscordTaskRecord };

export interface FeedTerminalInterviewInput {
  taskId: string;
  finalTurnId?: string;
}

export type FeedTerminalInterviewResult =
  | { ok: true; shouldDelegatePlan: true; task: GjcDiscordTaskRecord; ralplanTurnId: string; interviewText: string }
  | { ok: true; shouldDelegatePlan: false; reason: "turn_not_terminal"; task: GjcDiscordTaskRecord }
  | {
    ok: false;
    shouldDelegatePlan: false;
    reason: "task_not_found" | "missing_session_id" | "missing_turn_id" | "missing_terminal_output" | "missing_ralplan_turn_id" | "state_update_failed";
    task?: GjcDiscordTaskRecord;
  };

export async function startDeepInterviewAfterUserAction(
  store: DeepInterviewStateStore,
  coordinator: DeepInterviewCoordinator,
  input: StartDeepInterviewInput,
): Promise<StartDeepInterviewResult> {
  if (input.userAction !== "start_deep_interview" || !input.startedByDiscordUserId) {
    return { ok: false, didStartSession: false, reason: "missing_user_action" };
  }

  const task = store.getTask(input.taskId);
  if (!task) return { ok: false, didStartSession: false, reason: "task_not_found" };
  if (task.phase !== "deep_interview_proposed") {
    return { ok: false, didStartSession: false, reason: "task_not_deep_interview_proposed", task };
  }



  const sessionResult = await coordinator.callTool("gjc_coordinator_start_session", {
    cwd: task.cwd,
    repo: task.cwd,
    task_id: task.taskId,
    purpose: "deep_interview",
    started_by_discord_user_id: input.startedByDiscordUserId,
    allow_mutation: true,
  });
  const sessionId = pickString(sessionResult, ["session_id", "sessionId", "id"]);
  if (!sessionId) return { ok: false, didStartSession: false, reason: "missing_session_id", task };

  const prompt = input.promptText ?? buildDeepInterviewPrompt(task);
  const turnResult = await coordinator.callTool("gjc_coordinator_send_prompt", {
    session_id: sessionId,
    cwd: task.cwd,
    prompt,
    allow_mutation: true,
  });
  const turnId = pickString(turnResult, ["turn_id", "turnId", "id"]);
  if (!turnId) return { ok: false, didStartSession: false, reason: "missing_turn_id", task };

  const recorded = store.recordTaskProgress({
    taskId: task.taskId,
    phase: "deep_interview_running",
    gjcSessionId: sessionId,
    activeTurnId: turnId,
  });
  if (!recorded.ok) return { ok: false, didStartSession: false, reason: "state_update_failed", task };

  return { ok: true, didStartSession: true, task: recorded.task, sessionId, turnId };
}

export async function syncOnePendingDeepInterviewQuestion(
  store: DeepInterviewStateStore,
  coordinator: DeepInterviewCoordinator,
  renderer: DeepInterviewQuestionRenderer,
  taskId: string,
): Promise<SyncPendingQuestionResult> {
  const task = store.getTask(taskId);
  if (!task) return { ok: false, renderedQuestion: false, reason: "task_not_found" };
  if (!isInterviewQuestionPhase(task.phase)) {
    return { ok: false, renderedQuestion: false, reason: "task_not_interview_active", task };
  }

  const result = await coordinator.callTool("gjc_coordinator_list_questions", {
    session_id: task.gjcSessionId,
    turn_id: task.activeTurnId,
  });
  const openQuestions = parseOpenQuestions(result, task);
  if (openQuestions.length === 0) return { ok: true, renderedQuestion: false, reason: "no_open_questions", task };
  if (openQuestions.length > 1) return { ok: false, renderedQuestion: false, reason: "multiple_open_questions", task };

  const question = openQuestions[0]!;
  if (task.pendingQuestionId) {
    const existingLink = store.getQuestionLink(questionLinkIdFor(task.taskId, task.pendingQuestionId));
    if (task.pendingQuestionId === question.questionId && existingLink) {
      return { ok: true, renderedQuestion: false, reason: "question_already_rendered", questionLink: existingLink, task };
    }
    return { ok: false, renderedQuestion: false, reason: "pending_question_conflict", task };
  }

  const questionLinkId = questionLinkIdFor(task.taskId, question.questionId);
  const rendered = await renderer.renderQuestion({ task, question, questionLinkId });
  const questionLink = store.createQuestionLink({
    questionLinkId,
    taskId: task.taskId,
    questionId: question.questionId,
    turnId: question.turnId,
    sessionId: question.sessionId,
    discordMessageId: rendered.discordMessageId,
  });
  const progressed = store.recordTaskProgress({
    taskId: task.taskId,
    phase: "question_pending",
    activeTurnId: question.turnId,
  });
  if (!progressed.ok) return { ok: false, renderedQuestion: false, reason: "state_update_failed", task };
  return { ok: true, renderedQuestion: true, questionLink, task: progressed.task };
}

export async function submitDeepInterviewAnswerOnce(
  store: DeepInterviewStateStore,
  coordinator: DeepInterviewCoordinator,
  input: {
    questionLinkId: string;
    answerText: string;
    answerSubmissionId: string;
    discordInteractionId: string;
    answeredByDiscordUserId: string;
  },
): Promise<SubmitDeepInterviewAnswerResult> {
  const answer = store.answerQuestionOnce(input);
  if (!answer.ok) return answer;

  await coordinator.callTool("gjc_coordinator_submit_question_answer", {
    session_id: answer.questionLink.sessionId,
    turn_id: answer.questionLink.turnId,
    question_id: answer.questionLink.questionId,
    answer: input.answerText,
    allow_mutation: true,
  });
  const progressed = store.recordTaskProgress({
    taskId: answer.questionLink.taskId,
    phase: "deep_interview_running",
    activeTurnId: answer.questionLink.turnId,
  });
  if (!progressed.ok) return { ok: false, shouldSubmitAnswer: false, reason: progressed.reason, questionLink: answer.questionLink, task: answer.task };

  return { ok: true, shouldSubmitAnswer: true, questionLink: answer.questionLink, task: progressed.task };
}

export async function feedTerminalInterviewOutputIntoRalplan(
  store: DeepInterviewStateStore,
  coordinator: DeepInterviewCoordinator,
  input: FeedTerminalInterviewInput,
): Promise<FeedTerminalInterviewResult> {
  const task = store.getTask(input.taskId);
  if (!task) return { ok: false, shouldDelegatePlan: false, reason: "task_not_found" };
  if (!task.gjcSessionId) return { ok: false, shouldDelegatePlan: false, reason: "missing_session_id", task };
  const turnId = input.finalTurnId ?? task.activeTurnId;
  if (!turnId) return { ok: false, shouldDelegatePlan: false, reason: "missing_turn_id", task };

  const turn = await coordinator.callTool("gjc_coordinator_read_turn", {
    session_id: task.gjcSessionId,
    turn_id: turnId,
  });
  if (!isTerminalTurn(turn)) return { ok: true, shouldDelegatePlan: false, reason: "turn_not_terminal", task };

  const interviewText = pickTerminalText(turn);
  if (!interviewText) return { ok: false, shouldDelegatePlan: false, reason: "missing_terminal_output", task };

  const ralplan = await coordinator.callTool("gjc_delegate_plan", {
    cwd: task.cwd,
    repo: task.cwd,
    task: buildRalplanTaskFromInterview(task, interviewText),
    source: "deep_interview",
    source_session_id: task.gjcSessionId,
    source_turn_id: turnId,
    allow_mutation: true,
  });
  const ralplanTurnId = pickString(ralplan, ["turn_id", "turnId", "id"]);
  if (!ralplanTurnId) return { ok: false, shouldDelegatePlan: false, reason: "missing_ralplan_turn_id", task };

  const progressed = store.recordTaskProgress({
    taskId: task.taskId,
    phase: "ralplan_running",
    activeTurnId: ralplanTurnId,
    ralplanTurnId,
  });
  if (!progressed.ok) return { ok: false, shouldDelegatePlan: false, reason: "state_update_failed", task };

  return { ok: true, shouldDelegatePlan: true, task: progressed.task, ralplanTurnId, interviewText };
}

export function buildDeepInterviewPrompt(task: GjcDiscordTaskRecord): string {
  return [
    "/skill:deep-interview",
    "Repo alias: " + task.repoAlias,
    "Canonical cwd: " + task.cwd,
    "Requester goal: " + task.goalText,
    "Acceptance criteria: " + task.acceptanceCriteriaText,
    "Scope: " + task.scopeSummary,
  ].join("\n");
}

export function buildRalplanTaskFromInterview(task: GjcDiscordTaskRecord, interviewText: string): string {
  return [
    "Use this terminal deep-interview output to produce the implementation plan.",
    "Repo alias: " + task.repoAlias,
    "Canonical cwd: " + task.cwd,
    "Original goal: " + task.goalText,
    "Original acceptance criteria: " + task.acceptanceCriteriaText,
    "Original scope: " + task.scopeSummary,
    "",
    interviewText,
  ].join("\n");
}

function isInterviewQuestionPhase(phase: GjcDiscordTaskPhase): boolean {
  return phase === "deep_interview_running" || phase === "question_pending";
}

function questionLinkIdFor(taskId: string, questionId: string): string {
  return `${taskId}:${questionId}`;
}

function parseOpenQuestions(input: unknown, task: GjcDiscordTaskRecord): CoordinatorQuestion[] {
  const rawQuestions = isRecord(input) && Array.isArray(input.questions) ? input.questions : [];
  return rawQuestions.flatMap((question): CoordinatorQuestion[] => {
    if (!isRecord(question)) return [];
    const status = stringFrom(question.status ?? question.state) ?? "open";
    if (status !== "open") return [];
    const questionId = stringFrom(question.question_id ?? question.questionId ?? question.id);
    if (!questionId) return [];
    const turnId = stringFrom(question.turn_id ?? question.turnId) ?? task.activeTurnId;
    const sessionId = stringFrom(question.session_id ?? question.sessionId) ?? task.gjcSessionId;
    const text = stringFrom(question.text ?? question.prompt ?? question.question) ?? "";
    if (!turnId || !sessionId) return [];
    return [{ questionId, turnId, sessionId, text }];
  });
}

function isTerminalTurn(input: unknown): boolean {
  if (!isRecord(input)) return false;
  const status = stringFrom(input.status ?? input.state ?? input.phase);
  return status === "completed" || status === "complete" || status === "failed" || status === "cancelled" || status === "canceled";
}

function pickTerminalText(input: unknown): string | undefined {
  if (!isRecord(input)) return undefined;
  return stringFrom(
    input.final_response ??
    input.finalResponse ??
    input.response ??
    input.output_text ??
    input.outputText ??
    input.summary,
  );
}

function pickString(input: unknown, keys: readonly string[]): string | undefined {
  if (!isRecord(input)) return undefined;
  for (const key of keys) {
    const value = stringFrom(input[key]);
    if (value) return value;
  }
  return undefined;
}

function stringFrom(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
