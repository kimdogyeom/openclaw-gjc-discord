import type { JsonObject, RequiredCoordinatorToolName } from "./coordinator-mcp-client";
import type {
  CompleteTaskResult,
  GjcCoordinatorState,
  GjcDiscordTaskRecord,
  GjcTerminalStatus,
  RecordTaskProgressInput,
  RecordTaskProgressResult,
} from "./state";

export interface FinalReportCoordinator {
  callTool<T = unknown>(name: RequiredCoordinatorToolName, args?: JsonObject, options?: { timeoutMs?: number }): Promise<T>;
}

export interface FinalReportStateStore {
  getTask(taskId: string): GjcDiscordTaskRecord | undefined;
  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult;
  completeTaskOnce(input: {
    taskId: string;
    coordinatorState: GjcCoordinatorState;
    finalResponsePayload?: unknown;
    finalStatusReportPayload?: unknown;
    finalReportMessageId: string;
    now?: string;
  }): CompleteTaskResult;
  snapshot(): { tasks: GjcDiscordTaskRecord[] };
}

export interface FinalReportRenderer {
  renderFinalReport(input: FinalReportRenderInput): Promise<{ discordMessageId: string }>;
}

export interface FinalReportRenderInput {
  task: GjcDiscordTaskRecord;
  terminalStatus: GjcTerminalStatus;
  terminalCoordinatorState: GjcCoordinatorState;
  summary: string;
  evidenceArtifactRefs: string[];
  verificationResult: string;
  caveats: string[];
  followUp: string;
}

export type DeliverFinalReportResult =
  | { ok: true; completed: true; task: GjcDiscordTaskRecord; discordMessageId: string }
  | {
      ok: true;
      completed: false;
      reason: "coordinator_state_not_terminal" | "execution_timeout";
      task: GjcDiscordTaskRecord;
      observedTurn?: unknown;
    }
  | {
      ok: false;
      completed: false;
      reason:
        | "task_not_found"
        | "missing_execute_turn_id"
        | "missing_final_payload"
        | "final_report_delivery_failed"
        | "state_update_failed"
        | "already_terminal"
        | "missing_final_report_message_id";
      task?: GjcDiscordTaskRecord;
    };

export interface RecoverStartupInput {
  now?: string;
  readTurnTimeoutMs?: number;
}

export interface RecoveryActionResult {
  taskId: string;
  action:
    | "left_waiting_for_user"
    | "left_awaiting_approval"
    | "left_question_pending"
    | "left_deep_interview_running"
    | "left_ralplan_running"
    | "ralplan_terminal_needs_approval"
    | "left_approved_without_execute_turn"
    | "left_executing"
    | "moved_to_reporting"
    | "retried_final_report"
    | "ignored_terminal_task";
  task?: GjcDiscordTaskRecord;
  finalReport?: DeliverFinalReportResult;
}

const TERMINAL_COORDINATOR_STATES = new Set(["completed", "complete", "failed", "cancelled", "canceled"]);
const TERMINAL_TASK_PHASES = new Set(["completed", "failed", "cancelled"]);

export async function deliverFinalReportForTask(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  renderer: FinalReportRenderer,
  taskId: string,
  options: { now?: string; readTurnTimeoutMs?: number } = {},
): Promise<DeliverFinalReportResult> {
  const task = store.getTask(taskId);
  if (!task) return { ok: false, completed: false, reason: "task_not_found" };
  if (!task.executeTurnId) return { ok: false, completed: false, reason: "missing_execute_turn_id", task };

  let turn: unknown;
  try {
    turn = await coordinator.callTool(
      "gjc_coordinator_read_turn",
      { turn_id: task.executeTurnId },
      { timeoutMs: options.readTurnTimeoutMs },
    );
  } catch (error) {
    if (isTimeoutLike(error)) return { ok: true, completed: false, reason: "execution_timeout", task };
    throw error;
  }

  const terminal = extractTerminalPayload(turn);
  if (!terminal) return { ok: true, completed: false, reason: "coordinator_state_not_terminal", task, observedTurn: turn };
  if (terminal.finalResponsePayload === undefined && terminal.finalStatusReportPayload === undefined) {
    return { ok: false, completed: false, reason: "missing_final_payload", task };
  }

  const evidenceArtifactRefs = await listArtifactRefs(coordinator, task.executeTurnId);
  let reportingTask = task;
  if (task.phase !== "reporting") {
    const progressed = store.recordTaskProgress({
      taskId: task.taskId,
      phase: "reporting",
      activeTurnId: task.executeTurnId,
      recoveredAt: options.now,
      statusReason: "terminal execution recovered for final report delivery",
      now: options.now,
    });
    if (!progressed.ok) {
      return { ok: false, completed: false, reason: "state_update_failed", task };
    }
    reportingTask = progressed.task;
  }

  let rendered: { discordMessageId: string };
  try {
    rendered = await renderer.renderFinalReport({
      task: reportingTask,
      terminalStatus: terminal.terminalStatus,
      terminalCoordinatorState: terminal.coordinatorState,
      summary: terminal.summary,
      evidenceArtifactRefs,
      verificationResult: terminal.verificationResult,
      caveats: terminal.caveats,
      followUp: terminal.followUp,
    });
  } catch {
    return { ok: false, completed: false, reason: "final_report_delivery_failed", task: reportingTask };
  }
  if (!rendered.discordMessageId) {
    return { ok: false, completed: false, reason: "final_report_delivery_failed", task: reportingTask };
  }

  const completed = store.completeTaskOnce({
    taskId: task.taskId,
    coordinatorState: terminal.coordinatorState,
    finalResponsePayload: terminal.finalResponsePayload,
    finalStatusReportPayload: terminal.finalStatusReportPayload,
    finalReportMessageId: rendered.discordMessageId,
    now: options.now,
  });
  if (!completed.ok) return completionFailureToFinalReport(completed);
  return { ok: true, completed: true, task: completed.task, discordMessageId: rendered.discordMessageId };
}

export async function recoverTasksOnStartup(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  renderer: FinalReportRenderer,
  input: RecoverStartupInput = {},
): Promise<RecoveryActionResult[]> {
  const tasks = store.snapshot().tasks.filter((task) => !TERMINAL_TASK_PHASES.has(task.phase));
  const results: RecoveryActionResult[] = [];
  await readCoordinationStatus(coordinator);
  for (const task of tasks) {
    if (task.phase === "received" || task.phase === "triage_incomplete" || task.phase === "deep_interview_proposed") {
      const recorded = store.recordTaskProgress({
        taskId: task.taskId,
        statusReason: "recovery: waiting for user action",
        recoveredAt: input.now,
        now: input.now,
      });
      results.push({ taskId: task.taskId, action: "left_waiting_for_user", task: recorded.ok ? recorded.task : task });
      continue;
    }

    if (task.phase === "question_pending") {
      results.push(await recoverQuestionPending(store, coordinator, task, input));
      continue;
    }

    if (task.phase === "deep_interview_running") {
      results.push(await recoverActiveTurnPhase(store, coordinator, task, input, "left_deep_interview_running"));
      continue;
    }

    if (task.phase === "ralplan_running") {
      results.push(await recoverRalplanRunning(store, coordinator, task, input));
      continue;
    }

    if (task.phase === "awaiting_approval") {
      const recorded = store.recordTaskProgress({
        taskId: task.taskId,
        statusReason: "recovery: awaiting approval; execution not auto-started",
        recoveredAt: input.now,
        now: input.now,
      });
      results.push({ taskId: task.taskId, action: "left_awaiting_approval", task: recorded.ok ? recorded.task : task });
      continue;
    }

    if (task.phase === "approved" && !task.executeTurnId) {
      const recorded = store.recordTaskProgress({
        taskId: task.taskId,
        statusReason: "recovery: approved without execute turn; execution not auto-started",
        recoveredAt: input.now,
        now: input.now,
      });
      results.push({ taskId: task.taskId, action: "left_approved_without_execute_turn", task: recorded.ok ? recorded.task : task });
      continue;
    }

    if ((task.phase === "approved" || task.phase === "executing") && task.executeTurnId) {
      const action = await recoverExecutionTurn(store, coordinator, task, input);
      results.push(action);
      continue;
    }

    if (task.phase === "reporting") {
      const finalReport = await deliverFinalReportForTask(store, coordinator, renderer, task.taskId, {
        now: input.now,
        readTurnTimeoutMs: input.readTurnTimeoutMs,
      });
      results.push({ taskId: task.taskId, action: "retried_final_report", task: finalReport.task, finalReport });
      continue;
    }

    const recorded = store.recordTaskProgress({
      taskId: task.taskId,
      statusReason: `recovery: phase ${task.phase} left unchanged`,
      recoveredAt: input.now,
      now: input.now,
    });
    results.push({ taskId: task.taskId, action: "left_waiting_for_user", task: recorded.ok ? recorded.task : task });
  }
  return results;
}

async function readCoordinationStatus(coordinator: FinalReportCoordinator): Promise<void> {
  try {
    await coordinator.callTool("gjc_coordinator_read_coordination_status", {});
  } catch {
    // Recovery is best-effort; targeted task reads below remain authoritative.
  }
}

async function recoverQuestionPending(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  task: GjcDiscordTaskRecord,
  input: RecoverStartupInput,
): Promise<RecoveryActionResult> {
  let openQuestions = "unknown";
  try {
    const listed = await coordinator.callTool("gjc_coordinator_list_questions", {
      ...(task.gjcSessionId ? { session_id: task.gjcSessionId } : {}),
      ...(task.activeTurnId ? { turn_id: task.activeTurnId } : {}),
    });
    if (isRecord(listed) && Array.isArray(listed.questions)) {
      openQuestions = String(listed.questions.filter((question) => isRecord(question) && question.status === "open").length);
    }
  } catch {
    openQuestions = "unavailable";
  }
  const recorded = store.recordTaskProgress({
    taskId: task.taskId,
    statusReason: `recovery: question pending; open_questions=${openQuestions}`,
    recoveredAt: input.now,
    now: input.now,
  });
  return { taskId: task.taskId, action: "left_question_pending", task: recorded.ok ? recorded.task : task };
}

async function recoverActiveTurnPhase(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  task: GjcDiscordTaskRecord,
  input: RecoverStartupInput,
  action: "left_deep_interview_running",
): Promise<RecoveryActionResult> {
  let reason = `recovery: phase ${task.phase} left active`;
  if (task.activeTurnId) {
    try {
      const turn = await coordinator.callTool(
        "gjc_coordinator_read_turn",
        { turn_id: task.activeTurnId },
        { timeoutMs: input.readTurnTimeoutMs },
      );
      reason = extractTerminalPayload(turn)
        ? `recovery: phase ${task.phase} terminal output requires next bridge step`
        : `recovery: phase ${task.phase} still active`;
    } catch (error) {
      if (!isTimeoutLike(error)) throw error;
      reason = `recovery: phase ${task.phase} read timed out`;
    }
  }
  const recorded = store.recordTaskProgress({
    taskId: task.taskId,
    statusReason: reason,
    recoveredAt: input.now,
    now: input.now,
  });
  return { taskId: task.taskId, action, task: recorded.ok ? recorded.task : task };
}

async function recoverRalplanRunning(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  task: GjcDiscordTaskRecord,
  input: RecoverStartupInput,
): Promise<RecoveryActionResult> {
  if (!task.ralplanTurnId) {
    const recorded = store.recordTaskProgress({
      taskId: task.taskId,
      statusReason: "recovery: ralplan running without turn id",
      recoveredAt: input.now,
      now: input.now,
    });
    return { taskId: task.taskId, action: "left_ralplan_running", task: recorded.ok ? recorded.task : task };
  }

  let action: RecoveryActionResult["action"] = "left_ralplan_running";
  let statusReason = "recovery: ralplan still active";
  try {
    const turn = await coordinator.callTool(
      "gjc_coordinator_read_turn",
      { turn_id: task.ralplanTurnId },
      { timeoutMs: input.readTurnTimeoutMs },
    );
    if (extractTerminalPayload(turn)) {
      action = "ralplan_terminal_needs_approval";
      statusReason = "recovery: ralplan terminal output requires approval render";
    }
  } catch (error) {
    if (!isTimeoutLike(error)) throw error;
    statusReason = "recovery: ralplan read timed out; still running";
  }

  const recorded = store.recordTaskProgress({
    taskId: task.taskId,
    statusReason,
    recoveredAt: input.now,
    now: input.now,
  });
  return { taskId: task.taskId, action, task: recorded.ok ? recorded.task : task };
}
async function recoverExecutionTurn(
  store: FinalReportStateStore,
  coordinator: FinalReportCoordinator,
  task: GjcDiscordTaskRecord,
  input: RecoverStartupInput,
): Promise<RecoveryActionResult> {
  let turn: unknown;
  try {
    turn = await coordinator.callTool(
      "gjc_coordinator_read_turn",
      { turn_id: task.executeTurnId },
      { timeoutMs: input.readTurnTimeoutMs },
    );
  } catch (error) {
    if (!isTimeoutLike(error)) throw error;
    const recorded = store.recordTaskProgress({
      taskId: task.taskId,
      phase: task.phase === "approved" ? "executing" : undefined,
      activeTurnId: task.executeTurnId,
      statusReason: "recovery: execution turn read timed out; still executing",
      recoveredAt: input.now,
      now: input.now,
    });
    return { taskId: task.taskId, action: "left_executing", task: recorded.ok ? recorded.task : task };
  }

  if (!extractTerminalPayload(turn)) {
    const recorded = store.recordTaskProgress({
      taskId: task.taskId,
      phase: task.phase === "approved" ? "executing" : undefined,
      activeTurnId: task.executeTurnId,
      statusReason: "recovery: execution turn still active",
      recoveredAt: input.now,
      now: input.now,
    });
    return { taskId: task.taskId, action: "left_executing", task: recorded.ok ? recorded.task : task };
  }

  const reporting = store.recordTaskProgress({
    taskId: task.taskId,
    phase: task.phase === "reporting" ? undefined : "reporting",
    activeTurnId: task.executeTurnId,
    statusReason: "recovery: terminal execution ready for final report",
    recoveredAt: input.now,
    now: input.now,
  });
  return { taskId: task.taskId, action: "moved_to_reporting", task: reporting.ok ? reporting.task : task };
}

function extractTerminalPayload(turn: unknown): {
  coordinatorState: GjcCoordinatorState;
  terminalStatus: GjcTerminalStatus;
  finalResponsePayload?: unknown;
  finalStatusReportPayload?: unknown;
  summary: string;
  verificationResult: string;
  caveats: string[];
  followUp: string;
} | undefined {
  if (!isRecord(turn)) return undefined;
  const coordinatorState = pickString(turn, ["status", "state", "phase"]);
  if (!coordinatorState || !TERMINAL_COORDINATOR_STATES.has(coordinatorState)) return undefined;
  const finalResponsePayload = firstDefined(turn, ["final_response", "finalResponse", "response", "output_text", "outputText", "summary"]);
  const finalStatusReportPayload = firstDefined(turn, ["status_report", "statusReport", "report", "final_status_report", "finalStatusReport"]);
  const terminalStatus = terminalStatusForCoordinatorState(coordinatorState);
  const payloadForSummary = finalResponsePayload ?? finalStatusReportPayload;
  return {
    coordinatorState,
    terminalStatus,
    finalResponsePayload,
    finalStatusReportPayload,
    summary: summarizePayload(payloadForSummary),
    verificationResult: pickString(turn, ["verification_result", "verificationResult", "test_result", "testResult"]) ?? terminalStatus,
    caveats: terminalStatus === "completed" ? [] : [`Coordinator execution ended with ${terminalStatus}.`],
    followUp: terminalStatus === "completed"
      ? "No follow-up required unless reviewers find issues."
      : "Inspect terminal Coordinator artifacts and resolve the reported failure before retrying.",
  };
}

async function listArtifactRefs(coordinator: FinalReportCoordinator, turnId: string): Promise<string[]> {
  try {
    const listed = await coordinator.callTool("gjc_coordinator_list_artifacts", { turn_id: turnId });
    if (!isRecord(listed) || !Array.isArray(listed.artifacts)) return [];
    return listed.artifacts.flatMap((artifact) => {
      if (!isRecord(artifact)) return [];
      const ref = pickString(artifact, ["ref", "path", "artifact_ref", "artifactRef"]);
      return ref ? [ref] : [];
    });
  } catch {
    return [];
  }
}

function completionFailureToFinalReport(result: Extract<CompleteTaskResult, { ok: false }>): DeliverFinalReportResult {
  if (result.reason === "coordinator_state_not_terminal") {
    return { ok: true, completed: false, reason: "coordinator_state_not_terminal", task: result.task! };
  }
  if (result.reason === "missing_final_payload") {
    return { ok: false, completed: false, reason: "missing_final_payload", task: result.task };
  }
  if (result.reason === "missing_final_report_message_id") {
    return { ok: false, completed: false, reason: "missing_final_report_message_id", task: result.task };
  }
  return { ok: false, completed: false, reason: "already_terminal", task: result.task };
}


function terminalStatusForCoordinatorState(state: GjcCoordinatorState): GjcTerminalStatus {
  if (state === "failed") return "failed";
  if (state === "cancelled" || state === "canceled") return "cancelled";
  return "completed";
}

function summarizePayload(payload: unknown): string {
  if (typeof payload === "string") return payload.slice(0, 2000);
  if (isRecord(payload)) {
    const summary = pickString(payload, ["summary", "message", "text", "status"]);
    if (summary) return summary.slice(0, 2000);
  }
  if (payload === undefined) return "";
  return JSON.stringify(payload).slice(0, 2000);
}

function firstDefined(input: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (input[key] !== undefined && input[key] !== null) return input[key];
  }
  return undefined;
}

function isTimeoutLike(error: unknown): boolean {
  if (!isRecord(error)) return error instanceof Error && /timeout/i.test(error.message);
  return error.code === "timeout" || error.name === "TimeoutError" || /timeout/i.test(String(error.message ?? ""));
}

function pickString(input: unknown, keys: readonly string[]): string | undefined {
  if (!isRecord(input)) return undefined;
  for (const key of keys) {
    const value = input[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
