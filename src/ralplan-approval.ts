import {
  APPROVAL_TOKEN_VERSION,
  buildApprovalCallbackPayload,
  createApprovalTokenDigest,
  createScopeHash,
  selectPlanArtifactHash,
  type ApprovalCallbackPayload,
  type ApprovalScope,
  type PlanArtifactHashSource,
} from "./approval-token";
import type { JsonObject, RequiredCoordinatorToolName } from "./coordinator-mcp-client";
import type {
  GjcDiscordApprovalRecord,
  GjcDiscordArtifactRecord,
  GjcDiscordTaskRecord,
  RecordTaskProgressInput,
  RecordTaskProgressResult,
} from "./state";

export interface RalplanCoordinator {
  callTool<T = unknown>(name: RequiredCoordinatorToolName, args?: JsonObject, options?: { timeoutMs?: number }): Promise<T>;
}

export interface RalplanApprovalStateStore {
  getTask(taskId: string): GjcDiscordTaskRecord | undefined;
  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult;
  createApproval(input: {
    approvalId: string;
    taskId: string;
    tokenDigest: string;
    planArtifactRef: string;
    planArtifactHash: string;
    scopeHash: string;
    scopeSummary: string;
    discordMessageId?: string | null;
    now?: string;
  }): GjcDiscordApprovalRecord;
  createArtifact(input: {
    artifactId: string;
    taskId: string;
    turnId: string;
    artifactPath: string;
    artifactKind: GjcDiscordArtifactRecord["artifactKind"];
    displayLabel: string;
    artifactHash?: string | null;
    byteCapReadAt?: number | null;
    now?: string;
  }): GjcDiscordArtifactRecord;
}

export interface ApprovalRenderer {
  renderApproval(input: ApprovalRenderInput): Promise<{ discordMessageId: string }>;
}

export interface ApprovalRenderInput {
  task: GjcDiscordTaskRecord;
  approval: GjcDiscordApprovalRecord;
  scope: ApprovalScope;
  scopeHash: string;
  tokenDigest: string;
  callbackPayload: ApprovalCallbackPayload;
  planSummary: string;
  planArtifactRef: string;
  planArtifactHash: string;
  artifactHashSource: PlanArtifactHashSource;
  artifactHashCaveat?: string;
}

export type DelegateRalplanResult =
  | { ok: true; delegated: true; task: GjcDiscordTaskRecord; ralplanTurnId: string }
  | { ok: true; delegated: false; reason: "delegate_timeout"; task: GjcDiscordTaskRecord }
  | { ok: false; delegated: false; reason: "task_not_found" | "task_not_ralplan_running" | "missing_ralplan_turn_id" | "state_update_failed"; task?: GjcDiscordTaskRecord };

export type RenderApprovalResult =
  | { ok: true; renderedApproval: true; task: GjcDiscordTaskRecord; approval: GjcDiscordApprovalRecord; callbackPayload: ApprovalCallbackPayload; discordMessageId: string }
  | { ok: true; renderedApproval: false; reason: "turn_not_terminal" | "delegate_timeout" | "missing_final_response"; task: GjcDiscordTaskRecord }
  | { ok: false; renderedApproval: false; reason: "task_not_found" | "task_not_ralplan_running" | "missing_ralplan_turn_id" | "missing_plan_artifact" | "state_update_failed"; task?: GjcDiscordTaskRecord };

export async function delegateRalplanForTask(
  store: RalplanApprovalStateStore,
  coordinator: RalplanCoordinator,
  input: { taskId: string; planTaskText?: string },
): Promise<DelegateRalplanResult> {
  const task = store.getTask(input.taskId);
  if (!task) return { ok: false, delegated: false, reason: "task_not_found" };
  if (task.phase !== "ralplan_running") return { ok: false, delegated: false, reason: "task_not_ralplan_running", task };

  let delegated: unknown;
  try {
    delegated = await coordinator.callTool("gjc_delegate_plan", {
      cwd: task.cwd,
      repo: task.cwd,
      task: input.planTaskText ?? buildRalplanTaskText(task),
      allow_mutation: true,
    });
  } catch (error) {
    if (isTimeoutLike(error)) return { ok: true, delegated: false, reason: "delegate_timeout", task };
    throw error;
  }
  const ralplanTurnId = pickString(delegated, ["turn_id", "turnId", "id"]);
  if (!ralplanTurnId) return { ok: false, delegated: false, reason: "missing_ralplan_turn_id", task };

  const recorded = store.recordTaskProgress({ taskId: task.taskId, activeTurnId: ralplanTurnId, ralplanTurnId });
  if (!recorded.ok) return { ok: false, delegated: false, reason: "state_update_failed", task };
  return { ok: true, delegated: true, task: recorded.task, ralplanTurnId };
}

export async function renderApprovalForTerminalRalplan(
  store: RalplanApprovalStateStore,
  coordinator: RalplanCoordinator,
  renderer: ApprovalRenderer,
  taskId: string,
): Promise<RenderApprovalResult> {
  const task = store.getTask(taskId);
  if (!task) return { ok: false, renderedApproval: false, reason: "task_not_found" };
  if (task.phase !== "ralplan_running") return { ok: false, renderedApproval: false, reason: "task_not_ralplan_running", task };
  if (!task.ralplanTurnId) return { ok: false, renderedApproval: false, reason: "missing_ralplan_turn_id", task };

  const turn = await coordinator.callTool("gjc_coordinator_read_turn", { turn_id: task.ralplanTurnId });
  if (isTimeoutTurn(turn)) return { ok: true, renderedApproval: false, reason: "delegate_timeout", task };
  if (!isTerminalTurn(turn)) return { ok: true, renderedApproval: false, reason: "turn_not_terminal", task };
  const planSummary = pickTerminalText(turn);
  if (!planSummary) return { ok: true, renderedApproval: false, reason: "missing_final_response", task };

  const artifact = await readPlanArtifact(coordinator, task.ralplanTurnId);
  if (!artifact) return { ok: false, renderedApproval: false, reason: "missing_plan_artifact", task };

  const selectedHash = selectPlanArtifactHash({
    planArtifactRef: artifact.ref,
    metadataHash: artifact.metadataHash,
    exactText: artifact.exactText,
  });
  const scope: ApprovalScope = {
    version: APPROVAL_TOKEN_VERSION,
    task_id: task.taskId,
    repo_alias: task.repoAlias,
    cwd: task.cwd,
    goal_text: task.goalText,
    acceptance_criteria_text: task.acceptanceCriteriaText,
    scope_summary: task.scopeSummary,
    ralplan_turn_id: task.ralplanTurnId,
    plan_artifact_ref: artifact.ref,
    plan_artifact_hash: selectedHash.planArtifactHash,
  };
  const scopeHash = createScopeHash(scope);
  const tokenDigest = createApprovalTokenDigest(scope);
  const callbackPayload = buildApprovalCallbackPayload({ taskId: task.taskId, tokenDigest, action: "approve" });

  const approval = store.createApproval({
    approvalId: `${task.taskId}:${tokenDigest}`,
    taskId: task.taskId,
    tokenDigest,
    planArtifactRef: artifact.ref,
    planArtifactHash: selectedHash.planArtifactHash,
    scopeHash,
    scopeSummary: task.scopeSummary,
  });
  store.createArtifact({
    artifactId: `${task.taskId}:${task.ralplanTurnId}:plan`,
    taskId: task.taskId,
    turnId: task.ralplanTurnId,
    artifactPath: artifact.ref,
    artifactKind: "plan",
    displayLabel: "Ralplan approval plan",
    artifactHash: selectedHash.planArtifactHash,
    byteCapReadAt: artifact.byteCapReadAt,
  });

  const rendered = await renderer.renderApproval({
    task,
    approval,
    scope,
    scopeHash,
    tokenDigest,
    callbackPayload,
    planSummary,
    planArtifactRef: artifact.ref,
    planArtifactHash: selectedHash.planArtifactHash,
    artifactHashSource: selectedHash.source,
    artifactHashCaveat: selectedHash.caveat,
  });
  const progressed = store.recordTaskProgress({ taskId: task.taskId, phase: "awaiting_approval" });
  if (!progressed.ok) return { ok: false, renderedApproval: false, reason: "state_update_failed", task };

  return { ok: true, renderedApproval: true, task: progressed.task, approval, callbackPayload, discordMessageId: rendered.discordMessageId };
}

export function buildRalplanTaskText(task: GjcDiscordTaskRecord): string {
  return [
    "Create an implementation plan for this Discord-requested GJC task.",
    "Repo alias: " + task.repoAlias,
    "Canonical cwd: " + task.cwd,
    "Goal: " + task.goalText,
    "Acceptance criteria: " + task.acceptanceCriteriaText,
    "Scope: " + task.scopeSummary,
  ].join("\n");
}

async function readPlanArtifact(coordinator: RalplanCoordinator, turnId: string): Promise<{ ref: string; metadataHash?: string; exactText?: string; byteCapReadAt?: number } | undefined> {
  const listed = await coordinator.callTool("gjc_coordinator_list_artifacts", { turn_id: turnId });
  const artifacts = isRecord(listed) && Array.isArray(listed.artifacts) ? listed.artifacts : [];
  const plan = artifacts.find((artifact) => isRecord(artifact) && (artifact.kind === "plan" || String(artifact.path ?? artifact.ref ?? "").includes("plan")));
  if (!isRecord(plan)) return undefined;
  const ref = pickString(plan, ["ref", "path", "artifact_ref", "artifactRef"]);
  if (!ref) return undefined;
  const metadataHash = pickString(plan, ["hash", "sha256", "artifact_hash", "artifactHash"]);
  if (metadataHash) return { ref, metadataHash };

  try {
    const read = await coordinator.callTool("gjc_coordinator_read_artifact", { artifact_ref: ref, path: ref });
    const exactText = isRecord(read) ? pickString(read, ["text", "content", "body"]) : undefined;
    const byteCapReadAt = isRecord(read) && typeof read.byte_cap_read_at === "number" ? read.byte_cap_read_at : undefined;
    return { ref, exactText, byteCapReadAt };
  } catch {
    return { ref };
  }
}

function isTimeoutTurn(input: unknown): boolean {
  return isRecord(input) && (input.status === "timeout" || input.state === "timeout" || input.timed_out === true || input.timedOut === true);
}

function isTimeoutLike(error: unknown): boolean {
  if (!isRecord(error)) return error instanceof Error && /timeout/i.test(error.message);
  return error.code === "timeout" || error.name === "TimeoutError" || /timeout/i.test(String(error.message ?? ""));
}

function isTerminalTurn(input: unknown): boolean {
  if (!isRecord(input)) return false;
  const status = pickString(input, ["status", "state", "phase"]);
  return status === "completed" || status === "complete" || status === "failed" || status === "cancelled" || status === "canceled";
}

function pickTerminalText(input: unknown): string | undefined {
  if (!isRecord(input)) return undefined;
  return pickString(input, ["final_response", "finalResponse", "response", "output_text", "outputText", "summary"]);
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
