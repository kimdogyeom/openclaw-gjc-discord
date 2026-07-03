import { Database } from "bun:sqlite";
import { APPROVAL_TOKEN_VERSION } from "./approval-token";

export const GJC_DISCORD_STATE_SCHEMA_VERSION = 1;
export const GJC_APPROVAL_TOKEN_VERSION = APPROVAL_TOKEN_VERSION;

export const GJC_DISCORD_TASK_PHASES = [
  "received",
  "triage_incomplete",
  "deep_interview_proposed",
  "deep_interview_running",
  "question_pending",
  "ralplan_running",
  "awaiting_approval",
  "approved",
  "executing",
  "reporting",
  "completed",
  "failed",
  "cancelled",
] as const;

export type GjcDiscordTaskPhase = typeof GJC_DISCORD_TASK_PHASES[number];

export const GJC_DISCORD_APPROVAL_STATES = [
  "none",
  "pending",
  "approved",
  "rejected",
  "superseded",
] as const;

export type GjcDiscordApprovalState = typeof GJC_DISCORD_APPROVAL_STATES[number];

export const GJC_DISCORD_APPROVAL_DECISIONS = [
  "pending",
  "approved",
  "rejected",
  "superseded",
] as const;

export type GjcDiscordApprovalDecision = typeof GJC_DISCORD_APPROVAL_DECISIONS[number];

export const GJC_DISCORD_QUESTION_STATUSES = ["open", "answered", "stale", "superseded"] as const;
export type GjcDiscordQuestionStatus = typeof GJC_DISCORD_QUESTION_STATUSES[number];

export const GJC_COORDINATOR_TERMINAL_STATES = [
  "completed",
  "complete",
  "failed",
  "cancelled",
  "canceled",
] as const;

export type GjcCoordinatorTerminalState = typeof GJC_COORDINATOR_TERMINAL_STATES[number];
export type GjcCoordinatorState = GjcCoordinatorTerminalState | string;
export type GjcTerminalStatus = "completed" | "failed" | "cancelled";

export interface GjcDiscordTaskRecord {
  table: "gjc_discord_tasks";
  taskId: string;
  discordAccountId?: string | null;
  discordGuildId?: string | null;
  discordChannelId: string;
  discordThreadId?: string | null;
  discordRequestMessageId: string;
  discordUserId: string;
  repoAlias: string;
  cwd: string;
  goalText: string;
  acceptanceCriteriaText: string;
  scopeSummary: string;
  scopeCanonicalJson: string;
  scopeHash: string;
  phase: GjcDiscordTaskPhase;
  statusReason?: string | null;
  gjcSessionId?: string | null;
  activeTurnId?: string | null;
  ralplanTurnId?: string | null;
  executeTurnId?: string | null;
  pendingQuestionId?: string | null;
  discordQuestionMessageId?: string | null;
  approvalState: GjcDiscordApprovalState;
  approvalTokenVersion?: typeof GJC_APPROVAL_TOKEN_VERSION | null;
  approvalTokenDigest?: string | null;
  approvedPlanArtifactRef?: string | null;
  approvedPlanArtifactHash?: string | null;
  approvedScopeSummary?: string | null;
  approvedScopeHash?: string | null;
  approverDiscordUserId?: string | null;
  approvedAt?: string | null;
  artifactPaths: string[];
  terminalStatus?: GjcTerminalStatus | null;
  terminalCoordinatorState?: GjcCoordinatorState | null;
  finalResponsePresent?: boolean | null;
  finalResponsePayload?: unknown;
  finalStatusReportPayload?: unknown;
  finalReportMessageId?: string | null;
  createdAt: string;
  updatedAt: string;
  recoveredAt?: string | null;
}

export interface GjcDiscordQuestionLinkRecord {
  table: "gjc_discord_question_links";
  questionLinkId: string;
  taskId: string;
  questionId: string;
  turnId: string;
  sessionId: string;
  discordMessageId: string;
  status: GjcDiscordQuestionStatus;
  answerSubmissionId?: string | null;
  discordInteractionId?: string | null;
  answerText?: string | null;
  answeredByDiscordUserId?: string | null;
  answeredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GjcDiscordApprovalRecord {
  table: "gjc_discord_approvals";
  approvalId: string;
  taskId: string;
  approvalTokenVersion: typeof GJC_APPROVAL_TOKEN_VERSION;
  approvalTokenDigest: string;
  planArtifactRef: string;
  planArtifactHash: string;
  scopeHash: string;
  scopeSummary: string;
  decision: GjcDiscordApprovalDecision;
  approverDiscordUserId?: string | null;
  discordInteractionId?: string | null;
  decidedAt?: string | null;
  approvedAt?: string | null;
  delegateExecuteTurnId?: string | null;
  discordMessageId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GjcDiscordArtifactRecord {
  table: "gjc_discord_artifacts";
  artifactId: string;
  taskId: string;
  turnId: string;
  artifactPath: string;
  artifactKind: "plan" | "question" | "approval" | "execution" | "final_response" | "status_report" | "discord_report";
  displayLabel: string;
  artifactHash?: string | null;
  byteCapReadAt?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface GjcDiscordStateSchemaDescriptor {
  version: typeof GJC_DISCORD_STATE_SCHEMA_VERSION;
  tables: {
    gjc_discord_tasks: readonly (keyof GjcDiscordTaskRecord)[];
    gjc_discord_question_links: readonly (keyof GjcDiscordQuestionLinkRecord)[];
    gjc_discord_approvals: readonly (keyof GjcDiscordApprovalRecord)[];
    gjc_discord_artifacts: readonly (keyof GjcDiscordArtifactRecord)[];
  };
  migrations: readonly {
    version: number;
    name: string;
    creates: readonly string[];
    constraints: readonly string[];
  }[];
}

export const GJC_DISCORD_STATE_SCHEMA: GjcDiscordStateSchemaDescriptor = {
  version: GJC_DISCORD_STATE_SCHEMA_VERSION,
  tables: {
    gjc_discord_tasks: [
      "table",
      "taskId",
      "discordAccountId",
      "discordGuildId",
      "discordChannelId",
      "discordThreadId",
      "discordRequestMessageId",
      "discordUserId",
      "repoAlias",
      "cwd",
      "goalText",
      "acceptanceCriteriaText",
      "scopeSummary",
      "scopeCanonicalJson",
      "scopeHash",
      "phase",
      "statusReason",
      "gjcSessionId",
      "activeTurnId",
      "ralplanTurnId",
      "executeTurnId",
      "pendingQuestionId",
      "discordQuestionMessageId",
      "approvalState",
      "approvalTokenVersion",
      "approvalTokenDigest",
      "approvedPlanArtifactRef",
      "approvedPlanArtifactHash",
      "approvedScopeSummary",
      "approvedScopeHash",
      "approverDiscordUserId",
      "approvedAt",
      "artifactPaths",
      "terminalStatus",
      "terminalCoordinatorState",
      "finalResponsePresent",
      "finalResponsePayload",
      "finalStatusReportPayload",
      "finalReportMessageId",
      "createdAt",
      "updatedAt",
      "recoveredAt",
    ],
    gjc_discord_question_links: [
      "table",
      "questionLinkId",
      "taskId",
      "questionId",
      "turnId",
      "sessionId",
      "discordMessageId",
      "status",
      "answerSubmissionId",
      "discordInteractionId",
      "answerText",
      "answeredByDiscordUserId",
      "answeredAt",
      "createdAt",
      "updatedAt",
    ],
    gjc_discord_approvals: [
      "table",
      "approvalId",
      "taskId",
      "approvalTokenVersion",
      "approvalTokenDigest",
      "planArtifactRef",
      "planArtifactHash",
      "scopeHash",
      "scopeSummary",
      "decision",
      "approverDiscordUserId",
      "discordInteractionId",
      "decidedAt",
      "approvedAt",
      "delegateExecuteTurnId",
      "discordMessageId",
      "createdAt",
      "updatedAt",
    ],
    gjc_discord_artifacts: [
      "table",
      "artifactId",
      "taskId",
      "turnId",
      "artifactPath",
      "artifactKind",
      "displayLabel",
      "artifactHash",
      "byteCapReadAt",
      "createdAt",
      "updatedAt",
    ],
  },
  migrations: [{
    version: 1,
    name: "create-gjc-discord-durable-state-records",
    creates: [
      "gjc_discord_tasks",
      "gjc_discord_question_links",
      "gjc_discord_approvals",
      "gjc_discord_artifacts",
    ],
    constraints: [
      "gjc_discord_question_links.answer_submission_id unique where not null",
      "gjc_discord_question_links.discord_interaction_id unique where not null",
      "gjc_discord_approvals.discord_interaction_id unique where not null",
      "gjc_discord_approvals unique active approval per task_id and approval_token_digest",
      "gjc_discord_approvals unique non-null delegate_execute_turn_id per task_id",
    ],
  }],
};

export type TransitionResult =
  | { ok: true; task: GjcDiscordTaskRecord }
  | { ok: false; reason: "task_not_found" | "invalid_phase" | "invalid_transition"; currentPhase?: GjcDiscordTaskPhase };

export type AnswerQuestionResult =
  | { ok: true; shouldSubmitAnswer: true; questionLink: GjcDiscordQuestionLinkRecord; task: GjcDiscordTaskRecord }
  | {
    ok: false;
    shouldSubmitAnswer: false;
    reason:
      | "question_not_found"
      | "task_not_found"
      | "question_not_open"
      | "answer_submission_replayed"
      | "interaction_replayed";
    questionLink?: GjcDiscordQuestionLinkRecord;
    task?: GjcDiscordTaskRecord;
  };

export type ApprovePlanResult =
  | { ok: true; shouldExecuteDelegate: true; approval: GjcDiscordApprovalRecord; task: GjcDiscordTaskRecord }
  | { ok: true; shouldExecuteDelegate: false; approval: GjcDiscordApprovalRecord; task: GjcDiscordTaskRecord }
  | {
    ok: false;
    shouldExecuteDelegate: false;
    reason:
      | "approval_not_found"
      | "task_not_found"
      | "unknown_token_version"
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
  };

export type CompleteTaskResult =
  | { ok: true; completed: true; task: GjcDiscordTaskRecord }
  | {
    ok: false;
    completed: false;
    reason:
      | "task_not_found"
      | "coordinator_state_not_terminal"
      | "missing_final_payload"
      | "missing_final_report_message_id"
      | "already_terminal";
    task?: GjcDiscordTaskRecord;
  };

export type RecordTaskProgressResult = TransitionResult;

export interface CreateTaskInput {
  taskId: string;
  phase?: GjcDiscordTaskPhase;
  discordAccountId?: string | null;
  discordGuildId?: string | null;
  discordChannelId: string;
  discordThreadId?: string | null;
  discordRequestMessageId: string;
  discordUserId: string;
  repoAlias: string;
  cwd: string;
  goalText: string;
  acceptanceCriteriaText: string;
  scopeSummary: string;
  scopeCanonicalJson: string;
  scopeHash: string;
  statusReason?: string | null;
  gjcSessionId?: string | null;
  activeTurnId?: string | null;
  ralplanTurnId?: string | null;
  executeTurnId?: string | null;
  artifactPaths?: string[];
  recoveredAt?: string | null;
  now?: string;
}

export interface RecordTaskProgressInput {
  taskId: string;
  phase?: GjcDiscordTaskPhase;
  statusReason?: string | null;
  gjcSessionId?: string | null;
  activeTurnId?: string | null;
  ralplanTurnId?: string | null;
  executeTurnId?: string | null;
  recoveredAt?: string | null;
  now?: string;
}

export interface CreateQuestionLinkInput {
  questionLinkId: string;
  taskId: string;
  questionId: string;
  turnId: string;
  sessionId: string;
  discordMessageId: string;
  now?: string;
}

export interface CreateApprovalInput {
  approvalId: string;
  taskId: string;
  tokenDigest: string;
  planArtifactRef: string;
  planArtifactHash: string;
  scopeHash: string;
  scopeSummary: string;
  discordMessageId?: string | null;
  now?: string;
}

export interface CreateArtifactInput {
  artifactId: string;
  taskId: string;
  turnId: string;
  artifactPath: string;
  artifactKind: GjcDiscordArtifactRecord["artifactKind"];
  displayLabel: string;
  artifactHash?: string | null;
  byteCapReadAt?: number | null;
  now?: string;
}

const VALID_PHASES = new Set<string>(GJC_DISCORD_TASK_PHASES);
const TERMINAL_COORDINATOR_STATES = new Set<string>(GJC_COORDINATOR_TERMINAL_STATES);
const TERMINAL_TASK_PHASES = new Set<GjcDiscordTaskPhase>(["completed", "failed", "cancelled"]);
const ACTIVE_APPROVAL_DECISIONS = new Set<GjcDiscordApprovalDecision>(["pending", "approved"]);

const VALID_TRANSITIONS: Readonly<Record<GjcDiscordTaskPhase, readonly GjcDiscordTaskPhase[]>> = {
  received: ["triage_incomplete", "deep_interview_proposed", "ralplan_running", "cancelled", "failed"],
  triage_incomplete: ["deep_interview_proposed", "ralplan_running", "cancelled", "failed"],
  deep_interview_proposed: ["deep_interview_running", "ralplan_running", "cancelled", "failed"],
  deep_interview_running: ["question_pending", "ralplan_running", "cancelled", "failed"],
  question_pending: ["deep_interview_running", "ralplan_running", "cancelled", "failed"],
  ralplan_running: ["awaiting_approval", "cancelled", "failed"],
  awaiting_approval: ["approved", "ralplan_running", "cancelled", "failed"],
  approved: ["executing", "cancelled", "failed"],
  executing: ["reporting", "completed", "failed", "cancelled"],
  reporting: ["completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

export class InMemoryGjcDiscordStateStore {
  private readonly tasks = new Map<string, GjcDiscordTaskRecord>();
  private readonly questionLinks = new Map<string, GjcDiscordQuestionLinkRecord>();
  private readonly approvals = new Map<string, GjcDiscordApprovalRecord>();
  private readonly artifacts = new Map<string, GjcDiscordArtifactRecord>();
  private readonly consumedQuestionInteractionIds = new Set<string>();
  private readonly consumedAnswerSubmissionIds = new Set<string>();
  private readonly consumedApprovalInteractionIds = new Set<string>();
  private clockTick = 0;

  readonly schema = GJC_DISCORD_STATE_SCHEMA;

  createTask(input: CreateTaskInput): GjcDiscordTaskRecord {
    const now = input.now ?? this.nextTimestamp();
    const phase = input.phase ?? "received";
    assertKnownPhase(phase);
    const task: GjcDiscordTaskRecord = {
      table: "gjc_discord_tasks",
      taskId: input.taskId,
      ...(input.discordAccountId !== undefined ? { discordAccountId: input.discordAccountId } : {}),
      ...(input.discordGuildId !== undefined ? { discordGuildId: input.discordGuildId } : {}),
      discordChannelId: input.discordChannelId,
      ...(input.discordThreadId !== undefined ? { discordThreadId: input.discordThreadId } : {}),
      discordRequestMessageId: input.discordRequestMessageId,
      discordUserId: input.discordUserId,
      repoAlias: input.repoAlias,
      cwd: input.cwd,
      goalText: input.goalText,
      acceptanceCriteriaText: input.acceptanceCriteriaText,
      scopeSummary: input.scopeSummary,
      scopeCanonicalJson: input.scopeCanonicalJson,
      scopeHash: input.scopeHash,
      phase,
      ...(input.statusReason !== undefined ? { statusReason: input.statusReason } : {}),
      ...(input.gjcSessionId !== undefined ? { gjcSessionId: input.gjcSessionId } : {}),
      ...(input.activeTurnId !== undefined ? { activeTurnId: input.activeTurnId } : {}),
      ...(input.ralplanTurnId !== undefined ? { ralplanTurnId: input.ralplanTurnId } : {}),
      ...(input.executeTurnId !== undefined ? { executeTurnId: input.executeTurnId } : {}),
      approvalState: "none",
      artifactPaths: [...(input.artifactPaths ?? [])],
      createdAt: now,
      updatedAt: now,
      ...(input.recoveredAt !== undefined ? { recoveredAt: input.recoveredAt } : {}),
    };
    this.tasks.set(task.taskId, task);
    return cloneTask(task);
  }

  createQuestionLink(input: CreateQuestionLinkInput): GjcDiscordQuestionLinkRecord {
    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordQuestionLinkRecord = {
      table: "gjc_discord_question_links",
      questionLinkId: input.questionLinkId,
      taskId: input.taskId,
      questionId: input.questionId,
      turnId: input.turnId,
      sessionId: input.sessionId,
      discordMessageId: input.discordMessageId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    };
    this.questionLinks.set(record.questionLinkId, record);

    const task = this.tasks.get(record.taskId);
    if (task) {
      task.pendingQuestionId = record.questionId;
      task.discordQuestionMessageId = record.discordMessageId;
      task.updatedAt = now;
    }

    return cloneQuestionLink(record);
  }

  createApproval(input: CreateApprovalInput): GjcDiscordApprovalRecord {
    const duplicate = Array.from(this.approvals.values()).find((approval) => (
      approval.taskId === input.taskId &&
      approval.approvalTokenDigest === input.tokenDigest &&
      ACTIVE_APPROVAL_DECISIONS.has(approval.decision)
    ));
    if (duplicate) {
      throw new Error("Active approval already exists for task and token digest");
    }

    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordApprovalRecord = {
      table: "gjc_discord_approvals",
      approvalId: input.approvalId,
      taskId: input.taskId,
      approvalTokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      approvalTokenDigest: input.tokenDigest,
      planArtifactRef: input.planArtifactRef,
      planArtifactHash: input.planArtifactHash,
      scopeHash: input.scopeHash,
      scopeSummary: input.scopeSummary,
      decision: "pending",
      ...(input.discordMessageId !== undefined ? { discordMessageId: input.discordMessageId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.approvals.set(record.approvalId, record);

    const task = this.tasks.get(record.taskId);
    if (task) {
      task.approvalState = "pending";
      task.approvalTokenVersion = record.approvalTokenVersion;
      task.approvalTokenDigest = record.approvalTokenDigest;
      task.approvedPlanArtifactRef = record.planArtifactRef;
      task.approvedPlanArtifactHash = record.planArtifactHash;
      task.approvedScopeSummary = record.scopeSummary;
      task.approvedScopeHash = record.scopeHash;
      task.updatedAt = now;
    }

    return cloneApproval(record);
  }

  createArtifact(input: CreateArtifactInput): GjcDiscordArtifactRecord {
    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordArtifactRecord = {
      table: "gjc_discord_artifacts",
      artifactId: input.artifactId,
      taskId: input.taskId,
      turnId: input.turnId,
      artifactPath: input.artifactPath,
      artifactKind: input.artifactKind,
      displayLabel: input.displayLabel,
      ...(input.artifactHash !== undefined ? { artifactHash: input.artifactHash } : {}),
      ...(input.byteCapReadAt !== undefined ? { byteCapReadAt: input.byteCapReadAt } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.artifacts.set(record.artifactId, record);

    const task = this.tasks.get(record.taskId);
    if (task) {
      task.artifactPaths.push(record.artifactPath);
      task.updatedAt = now;
    }

    return cloneArtifact(record);
  }

  getTask(taskId: string): GjcDiscordTaskRecord | undefined {
    const task = this.tasks.get(taskId);
    return task ? cloneTask(task) : undefined;
  }

  getQuestionLink(questionLinkId: string): GjcDiscordQuestionLinkRecord | undefined {
    const questionLink = this.questionLinks.get(questionLinkId);
    return questionLink ? cloneQuestionLink(questionLink) : undefined;
  }

  getApproval(approvalId: string): GjcDiscordApprovalRecord | undefined {
    const approval = this.approvals.get(approvalId);
    return approval ? cloneApproval(approval) : undefined;
  }

  getArtifact(artifactId: string): GjcDiscordArtifactRecord | undefined {
    const artifact = this.artifacts.get(artifactId);
    return artifact ? cloneArtifact(artifact) : undefined;
  }

  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult {
    const task = this.tasks.get(input.taskId);
    if (!task) return { ok: false, reason: "task_not_found" };
    if (input.phase !== undefined && input.phase !== task.phase) {
      if (!VALID_PHASES.has(input.phase)) return { ok: false, reason: "invalid_phase" };
      if (!VALID_TRANSITIONS[task.phase].includes(input.phase)) {
        return { ok: false, reason: "invalid_transition", currentPhase: task.phase };
      }
      task.phase = input.phase;
    }
    const now = input.now ?? this.nextTimestamp();
    if (input.statusReason !== undefined) task.statusReason = input.statusReason;
    if (input.gjcSessionId !== undefined) task.gjcSessionId = input.gjcSessionId;
    if (input.activeTurnId !== undefined) task.activeTurnId = input.activeTurnId;
    if (input.ralplanTurnId !== undefined) task.ralplanTurnId = input.ralplanTurnId;
    if (input.executeTurnId !== undefined) task.executeTurnId = input.executeTurnId;
    task.updatedAt = now;
    if (input.recoveredAt !== undefined) task.recoveredAt = input.recoveredAt;
    return { ok: true, task: cloneTask(task) };
  }
  transitionTaskPhase(taskId: string, nextPhase: GjcDiscordTaskPhase, now = this.nextTimestamp()): TransitionResult {
    if (!VALID_PHASES.has(nextPhase)) return { ok: false, reason: "invalid_phase" };
    const task = this.tasks.get(taskId);
    if (!task) return { ok: false, reason: "task_not_found" };
    if (!VALID_TRANSITIONS[task.phase].includes(nextPhase)) {
      return { ok: false, reason: "invalid_transition", currentPhase: task.phase };
    }
    task.phase = nextPhase;
    task.updatedAt = now;
    return { ok: true, task: cloneTask(task) };
  }

  answerQuestionOnce(input: {
    questionLinkId: string;
    answerText: string;
    answerSubmissionId: string;
    discordInteractionId: string;
    answeredByDiscordUserId: string;
    now?: string;
  }): AnswerQuestionResult {
    const questionLink = this.questionLinks.get(input.questionLinkId);
    if (!questionLink) return { ok: false, shouldSubmitAnswer: false, reason: "question_not_found" };
    const task = this.tasks.get(questionLink.taskId);
    if (!task) {
      return { ok: false, shouldSubmitAnswer: false, reason: "task_not_found", questionLink: cloneQuestionLink(questionLink) };
    }
    if (this.consumedAnswerSubmissionIds.has(input.answerSubmissionId)) {
      return {
        ok: false,
        shouldSubmitAnswer: false,
        reason: "answer_submission_replayed",
        questionLink: cloneQuestionLink(questionLink),
        task: cloneTask(task),
      };
    }
    if (this.consumedQuestionInteractionIds.has(input.discordInteractionId)) {
      return {
        ok: false,
        shouldSubmitAnswer: false,
        reason: "interaction_replayed",
        questionLink: cloneQuestionLink(questionLink),
        task: cloneTask(task),
      };
    }
    if (questionLink.status !== "open") {
      return {
        ok: false,
        shouldSubmitAnswer: false,
        reason: "question_not_open",
        questionLink: cloneQuestionLink(questionLink),
        task: cloneTask(task),
      };
    }

    const now = input.now ?? this.nextTimestamp();
    this.consumedAnswerSubmissionIds.add(input.answerSubmissionId);
    this.consumedQuestionInteractionIds.add(input.discordInteractionId);
    questionLink.status = "answered";
    questionLink.answerSubmissionId = input.answerSubmissionId;
    questionLink.discordInteractionId = input.discordInteractionId;
    questionLink.answerText = input.answerText;
    questionLink.answeredByDiscordUserId = input.answeredByDiscordUserId;
    questionLink.answeredAt = now;
    questionLink.updatedAt = now;
    if (task.pendingQuestionId === questionLink.questionId) {
      task.pendingQuestionId = null;
    }
    task.updatedAt = now;
    return { ok: true, shouldSubmitAnswer: true, questionLink: cloneQuestionLink(questionLink), task: cloneTask(task) };
  }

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
  }): ApprovePlanResult {
    const approval = this.approvals.get(input.approvalId);
    if (!approval) return { ok: false, shouldExecuteDelegate: false, reason: "approval_not_found" };
    const task = this.tasks.get(approval.taskId);
    if (!task) {
      return { ok: false, shouldExecuteDelegate: false, reason: "task_not_found", approval: cloneApproval(approval) };
    }
    if (this.consumedApprovalInteractionIds.has(input.discordInteractionId)) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "interaction_replayed",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (input.authorized === false) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "unauthorized_approver",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (input.tokenVersion !== GJC_APPROVAL_TOKEN_VERSION || approval.approvalTokenVersion !== GJC_APPROVAL_TOKEN_VERSION) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "unknown_token_version",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (input.tokenDigest !== approval.approvalTokenDigest || task.approvalTokenDigest !== approval.approvalTokenDigest) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "token_digest_mismatch",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (
      (input.planArtifactRef !== undefined && input.planArtifactRef !== approval.planArtifactRef) ||
      (input.planArtifactHash !== undefined && input.planArtifactHash !== approval.planArtifactHash) ||
      (task.approvedPlanArtifactRef !== approval.planArtifactRef) ||
      (task.approvedPlanArtifactHash !== approval.planArtifactHash)
    ) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "approval_artifact_mismatch",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (
      (input.scopeHash !== undefined && input.scopeHash !== approval.scopeHash) ||
      task.approvedScopeHash !== approval.scopeHash
    ) {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "approval_scope_mismatch",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (approval.decision !== "pending") {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "approval_not_pending",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (task.approvalState !== "pending") {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "task_approval_not_pending",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }
    if (task.phase !== "awaiting_approval") {
      return {
        ok: false,
        shouldExecuteDelegate: false,
        reason: "task_not_awaiting_approval",
        approval: cloneApproval(approval),
        task: cloneTask(task),
      };
    }

    const action = input.action ?? "approve";
    const now = input.now ?? this.nextTimestamp();
    this.consumedApprovalInteractionIds.add(input.discordInteractionId);
    approval.decision = action === "approve" ? "approved" : "rejected";
    approval.approverDiscordUserId = input.approvedByDiscordUserId;
    approval.discordInteractionId = input.discordInteractionId;
    approval.decidedAt = now;
    approval.updatedAt = now;
    task.approvalState = approval.decision;
    task.approverDiscordUserId = input.approvedByDiscordUserId;
    task.updatedAt = now;

    if (action === "reject") {
      return { ok: true, shouldExecuteDelegate: false, approval: cloneApproval(approval), task: cloneTask(task) };
    }

    if (input.delegateExecuteTurnId) {
      assertDelegateExecuteTurnIsUnique(this.approvals.values(), approval.approvalId, approval.taskId);
      approval.delegateExecuteTurnId = input.delegateExecuteTurnId;
      task.executeTurnId = input.delegateExecuteTurnId;
    }
    approval.approvedAt = now;
    task.approvedAt = now;
    task.phase = "approved";
    return { ok: true, shouldExecuteDelegate: true, approval: cloneApproval(approval), task: cloneTask(task) };
  }

  completeTaskOnce(input: {
    taskId: string;
    coordinatorState: GjcCoordinatorState;
    finalResponsePayload?: unknown;
    finalStatusReportPayload?: unknown;
    finalReportMessageId: string;
    now?: string;
  }): CompleteTaskResult {
    const task = this.tasks.get(input.taskId);
    if (!task) return { ok: false, completed: false, reason: "task_not_found" };
    if (TERMINAL_TASK_PHASES.has(task.phase)) {
      return { ok: false, completed: false, reason: "already_terminal", task: cloneTask(task) };
    }
    if (!TERMINAL_COORDINATOR_STATES.has(input.coordinatorState)) {
      return { ok: false, completed: false, reason: "coordinator_state_not_terminal", task: cloneTask(task) };
    }
    if (input.finalResponsePayload === undefined && input.finalStatusReportPayload === undefined) {
      return { ok: false, completed: false, reason: "missing_final_payload", task: cloneTask(task) };
    }
    if (!input.finalReportMessageId) {
      return { ok: false, completed: false, reason: "missing_final_report_message_id", task: cloneTask(task) };
    }

    const now = input.now ?? this.nextTimestamp();
    task.terminalCoordinatorState = input.coordinatorState;
    task.terminalStatus = completionStatusForCoordinatorState(input.coordinatorState);
    task.finalResponsePresent = input.finalResponsePayload !== undefined;
    if (input.finalResponsePayload !== undefined) task.finalResponsePayload = input.finalResponsePayload;
    if (input.finalStatusReportPayload !== undefined) task.finalStatusReportPayload = input.finalStatusReportPayload;
    task.finalReportMessageId = input.finalReportMessageId;
    task.phase = completionPhaseForCoordinatorState(input.coordinatorState);
    task.updatedAt = now;
    return { ok: true, completed: true, task: cloneTask(task) };
  }

  snapshot() {
    return {
      tasks: Array.from(this.tasks.values(), cloneTask),
      questionLinks: Array.from(this.questionLinks.values(), cloneQuestionLink),
      approvals: Array.from(this.approvals.values(), cloneApproval),
      artifacts: Array.from(this.artifacts.values(), cloneArtifact),
    };
  }

  private nextTimestamp(): string {
    this.clockTick += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.clockTick)).toISOString();
  }
}

type SqliteJsonRow = { record_json: string };

type SqliteRunResult = { changes: number };

export class SqliteGjcDiscordStateStore {
  private clockTick = 0;
  readonly schema = GJC_DISCORD_STATE_SCHEMA;
  readonly db: Database;

  constructor(pathOrDatabase: string | Database = ":memory:") {
    this.db = typeof pathOrDatabase === "string" ? new Database(pathOrDatabase) : pathOrDatabase;
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  createTask(input: CreateTaskInput): GjcDiscordTaskRecord {
    const now = input.now ?? this.nextTimestamp();
    const phase = input.phase ?? "received";
    assertKnownPhase(phase);
    const task: GjcDiscordTaskRecord = {
      table: "gjc_discord_tasks",
      taskId: input.taskId,
      ...(input.discordAccountId !== undefined ? { discordAccountId: input.discordAccountId } : {}),
      ...(input.discordGuildId !== undefined ? { discordGuildId: input.discordGuildId } : {}),
      discordChannelId: input.discordChannelId,
      ...(input.discordThreadId !== undefined ? { discordThreadId: input.discordThreadId } : {}),
      discordRequestMessageId: input.discordRequestMessageId,
      discordUserId: input.discordUserId,
      repoAlias: input.repoAlias,
      cwd: input.cwd,
      goalText: input.goalText,
      acceptanceCriteriaText: input.acceptanceCriteriaText,
      scopeSummary: input.scopeSummary,
      scopeCanonicalJson: input.scopeCanonicalJson,
      scopeHash: input.scopeHash,
      phase,
      ...(input.statusReason !== undefined ? { statusReason: input.statusReason } : {}),
      ...(input.gjcSessionId !== undefined ? { gjcSessionId: input.gjcSessionId } : {}),
      ...(input.activeTurnId !== undefined ? { activeTurnId: input.activeTurnId } : {}),
      ...(input.ralplanTurnId !== undefined ? { ralplanTurnId: input.ralplanTurnId } : {}),
      ...(input.executeTurnId !== undefined ? { executeTurnId: input.executeTurnId } : {}),
      approvalState: "none",
      artifactPaths: [...(input.artifactPaths ?? [])],
      createdAt: now,
      updatedAt: now,
      ...(input.recoveredAt !== undefined ? { recoveredAt: input.recoveredAt } : {}),
    };
    this.writeTask(task);
    return cloneTask(task);
  }

  createQuestionLink(input: CreateQuestionLinkInput): GjcDiscordQuestionLinkRecord {
    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordQuestionLinkRecord = {
      table: "gjc_discord_question_links",
      questionLinkId: input.questionLinkId,
      taskId: input.taskId,
      questionId: input.questionId,
      turnId: input.turnId,
      sessionId: input.sessionId,
      discordMessageId: input.discordMessageId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    };
    this.writeQuestionLink(record);

    const task = this.getTask(input.taskId);
    if (task) {
      task.pendingQuestionId = record.questionId;
      task.discordQuestionMessageId = record.discordMessageId;
      task.updatedAt = now;
      this.writeTask(task);
    }

    return cloneQuestionLink(record);
  }

  createApproval(input: CreateApprovalInput): GjcDiscordApprovalRecord {
    const duplicate = this.db.query(
      "SELECT record_json FROM gjc_discord_approvals WHERE task_id = ? AND approval_token_digest = ? AND decision IN ('pending', 'approved') LIMIT 1",
    ).get(input.taskId, input.tokenDigest);
    if (duplicate) {
      throw new Error("Active approval already exists for task and token digest");
    }

    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordApprovalRecord = {
      table: "gjc_discord_approvals",
      approvalId: input.approvalId,
      taskId: input.taskId,
      approvalTokenVersion: GJC_APPROVAL_TOKEN_VERSION,
      approvalTokenDigest: input.tokenDigest,
      planArtifactRef: input.planArtifactRef,
      planArtifactHash: input.planArtifactHash,
      scopeHash: input.scopeHash,
      scopeSummary: input.scopeSummary,
      decision: "pending",
      ...(input.discordMessageId !== undefined ? { discordMessageId: input.discordMessageId } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.writeApproval(record);

    const task = this.getTask(record.taskId);
    if (task) {
      task.approvalState = "pending";
      task.approvalTokenVersion = record.approvalTokenVersion;
      task.approvalTokenDigest = record.approvalTokenDigest;
      task.approvedPlanArtifactRef = record.planArtifactRef;
      task.approvedPlanArtifactHash = record.planArtifactHash;
      task.approvedScopeSummary = record.scopeSummary;
      task.approvedScopeHash = record.scopeHash;
      task.updatedAt = now;
      this.writeTask(task);
    }

    return cloneApproval(record);
  }

  createArtifact(input: CreateArtifactInput): GjcDiscordArtifactRecord {
    const now = input.now ?? this.nextTimestamp();
    const record: GjcDiscordArtifactRecord = {
      table: "gjc_discord_artifacts",
      artifactId: input.artifactId,
      taskId: input.taskId,
      turnId: input.turnId,
      artifactPath: input.artifactPath,
      artifactKind: input.artifactKind,
      displayLabel: input.displayLabel,
      ...(input.artifactHash !== undefined ? { artifactHash: input.artifactHash } : {}),
      ...(input.byteCapReadAt !== undefined ? { byteCapReadAt: input.byteCapReadAt } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.writeArtifact(record);

    const task = this.getTask(record.taskId);
    if (task) {
      task.artifactPaths.push(record.artifactPath);
      task.updatedAt = now;
      this.writeTask(task);
    }

    return cloneArtifact(record);
  }

  getTask(taskId: string): GjcDiscordTaskRecord | undefined {
    return this.getJsonRecord<GjcDiscordTaskRecord>("gjc_discord_tasks", "task_id", taskId, cloneTask);
  }

  getQuestionLink(questionLinkId: string): GjcDiscordQuestionLinkRecord | undefined {
    return this.getJsonRecord<GjcDiscordQuestionLinkRecord>(
      "gjc_discord_question_links",
      "question_link_id",
      questionLinkId,
      cloneQuestionLink,
    );
  }

  getApproval(approvalId: string): GjcDiscordApprovalRecord | undefined {
    return this.getJsonRecord<GjcDiscordApprovalRecord>("gjc_discord_approvals", "approval_id", approvalId, cloneApproval);
  }

  getArtifact(artifactId: string): GjcDiscordArtifactRecord | undefined {
    return this.getJsonRecord<GjcDiscordArtifactRecord>("gjc_discord_artifacts", "artifact_id", artifactId, cloneArtifact);
  }

  recordTaskProgress(input: RecordTaskProgressInput): RecordTaskProgressResult {
    const task = this.getTask(input.taskId);
    if (!task) return { ok: false, reason: "task_not_found" };
    if (input.phase !== undefined && input.phase !== task.phase) {
      if (!VALID_PHASES.has(input.phase)) return { ok: false, reason: "invalid_phase" };
      if (!VALID_TRANSITIONS[task.phase].includes(input.phase)) {
        return { ok: false, reason: "invalid_transition", currentPhase: task.phase };
      }
      task.phase = input.phase;
    }
    const now = input.now ?? this.nextTimestamp();
    if (input.statusReason !== undefined) task.statusReason = input.statusReason;
    if (input.gjcSessionId !== undefined) task.gjcSessionId = input.gjcSessionId;
    if (input.activeTurnId !== undefined) task.activeTurnId = input.activeTurnId;
    if (input.ralplanTurnId !== undefined) task.ralplanTurnId = input.ralplanTurnId;
    if (input.executeTurnId !== undefined) task.executeTurnId = input.executeTurnId;
    if (input.recoveredAt !== undefined) task.recoveredAt = input.recoveredAt;
    task.updatedAt = now;
    this.writeTask(task);
    return { ok: true, task: cloneTask(task) };
  }
  transitionTaskPhase(taskId: string, nextPhase: GjcDiscordTaskPhase, now = this.nextTimestamp()): TransitionResult {
    if (!VALID_PHASES.has(nextPhase)) return { ok: false, reason: "invalid_phase" };
    const task = this.getTask(taskId);
    if (!task) return { ok: false, reason: "task_not_found" };
    if (!VALID_TRANSITIONS[task.phase].includes(nextPhase)) {
      return { ok: false, reason: "invalid_transition", currentPhase: task.phase };
    }
    task.phase = nextPhase;
    task.updatedAt = now;
    this.writeTask(task);
    return { ok: true, task: cloneTask(task) };
  }

  answerQuestionOnce(input: {
    questionLinkId: string;
    answerText: string;
    answerSubmissionId: string;
    discordInteractionId: string;
    answeredByDiscordUserId: string;
    now?: string;
  }): AnswerQuestionResult {
    return this.db.transaction((): AnswerQuestionResult => {
      const questionLink = this.getQuestionLink(input.questionLinkId);
      if (!questionLink) return { ok: false, shouldSubmitAnswer: false, reason: "question_not_found" };
      const task = this.getTask(questionLink.taskId);
      if (!task) {
        return { ok: false, shouldSubmitAnswer: false, reason: "task_not_found", questionLink: cloneQuestionLink(questionLink) };
      }
      if (this.questionLinkByUniqueColumn("answer_submission_id", input.answerSubmissionId)) {
        return {
          ok: false,
          shouldSubmitAnswer: false,
          reason: "answer_submission_replayed",
          questionLink: cloneQuestionLink(questionLink),
          task: cloneTask(task),
        };
      }
      if (this.questionLinkByUniqueColumn("discord_interaction_id", input.discordInteractionId)) {
        return {
          ok: false,
          shouldSubmitAnswer: false,
          reason: "interaction_replayed",
          questionLink: cloneQuestionLink(questionLink),
          task: cloneTask(task),
        };
      }
      if (questionLink.status !== "open") {
        return {
          ok: false,
          shouldSubmitAnswer: false,
          reason: "question_not_open",
          questionLink: cloneQuestionLink(questionLink),
          task: cloneTask(task),
        };
      }

      const now = input.now ?? this.nextTimestamp();
      questionLink.status = "answered";
      questionLink.answerSubmissionId = input.answerSubmissionId;
      questionLink.discordInteractionId = input.discordInteractionId;
      questionLink.answerText = input.answerText;
      questionLink.answeredByDiscordUserId = input.answeredByDiscordUserId;
      questionLink.answeredAt = now;
      questionLink.updatedAt = now;
      if (task.pendingQuestionId === questionLink.questionId) {
        task.pendingQuestionId = null;
      }
      task.updatedAt = now;

      const result = this.db.query(
        "UPDATE gjc_discord_question_links SET status = ?, answer_submission_id = ?, discord_interaction_id = ?, record_json = ?, updated_at = ? WHERE question_link_id = ? AND status = 'open'",
      ).run(
        questionLink.status,
        questionLink.answerSubmissionId,
        questionLink.discordInteractionId,
        JSON.stringify(questionLink),
        questionLink.updatedAt,
        questionLink.questionLinkId,
      ) as SqliteRunResult;
      if (result.changes !== 1) {
        const stale = this.getQuestionLink(questionLink.questionLinkId) ?? questionLink;
        return { ok: false, shouldSubmitAnswer: false, reason: "question_not_open", questionLink: stale, task: cloneTask(task) };
      }
      this.writeTask(task);
      return { ok: true, shouldSubmitAnswer: true, questionLink: cloneQuestionLink(questionLink), task: cloneTask(task) };
    })();
  }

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
  }): ApprovePlanResult {
    return this.db.transaction((): ApprovePlanResult => {
      const approval = this.getApproval(input.approvalId);
      if (!approval) return { ok: false, shouldExecuteDelegate: false, reason: "approval_not_found" };
      const task = this.getTask(approval.taskId);
      if (!task) {
        return { ok: false, shouldExecuteDelegate: false, reason: "task_not_found", approval: cloneApproval(approval) };
      }
      if (this.approvalByDiscordInteraction(input.discordInteractionId)) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "interaction_replayed",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (input.authorized === false) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "unauthorized_approver",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (input.tokenVersion !== GJC_APPROVAL_TOKEN_VERSION || approval.approvalTokenVersion !== GJC_APPROVAL_TOKEN_VERSION) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "unknown_token_version",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (input.tokenDigest !== approval.approvalTokenDigest || task.approvalTokenDigest !== approval.approvalTokenDigest) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "token_digest_mismatch",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (
        (input.planArtifactRef !== undefined && input.planArtifactRef !== approval.planArtifactRef) ||
        (input.planArtifactHash !== undefined && input.planArtifactHash !== approval.planArtifactHash) ||
        task.approvedPlanArtifactRef !== approval.planArtifactRef ||
        task.approvedPlanArtifactHash !== approval.planArtifactHash
      ) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "approval_artifact_mismatch",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (
        (input.scopeHash !== undefined && input.scopeHash !== approval.scopeHash) ||
        task.approvedScopeHash !== approval.scopeHash
      ) {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "approval_scope_mismatch",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (approval.decision !== "pending") {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "approval_not_pending",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (task.approvalState !== "pending") {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "task_approval_not_pending",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }
      if (task.phase !== "awaiting_approval") {
        return {
          ok: false,
          shouldExecuteDelegate: false,
          reason: "task_not_awaiting_approval",
          approval: cloneApproval(approval),
          task: cloneTask(task),
        };
      }

      const action = input.action ?? "approve";
      const now = input.now ?? this.nextTimestamp();
      approval.decision = action === "approve" ? "approved" : "rejected";
      approval.approverDiscordUserId = input.approvedByDiscordUserId;
      approval.discordInteractionId = input.discordInteractionId;
      approval.decidedAt = now;
      approval.updatedAt = now;
      task.approvalState = approval.decision;
      task.approverDiscordUserId = input.approvedByDiscordUserId;
      task.updatedAt = now;

      if (action === "approve") {
        if (input.delegateExecuteTurnId) {
          approval.delegateExecuteTurnId = input.delegateExecuteTurnId;
          task.executeTurnId = input.delegateExecuteTurnId;
        }
        approval.approvedAt = now;
        task.approvedAt = now;
        task.phase = "approved";
      }

      const update = this.db.query(
        "UPDATE gjc_discord_approvals SET decision = ?, discord_interaction_id = ?, delegate_execute_turn_id = ?, record_json = ?, updated_at = ? WHERE approval_id = ? AND decision = 'pending'",
      ).run(
        approval.decision,
        approval.discordInteractionId,
        approval.delegateExecuteTurnId ?? null,
        JSON.stringify(approval),
        approval.updatedAt,
        approval.approvalId,
      ) as SqliteRunResult;
      if (update.changes !== 1) {
        const stale = this.getApproval(approval.approvalId) ?? approval;
        return { ok: false, shouldExecuteDelegate: false, reason: "approval_not_pending", approval: stale, task: cloneTask(task) };
      }
      this.writeTask(task);

      if (action === "reject") {
        return { ok: true, shouldExecuteDelegate: false, approval: cloneApproval(approval), task: cloneTask(task) };
      }
      return { ok: true, shouldExecuteDelegate: true, approval: cloneApproval(approval), task: cloneTask(task) };
    })();
  }

  completeTaskOnce(input: {
    taskId: string;
    coordinatorState: GjcCoordinatorState;
    finalResponsePayload?: unknown;
    finalStatusReportPayload?: unknown;
    finalReportMessageId: string;
    now?: string;
  }): CompleteTaskResult {
    return this.db.transaction((): CompleteTaskResult => {
      const task = this.getTask(input.taskId);
      if (!task) return { ok: false, completed: false, reason: "task_not_found" };
      if (TERMINAL_TASK_PHASES.has(task.phase)) {
        return { ok: false, completed: false, reason: "already_terminal", task: cloneTask(task) };
      }
      if (!TERMINAL_COORDINATOR_STATES.has(input.coordinatorState)) {
        return { ok: false, completed: false, reason: "coordinator_state_not_terminal", task: cloneTask(task) };
      }
      if (input.finalResponsePayload === undefined && input.finalStatusReportPayload === undefined) {
        return { ok: false, completed: false, reason: "missing_final_payload", task: cloneTask(task) };
      }
      if (!input.finalReportMessageId) {
        return { ok: false, completed: false, reason: "missing_final_report_message_id", task: cloneTask(task) };
      }

      const now = input.now ?? this.nextTimestamp();
      task.terminalCoordinatorState = input.coordinatorState;
      task.terminalStatus = completionStatusForCoordinatorState(input.coordinatorState);
      task.finalResponsePresent = input.finalResponsePayload !== undefined;
      if (input.finalResponsePayload !== undefined) task.finalResponsePayload = input.finalResponsePayload;
      if (input.finalStatusReportPayload !== undefined) task.finalStatusReportPayload = input.finalStatusReportPayload;
      task.finalReportMessageId = input.finalReportMessageId;
      task.phase = completionPhaseForCoordinatorState(input.coordinatorState);
      task.updatedAt = now;

      const result = this.db.query(
        "UPDATE gjc_discord_tasks SET phase = ?, approval_state = ?, approval_token_digest = ?, record_json = ?, updated_at = ? WHERE task_id = ? AND phase NOT IN ('completed', 'failed', 'cancelled')",
      ).run(
        task.phase,
        task.approvalState,
        task.approvalTokenDigest ?? null,
        JSON.stringify(task),
        task.updatedAt,
        task.taskId,
      ) as SqliteRunResult;
      if (result.changes !== 1) {
        const stale = this.getTask(task.taskId) ?? task;
        return { ok: false, completed: false, reason: "already_terminal", task: stale };
      }
      return { ok: true, completed: true, task: cloneTask(task) };
    })();
  }

  snapshot() {
    return {
      tasks: this.allJsonRecords<GjcDiscordTaskRecord>("gjc_discord_tasks", cloneTask),
      questionLinks: this.allJsonRecords<GjcDiscordQuestionLinkRecord>("gjc_discord_question_links", cloneQuestionLink),
      approvals: this.allJsonRecords<GjcDiscordApprovalRecord>("gjc_discord_approvals", cloneApproval),
      artifacts: this.allJsonRecords<GjcDiscordArtifactRecord>("gjc_discord_artifacts", cloneArtifact),
    };
  }

  private migrate(): void {
    this.db.query(`
      CREATE TABLE IF NOT EXISTS gjc_discord_tasks (
        task_id TEXT PRIMARY KEY,
        phase TEXT NOT NULL,
        approval_state TEXT NOT NULL,
        approval_token_digest TEXT,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    this.db.query(`
      CREATE TABLE IF NOT EXISTS gjc_discord_question_links (
        question_link_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        status TEXT NOT NULL,
        answer_submission_id TEXT,
        discord_interaction_id TEXT,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    this.db.query(`
      CREATE TABLE IF NOT EXISTS gjc_discord_approvals (
        approval_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        approval_token_digest TEXT NOT NULL,
        decision TEXT NOT NULL,
        discord_interaction_id TEXT,
        delegate_execute_turn_id TEXT,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    this.db.query(`
      CREATE TABLE IF NOT EXISTS gjc_discord_artifacts (
        artifact_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        artifact_path TEXT NOT NULL,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    this.db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gjc_discord_question_links_answer_submission_unique
      ON gjc_discord_question_links(answer_submission_id)
      WHERE answer_submission_id IS NOT NULL
    `).run();
    this.db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gjc_discord_question_links_interaction_unique
      ON gjc_discord_question_links(discord_interaction_id)
      WHERE discord_interaction_id IS NOT NULL
    `).run();
    this.db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gjc_discord_approvals_interaction_unique
      ON gjc_discord_approvals(discord_interaction_id)
      WHERE discord_interaction_id IS NOT NULL
    `).run();
    this.db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gjc_discord_approvals_active_token_unique
      ON gjc_discord_approvals(task_id, approval_token_digest)
      WHERE decision IN ('pending', 'approved')
    `).run();
    this.db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS gjc_discord_approvals_execute_turn_unique
      ON gjc_discord_approvals(task_id)
      WHERE delegate_execute_turn_id IS NOT NULL
    `).run();
  }

  private writeTask(task: GjcDiscordTaskRecord): void {
    this.db.query(`
      INSERT INTO gjc_discord_tasks (task_id, phase, approval_state, approval_token_digest, record_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(task_id) DO UPDATE SET
        phase = excluded.phase,
        approval_state = excluded.approval_state,
        approval_token_digest = excluded.approval_token_digest,
        record_json = excluded.record_json,
        updated_at = excluded.updated_at
    `).run(
      task.taskId,
      task.phase,
      task.approvalState,
      task.approvalTokenDigest ?? null,
      JSON.stringify(task),
      task.updatedAt,
    );
  }

  private writeQuestionLink(questionLink: GjcDiscordQuestionLinkRecord): void {
    this.db.query(`
      INSERT INTO gjc_discord_question_links (
        question_link_id, task_id, question_id, status, answer_submission_id, discord_interaction_id, record_json, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(question_link_id) DO UPDATE SET
        task_id = excluded.task_id,
        question_id = excluded.question_id,
        status = excluded.status,
        answer_submission_id = excluded.answer_submission_id,
        discord_interaction_id = excluded.discord_interaction_id,
        record_json = excluded.record_json,
        updated_at = excluded.updated_at
    `).run(
      questionLink.questionLinkId,
      questionLink.taskId,
      questionLink.questionId,
      questionLink.status,
      questionLink.answerSubmissionId ?? null,
      questionLink.discordInteractionId ?? null,
      JSON.stringify(questionLink),
      questionLink.updatedAt,
    );
  }

  private writeApproval(approval: GjcDiscordApprovalRecord): void {
    this.db.query(`
      INSERT INTO gjc_discord_approvals (
        approval_id, task_id, approval_token_digest, decision, discord_interaction_id, delegate_execute_turn_id, record_json, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(approval_id) DO UPDATE SET
        task_id = excluded.task_id,
        approval_token_digest = excluded.approval_token_digest,
        decision = excluded.decision,
        discord_interaction_id = excluded.discord_interaction_id,
        delegate_execute_turn_id = excluded.delegate_execute_turn_id,
        record_json = excluded.record_json,
        updated_at = excluded.updated_at
    `).run(
      approval.approvalId,
      approval.taskId,
      approval.approvalTokenDigest,
      approval.decision,
      approval.discordInteractionId ?? null,
      approval.delegateExecuteTurnId ?? null,
      JSON.stringify(approval),
      approval.updatedAt,
    );
  }

  private writeArtifact(artifact: GjcDiscordArtifactRecord): void {
    this.db.query(`
      INSERT INTO gjc_discord_artifacts (artifact_id, task_id, artifact_path, record_json, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(artifact_id) DO UPDATE SET
        task_id = excluded.task_id,
        artifact_path = excluded.artifact_path,
        record_json = excluded.record_json,
        updated_at = excluded.updated_at
    `).run(
      artifact.artifactId,
      artifact.taskId,
      artifact.artifactPath,
      JSON.stringify(artifact),
      artifact.updatedAt,
    );
  }

  private questionLinkByUniqueColumn(column: "answer_submission_id" | "discord_interaction_id", value: string): GjcDiscordQuestionLinkRecord | undefined {
    const row = this.db.query(`SELECT record_json FROM gjc_discord_question_links WHERE ${column} = ? LIMIT 1`).get(value) as SqliteJsonRow | null;
    return row ? cloneQuestionLink(JSON.parse(row.record_json) as GjcDiscordQuestionLinkRecord) : undefined;
  }

  private approvalByDiscordInteraction(discordInteractionId: string): GjcDiscordApprovalRecord | undefined {
    const row = this.db.query(
      "SELECT record_json FROM gjc_discord_approvals WHERE discord_interaction_id = ? LIMIT 1",
    ).get(discordInteractionId) as SqliteJsonRow | null;
    return row ? cloneApproval(JSON.parse(row.record_json) as GjcDiscordApprovalRecord) : undefined;
  }

  private getJsonRecord<T>(table: string, idColumn: string, id: string, clone: (record: T) => T): T | undefined {
    const row = this.db.query(`SELECT record_json FROM ${table} WHERE ${idColumn} = ? LIMIT 1`).get(id) as SqliteJsonRow | null;
    return row ? clone(JSON.parse(row.record_json) as T) : undefined;
  }

  private allJsonRecords<T>(table: string, clone: (record: T) => T): T[] {
    const rows = this.db.query(`SELECT record_json FROM ${table} ORDER BY updated_at, rowid`).all() as SqliteJsonRow[];
    return rows.map((row) => clone(JSON.parse(row.record_json) as T));
  }

  private nextTimestamp(): string {
    this.clockTick += 1;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, this.clockTick)).toISOString();
  }
}
function assertKnownPhase(phase: GjcDiscordTaskPhase): void {
  if (!VALID_PHASES.has(phase)) throw new Error(`Unknown GJC Discord task phase: ${phase}`);
}

function assertDelegateExecuteTurnIsUnique(
  approvals: Iterable<GjcDiscordApprovalRecord>,
  currentApprovalId: string,
  taskId: string,
): void {
  for (const approval of approvals) {
    if (
      approval.approvalId !== currentApprovalId &&
      approval.taskId === taskId &&
      approval.delegateExecuteTurnId
    ) {
      throw new Error("Delegate execute turn id already exists for task");
    }
  }
}

function completionStatusForCoordinatorState(state: GjcCoordinatorState): GjcTerminalStatus {
  if (state === "failed") return "failed";
  if (state === "cancelled" || state === "canceled") return "cancelled";
  return "completed";
}

function completionPhaseForCoordinatorState(state: GjcCoordinatorState): GjcDiscordTaskPhase {
  return completionStatusForCoordinatorState(state);
}

function cloneTask(task: GjcDiscordTaskRecord): GjcDiscordTaskRecord {
  return { ...task, artifactPaths: [...task.artifactPaths] };
}

function cloneQuestionLink(questionLink: GjcDiscordQuestionLinkRecord): GjcDiscordQuestionLinkRecord {
  return { ...questionLink };
}

function cloneApproval(approval: GjcDiscordApprovalRecord): GjcDiscordApprovalRecord {
  return { ...approval };
}

function cloneArtifact(artifact: GjcDiscordArtifactRecord): GjcDiscordArtifactRecord {
  return { ...artifact };
}
