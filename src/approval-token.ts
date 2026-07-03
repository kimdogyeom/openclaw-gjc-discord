import { createHash, timingSafeEqual } from "node:crypto";

export const APPROVAL_TOKEN_VERSION = "gjc-approval-v1" as const;
export const APPROVAL_CALLBACK_KIND = "gjc_plan_approval" as const;

export const APPROVAL_SCOPE_FIELDS = [
  "version",
  "task_id",
  "repo_alias",
  "cwd",
  "goal_text",
  "acceptance_criteria_text",
  "scope_summary",
  "ralplan_turn_id",
  "plan_artifact_ref",
  "plan_artifact_hash",
] as const;

export type ApprovalScopeField = typeof APPROVAL_SCOPE_FIELDS[number];

export type ApprovalAction = "approve" | "reject";
export type PlanArtifactHashSource = "metadata" | "exact_text" | "ref_only";

export interface ApprovalScope {
  version: typeof APPROVAL_TOKEN_VERSION;
  task_id: string;
  repo_alias: string;
  cwd: string;
  goal_text: string;
  acceptance_criteria_text: string;
  scope_summary: string;
  ralplan_turn_id: string;
  plan_artifact_ref: string;
  plan_artifact_hash: string;
}

export interface PlanArtifactHashInput {
  planArtifactRef: string;
  metadataHash?: string | null;
  exactText?: string | null;
}

export interface SelectedPlanArtifactHash {
  planArtifactHash: string;
  source: PlanArtifactHashSource;
  caveat?: string;
}

export interface ApprovalCallbackPayload {
  kind: typeof APPROVAL_CALLBACK_KIND;
  v: typeof APPROVAL_TOKEN_VERSION;
  task: string;
  tok: string;
  act: ApprovalAction;
}

export class ApprovalTokenError extends Error {
  readonly code:
    | "unknown_version"
    | "hash_mismatch"
    | "invalid_scope"
    | "invalid_artifact_hash"
    | "invalid_callback_payload";

  constructor(code: ApprovalTokenError["code"], message: string) {
    super(message);
    this.name = "ApprovalTokenError";
    this.code = code;
  }
}

const HASH_PATTERN = /^[a-f0-9]{64}$/;
const HASH_WITH_ALGORITHM_PATTERN = /^(?:sha256:)?([a-f0-9]{64})$/i;
const MAX_CALLBACK_TASK_LENGTH = 64;
const MAX_CALLBACK_TOKEN_LENGTH = 64;
const MAX_CALLBACK_ACTION_LENGTH = 16;

export function normalizeLineEndings(input: string): string {
  return input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function canonicalizeApprovalScopeField(field: ApprovalScopeField, value: string): string {
  const normalized = normalizeLineEndings(value);
  if (field === "goal_text" || field === "acceptance_criteria_text" || field === "scope_summary") {
    return normalized.trim();
  }
  return normalized;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function stableSortedJson(value: Record<string, string>): string {
  const sorted: Record<string, string> = {};
  for (const key of Object.keys(value).sort()) {
    sorted[key] = value[key]!;
  }
  return JSON.stringify(sorted);
}

export function canonicalizeApprovalScope(input: Record<string, unknown>): ApprovalScope {
  const scope: Partial<Record<ApprovalScopeField, string>> = {};
  for (const field of APPROVAL_SCOPE_FIELDS) {
    const value = input[field];
    if (typeof value !== "string") {
      throw new ApprovalTokenError("invalid_scope", `Approval scope field ${field} must be a string`);
    }
    scope[field] = canonicalizeApprovalScopeField(field, value);
  }

  if (scope.version !== APPROVAL_TOKEN_VERSION) {
    throw new ApprovalTokenError("unknown_version", `Unsupported approval token version: ${scope.version}`);
  }

  return scope as ApprovalScope;
}

export function encodeApprovalScope(scope: Record<string, unknown>): string {
  const canonical = canonicalizeApprovalScope(scope);
  const approvedFieldsOnly: Record<string, string> = {};
  for (const field of APPROVAL_SCOPE_FIELDS) {
    approvedFieldsOnly[field] = canonical[field];
  }
  return stableSortedJson(approvedFieldsOnly);
}

export function createScopeHash(scope: Record<string, unknown>): string {
  return sha256Hex(encodeApprovalScope(scope));
}

export function selectPlanArtifactHash(input: PlanArtifactHashInput): SelectedPlanArtifactHash {
  const metadataHash = normalizeOptionalHash(input.metadataHash);
  if (metadataHash) {
    return {
      planArtifactHash: metadataHash,
      source: "metadata",
    };
  }

  if (typeof input.exactText === "string") {
    return {
      planArtifactHash: sha256Hex(input.exactText),
      source: "exact_text",
    };
  }

  const ref = requiredNonEmptyString(input.planArtifactRef, "planArtifactRef");
  return {
    planArtifactHash: sha256Hex(ref),
    source: "ref_only",
    caveat: "Plan artifact bytes were unavailable; hash commits only to the artifact reference.",
  };
}

export function createApprovalTokenDigest(scope: Record<string, unknown>): string {
  const canonical = canonicalizeApprovalScope(scope);
  const scopeHash = createScopeHash(canonical);
  return sha256Hex([
    APPROVAL_TOKEN_VERSION,
    canonical.task_id,
    canonical.plan_artifact_ref,
    canonical.plan_artifact_hash,
    scopeHash,
  ].join("\n"));
}

export function buildApprovalCallbackPayload(input: {
  taskId: string;
  tokenDigest: string;
  action: ApprovalAction;
}): ApprovalCallbackPayload {
  const task = requiredNonEmptyString(input.taskId, "taskId");
  if (task.length > MAX_CALLBACK_TASK_LENGTH) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback task id is too long");
  }
  const tok = normalizeHash(input.tokenDigest, "tokenDigest");
  if (tok.length > MAX_CALLBACK_TOKEN_LENGTH) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback token is too long");
  }
  if (!isApprovalAction(input.action)) {
    throw new ApprovalTokenError("invalid_callback_payload", `Unsupported approval action: ${String(input.action)}`);
  }
  if (input.action.length > MAX_CALLBACK_ACTION_LENGTH) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback action is too long");
  }
  return {
    kind: APPROVAL_CALLBACK_KIND,
    v: APPROVAL_TOKEN_VERSION,
    task,
    tok,
    act: input.action,
  };
}

export function parseApprovalCallbackPayload(input: unknown): ApprovalCallbackPayload {
  const payload = typeof input === "string" ? parseJsonObject(input) : input;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback payload must be an object");
  }
  const record = payload as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const expectedKeys = ["act", "kind", "task", "tok", "v"];
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback payload shape is invalid");
  }
  if (record.kind !== APPROVAL_CALLBACK_KIND) {
    throw new ApprovalTokenError("invalid_callback_payload", "Approval callback kind is invalid");
  }
  if (record.v !== APPROVAL_TOKEN_VERSION) {
    throw new ApprovalTokenError("unknown_version", `Unsupported approval callback version: ${String(record.v)}`);
  }
  const task = requiredBoundedString(record.task, "task", MAX_CALLBACK_TASK_LENGTH);
  const tok = normalizeHash(record.tok, "tok");
  const act = requiredBoundedString(record.act, "act", MAX_CALLBACK_ACTION_LENGTH);
  if (!isApprovalAction(act)) {
    throw new ApprovalTokenError("invalid_callback_payload", `Unsupported approval action: ${act}`);
  }
  return {
    kind: APPROVAL_CALLBACK_KIND,
    v: APPROVAL_TOKEN_VERSION,
    task,
    tok,
    act,
  };
}

export function rejectUnknownApprovalVersion(version: unknown): void {
  if (version !== APPROVAL_TOKEN_VERSION) {
    throw new ApprovalTokenError("unknown_version", `Unsupported approval token version: ${String(version)}`);
  }
}

export function rejectApprovalHashMismatch(expectedTokenDigest: string, actualTokenDigest: string): void {
  const expected = normalizeHash(expectedTokenDigest, "expectedTokenDigest");
  const actual = normalizeHash(actualTokenDigest, "actualTokenDigest");
  if (!safeEqual(expected, actual)) {
    throw new ApprovalTokenError("hash_mismatch", "Approval token digest does not match the canonical scope");
  }
}

export function assertApprovalTokenForScope(scope: Record<string, unknown>, tokenDigest: string): void {
  rejectApprovalHashMismatch(createApprovalTokenDigest(scope), tokenDigest);
}

function normalizeOptionalHash(input: string | null | undefined): string | undefined {
  if (input === undefined || input === null || String(input).trim() === "") return undefined;
  return normalizeHash(input, "metadataHash");
}

function normalizeHash(input: unknown, field: string): string {
  const value = requiredNonEmptyString(input, field).trim();
  const match = value.match(HASH_WITH_ALGORITHM_PATTERN);
  if (!match) {
    throw new ApprovalTokenError("invalid_artifact_hash", `${field} must be a SHA-256 hex digest`);
  }
  return match[1]!.toLowerCase();
}

function requiredNonEmptyString(input: unknown, field: string): string {
  if (typeof input !== "string" || input.length === 0) {
    throw new ApprovalTokenError("invalid_callback_payload", `${field} must be a non-empty string`);
  }
  return input;
}

function requiredBoundedString(input: unknown, field: string, maxLength: number): string {
  const value = requiredNonEmptyString(input, field);
  if (value.length > maxLength) {
    throw new ApprovalTokenError("invalid_callback_payload", `${field} exceeds ${maxLength} characters`);
  }
  return value;
}

function parseJsonObject(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch (error) {
    throw new ApprovalTokenError(
      "invalid_callback_payload",
      `Approval callback payload is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function isApprovalAction(input: unknown): input is ApprovalAction {
  return input === "approve" || input === "reject";
}

function safeEqual(expected: string, actual: string): boolean {
  if (!HASH_PATTERN.test(expected) || !HASH_PATTERN.test(actual)) return false;
  const expectedBuffer = Buffer.from(expected, "hex");
  const actualBuffer = Buffer.from(actual, "hex");
  return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);
}
