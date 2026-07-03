import {
  ApprovalTokenError,
  parseApprovalCallbackPayload,
  type ApprovalCallbackPayload,
} from "./approval-token";
import type { JsonObject, RequiredCoordinatorToolName } from "./coordinator-mcp-client";
import type {
  ApprovePlanResult,
  GjcDiscordApprovalRecord,
  GjcDiscordTaskRecord,
  RecordTaskProgressInput,
  RecordTaskProgressResult,
} from "./state";

export interface ApprovalExecutionCoordinator {
  callTool<T = unknown>(name: RequiredCoordinatorToolName, args?: JsonObject, options?: { timeoutMs?: number }): Promise<T>;
}

export interface ApprovalExecutionStateStore {
  getTask(taskId: string): GjcDiscordTaskRecord | undefined;
  getApproval(approvalId: string): GjcDiscordApprovalRecord | undefined;
  approvePlanOnce(input: {
    approvalId: string;
    tokenVersion: string;
    tokenDigest: string;
    planArtifactRef?: string;
    planArtifactHash?: string;
    scopeHash?: string;
    discordInteractionId: string;
    approvedByDiscordUserId: string;
    action?: "approve" | "reject";
    authorized?: boolean;
    delegateExecuteTurnId?: string;
    now?: string;
  }): ApprovePlanResult;
  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult;
}

export interface ApprovalAuthorizationInput {
  task: GjcDiscordTaskRecord;
  approval: GjcDiscordApprovalRecord;
  payload: ApprovalCallbackPayload;
  discordUserId: string;
}

export interface ApprovalAuthorizer {
  isAuthorized(input: ApprovalAuthorizationInput): boolean | Promise<boolean>;
}

export interface HandleApprovalExecutionInput {
  callbackPayload: unknown;
  discordInteractionId: string;
  approvedByDiscordUserId: string;
  authorizer?: ApprovalAuthorizer;
  delegateExecuteTimeoutMs?: number;
  awaitTerminalTimeoutMs?: number;
  now?: string;
}

export type ApprovalExecutionResult =
  | {
      ok: true;
      executed: true;
      terminal: true;
      approval: GjcDiscordApprovalRecord;
      task: GjcDiscordTaskRecord;
      executeTurnId: string;
      terminalTurn: unknown;
    }
  | {
      ok: true;
      executed: true;
      terminal: false;
      reason: "execution_not_terminal" | "execution_timeout";
      approval: GjcDiscordApprovalRecord;
      task: GjcDiscordTaskRecord;
      executeTurnId: string;
      observedTurn?: unknown;
    }
  | {
      ok: true;
      executed: false;
      reason: "approval_rejected";
      approval: GjcDiscordApprovalRecord;
      task: GjcDiscordTaskRecord;
    }
  | {
      ok: false;
      executed: false;
      reason:
        | "invalid_callback_payload"
        | "unknown_token_version"
        | "approval_not_found"
        | "task_not_found"
        | "token_digest_mismatch"
        | "approval_artifact_mismatch"
        | "approval_scope_mismatch"
        | "approval_not_pending"
        | "task_approval_not_pending"
        | "task_not_awaiting_approval"
        | "interaction_replayed"
        | "unauthorized_approver";
      approval?: GjcDiscordApprovalRecord;
      task?: GjcDiscordTaskRecord;
    }
  | {
      ok: false;
      executed: true;
      reason: "delegate_execute_timeout" | "missing_execute_turn_id" | "state_update_failed";
      approval: GjcDiscordApprovalRecord;
      task: GjcDiscordTaskRecord;
    };

export async function handleApprovalCallbackAndExecute(
  store: ApprovalExecutionStateStore,
  coordinator: ApprovalExecutionCoordinator,
  input: HandleApprovalExecutionInput,
): Promise<ApprovalExecutionResult> {
  let payload: ApprovalCallbackPayload;
  try {
    payload = parseApprovalCallbackPayload(input.callbackPayload);
  } catch (error) {
    if (error instanceof ApprovalTokenError && error.code === "unknown_version") {
      return { ok: false, executed: false, reason: "unknown_token_version" };
    }
    if (error instanceof ApprovalTokenError) {
      return { ok: false, executed: false, reason: "invalid_callback_payload" };
    }
    throw error;
  }

  const approvalId = approvalIdForCallback(payload);
  const approval = store.getApproval(approvalId);
  if (!approval) return { ok: false, executed: false, reason: "approval_not_found" };
  if (approval.taskId !== payload.task) return { ok: false, executed: false, reason: "approval_not_found" };
  const task = store.getTask(payload.task);
  if (!task) return { ok: false, executed: false, reason: "task_not_found", approval };

  const authorized = await resolveApprovalAuthorization(input, task, approval, payload);
  const approved = store.approvePlanOnce({
    approvalId,
    tokenVersion: payload.v,
    tokenDigest: payload.tok,
    planArtifactRef: approval.planArtifactRef,
    planArtifactHash: approval.planArtifactHash,
    scopeHash: approval.scopeHash,
    discordInteractionId: input.discordInteractionId,
    approvedByDiscordUserId: input.approvedByDiscordUserId,
    action: payload.act,
    authorized,
    now: input.now,
  });

  if (!approved.ok) return approvalFailureFromState(approved);
  if (!approved.shouldExecuteDelegate) {
    return { ok: true, executed: false, reason: "approval_rejected", approval: approved.approval, task: approved.task };
  }

  let delegated: unknown;
  try {
    delegated = await coordinator.callTool(
      "gjc_delegate_execute",
      buildDelegateExecuteArgs(approved.task, approved.approval, input.approvedByDiscordUserId),
      { timeoutMs: input.delegateExecuteTimeoutMs },
    );
  } catch (error) {
    if (isTimeoutLike(error)) {
      return { ok: false, executed: true, reason: "delegate_execute_timeout", approval: approved.approval, task: approved.task };
    }
    throw error;
  }

  const executeTurnId = pickString(delegated, ["turn_id", "turnId", "id"]);
  if (!executeTurnId) {
    return { ok: false, executed: true, reason: "missing_execute_turn_id", approval: approved.approval, task: approved.task };
  }

  const executing = store.recordTaskProgress({
    taskId: approved.task.taskId,
    phase: "executing",
    activeTurnId: executeTurnId,
    executeTurnId,
  });
  if (!executing.ok) {
    return { ok: false, executed: true, reason: "state_update_failed", approval: approved.approval, task: approved.task };
  }


  let terminalTurn: unknown;
  try {
    terminalTurn = await coordinator.callTool(
      "gjc_coordinator_await_turn",
      { turn_id: executeTurnId },
      { timeoutMs: input.awaitTerminalTimeoutMs },
    );
  } catch (error) {
    if (isTimeoutLike(error)) {
      return {
        ok: true,
        executed: true,
        terminal: false,
        reason: "execution_timeout",
        approval: approved.approval,
        task: executing.task,
        executeTurnId,
      };
    }
    throw error;
  }

  if (!isTerminalTurn(terminalTurn)) {
    return {
      ok: true,
      executed: true,
      terminal: false,
      reason: "execution_not_terminal",
      approval: approved.approval,
      task: executing.task,
      executeTurnId,
      observedTurn: terminalTurn,
    };
  }

  const reporting = store.recordTaskProgress({
    taskId: approved.task.taskId,
    phase: "reporting",
    activeTurnId: executeTurnId,
  });
  if (!reporting.ok) {
    return { ok: false, executed: true, reason: "state_update_failed", approval: approved.approval, task: executing.task };
  }

  return {
    ok: true,
    executed: true,
    terminal: true,
    approval: approved.approval,
    task: reporting.task,
    executeTurnId,
    terminalTurn,
  };
}

export function approvalIdForCallback(payload: ApprovalCallbackPayload): string {
  return `${payload.task}:${payload.tok}`;
}

function buildDelegateExecuteArgs(
  task: GjcDiscordTaskRecord,
  approval: GjcDiscordApprovalRecord,
  approvedByDiscordUserId: string,
): JsonObject {
  return {
    cwd: task.cwd,
    repo: task.cwd,
    task_id: task.taskId,
    approval_id: approval.approvalId,
    plan_artifact_ref: approval.planArtifactRef,
    plan_artifact_hash: approval.planArtifactHash,
    scope_hash: approval.scopeHash,
    approval_token_digest: approval.approvalTokenDigest,
    approved_by_discord_user_id: approvedByDiscordUserId,
    allow_mutation: true,
  };
}

async function resolveApprovalAuthorization(
  input: HandleApprovalExecutionInput,
  task: GjcDiscordTaskRecord,
  approval: GjcDiscordApprovalRecord,
  payload: ApprovalCallbackPayload,
): Promise<boolean> {
  if (input.authorizer) {
    return Boolean(await input.authorizer.isAuthorized({ task, approval, payload, discordUserId: input.approvedByDiscordUserId }));
  }
  return input.approvedByDiscordUserId === task.discordUserId;
}

function approvalFailureFromState(result: Extract<ApprovePlanResult, { ok: false }>): ApprovalExecutionResult {
  return {
    ok: false,
    executed: false,
    reason: result.reason,
    approval: result.approval,
    task: result.task,
  };
}

function isTerminalTurn(input: unknown): boolean {
  if (!isRecord(input)) return false;
  const status = pickString(input, ["status", "state", "phase"]);
  return status === "completed" || status === "complete" || status === "failed" || status === "cancelled" || status === "canceled";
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
