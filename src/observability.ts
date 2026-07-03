import type { GjcDiscordConfig } from "./config";
import type { ReadinessResult } from "./smoke";

export type GjcDiscordObservabilityEventKind =
  | "source_gate_result"
  | "smoke_result"
  | "phase_transition"
  | "mcp_call"
  | "token_rejection"
  | "duplicate_suppressed"
  | "approval"
  | "execution"
  | "final_report"
  | "recovery_action";

export type GjcDiscordObservabilityLevel = "info" | "warn" | "error";

export interface GjcDiscordObservabilityEvent {
  at: string;
  kind: GjcDiscordObservabilityEventKind;
  level: GjcDiscordObservabilityLevel;
  fields: Record<string, unknown>;
}

export interface GjcDiscordSmokeObservation {
  category: "contract" | "fake_lifecycle" | "optional_live";
  ok: boolean;
  errors: string[];
  at: string;
}

export interface GjcDiscordSourceGateObservation {
  optionSelected: "A-in-process" | "B-sidecar" | "NO-GO" | string;
  goNoGo: "GO" | "NO-GO" | string;
  decisionRecordRef?: string;
  at: string;
}

export interface GjcDiscordHealthStatus {
  enabled: boolean;
  enabledReason: string;
  selectedOption: string;
  stage0Decision: string;
  stage0DecisionRecordRef?: string;
  lastSmokeResult?: GjcDiscordSmokeObservation;
  metrics: Record<string, number>;
  recentEvents: GjcDiscordObservabilityEvent[];
}

export interface GjcDiscordObservabilitySnapshot {
  events: GjcDiscordObservabilityEvent[];
  metrics: Record<string, number>;
  lastSmokeResult?: GjcDiscordSmokeObservation;
  lastSourceGateResult?: GjcDiscordSourceGateObservation;
}

export class GjcDiscordObservability {
  private readonly events: GjcDiscordObservabilityEvent[] = [];
  private readonly metrics = new Map<string, number>();
  private lastSmokeResult?: GjcDiscordSmokeObservation;
  private lastSourceGateResult?: GjcDiscordSourceGateObservation;

  constructor(private readonly options: { maxEvents?: number; now?: () => string } = {}) {}

  record(kind: GjcDiscordObservabilityEventKind, fields: Record<string, unknown> = {}, level: GjcDiscordObservabilityLevel = "info"): GjcDiscordObservabilityEvent {
    const event: GjcDiscordObservabilityEvent = {
      at: this.now(),
      kind,
      level,
      fields: sanitizeFields(fields),
    };
    this.events.push(event);
    const maxEvents = this.options.maxEvents ?? 200;
    while (this.events.length > maxEvents) this.events.shift();
    this.increment(`events.${kind}`);
    if (level === "warn" || level === "error") this.increment(`events.${kind}.${level}`);
    return event;
  }

  recordSourceGateResult(input: Omit<GjcDiscordSourceGateObservation, "at">): GjcDiscordSourceGateObservation {
    const observation = { ...input, at: this.now() };
    this.lastSourceGateResult = observation;
    this.record("source_gate_result", observation, observation.goNoGo === "GO" ? "info" : "error");
    this.increment(`source_gate.${String(observation.goNoGo).toLowerCase()}`);
    return observation;
  }

  recordSmokeResult(category: GjcDiscordSmokeObservation["category"], result: ReadinessResult): GjcDiscordSmokeObservation {
    const observation: GjcDiscordSmokeObservation = {
      category,
      ok: result.ok,
      errors: result.errors.map((error) => sanitizeText(error)),
      at: this.now(),
    };
    this.lastSmokeResult = observation;
    this.record("smoke_result", observation, result.ok ? "info" : "error");
    this.increment(`smoke.${category}.${result.ok ? "ok" : "failed"}`);
    return observation;
  }

  recordPhaseTransition(fields: { taskId: string; from?: string; to: string; reason?: string }): void {
    this.record("phase_transition", fields);
    this.increment(`phase.${fields.to}`);
  }

  recordMcpCall(fields: { tool: string; mutationClass?: string; ok: boolean; durationMs?: number; errorCode?: string }): void {
    this.record("mcp_call", fields, fields.ok ? "info" : "error");
    this.increment(`mcp.${fields.tool}.${fields.ok ? "ok" : "failed"}`);
  }

  recordTokenRejection(fields: { taskId?: string; reason: string; tokenDigest?: string; version?: string }): void {
    this.record("token_rejection", fields, "warn");
    this.increment(`token_rejection.${fields.reason}`);
  }

  recordDuplicateSuppressed(fields: { taskId?: string; duplicateKind: "answer" | "approval" | "interaction" | string; reason: string }): void {
    this.record("duplicate_suppressed", fields, "warn");
    this.increment(`duplicates.${fields.duplicateKind}`);
  }

  recordApproval(fields: { taskId: string; decision: string; approverDiscordUserId?: string; ok: boolean; reason?: string }): void {
    this.record("approval", fields, fields.ok ? "info" : "warn");
    this.increment(`approval.${fields.decision}.${fields.ok ? "ok" : "failed"}`);
  }

  recordExecution(fields: { taskId: string; state: "started" | "terminal" | "non_terminal" | "failed" | string; executeTurnId?: string; reason?: string }): void {
    this.record("execution", fields, fields.state === "failed" ? "error" : "info");
    this.increment(`execution.${fields.state}`);
  }

  recordFinalReport(fields: { taskId: string; state: "delivered" | "failed" | "blocked" | string; finalReportMessageId?: string; reason?: string }): void {
    this.record("final_report", fields, fields.state === "failed" ? "error" : "info");
    this.increment(`final_report.${fields.state}`);
  }

  recordRecoveryAction(fields: { taskId: string; action: string; phase?: string; reason?: string }): void {
    this.record("recovery_action", fields);
    this.increment(`recovery.${fields.action}`);
  }

  snapshot(): GjcDiscordObservabilitySnapshot {
    return {
      events: this.events.map((event) => ({ ...event, fields: { ...event.fields } })),
      metrics: Object.fromEntries(this.metrics.entries()),
      ...(this.lastSmokeResult ? { lastSmokeResult: { ...this.lastSmokeResult, errors: [...this.lastSmokeResult.errors] } } : {}),
      ...(this.lastSourceGateResult ? { lastSourceGateResult: { ...this.lastSourceGateResult } } : {}),
    };
  }

  private increment(name: string, amount = 1): void {
    this.metrics.set(name, (this.metrics.get(name) ?? 0) + amount);
  }

  private now(): string {
    return this.options.now?.() ?? new Date().toISOString();
  }
}

export function createGjcDiscordObservability(options?: { maxEvents?: number; now?: () => string }): GjcDiscordObservability {
  return new GjcDiscordObservability(options);
}

export function buildGjcDiscordHealthStatus(input: {
  config: GjcDiscordConfig;
  observability?: GjcDiscordObservability;
  sourceGate?: GjcDiscordSourceGateObservation;
}): GjcDiscordHealthStatus {
  const snapshot = input.observability?.snapshot();
  const sourceGate = input.sourceGate ?? snapshot?.lastSourceGateResult;
  return {
    enabled: input.config.enabled,
    enabledReason: input.config.enabled ? "enabled" : "disabled by configuration",
    selectedOption: sourceGate?.optionSelected ?? "unknown",
    stage0Decision: sourceGate?.goNoGo ?? "unknown",
    ...(sourceGate?.decisionRecordRef ? { stage0DecisionRecordRef: sourceGate.decisionRecordRef } : {}),
    ...(snapshot?.lastSmokeResult ? { lastSmokeResult: snapshot.lastSmokeResult } : {}),
    metrics: snapshot?.metrics ?? {},
    recentEvents: snapshot?.events.slice(-25) ?? [],
  };
}

export function renderGjcDiscordHealthStatus(status: GjcDiscordHealthStatus): string {
  const smoke = status.lastSmokeResult
    ? `${status.lastSmokeResult.category}:${status.lastSmokeResult.ok ? "ok" : "failed"}`
    : "none";
  return [
    `GJC Discord connector ${status.enabled ? "enabled" : "disabled"} (${status.enabledReason}).`,
    `stage0=${status.stage0Decision}; option=${status.selectedOption}; last_smoke=${smoke}.`,
  ].join(" ");
}

export function isGjcStatusRequest(input: unknown): boolean {
  if (typeof input === "string") return /^(?:\/gjc\s+)?(?:status|health)\s*$/i.test(input.trim());
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const record = input as Record<string, unknown>;
  return record.status === true || record.health === true || record.command === "status" || record.command === "health";
}

const REDACTED = "[redacted]";
const MAX_STRING_LENGTH = 500;
const SECRET_KEY_PATTERN = /(secret|token|password|authorization|api[_-]?key|private[_-]?key)/i;
const BODY_KEY_PATTERN = /(artifact.*body|artifact.*content|raw.*artifact|prompt|body|content)/i;
const SECRET_TEXT_PATTERN = /\b(secret|token|password|authorization|api[_-]?key|private[_-]?key)\s*[:=]\s*[^\s,;]+/gi;
const BEARER_TEXT_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const HIGH_ENTROPY_TEXT_PATTERN = /\b[A-Za-z0-9_-]{32,}\b/g;

function sanitizeFields(fields: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    sanitized[key] = sanitizeValue(key, value);
  }
  return sanitized;
}

function sanitizeValue(key: string, value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (SECRET_KEY_PATTERN.test(key) || BODY_KEY_PATTERN.test(key)) return REDACTED;
  if (typeof value === "string") return sanitizeText(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(key, item));
  if (typeof value === "object") return sanitizeFields(value as Record<string, unknown>);
  return String(value);
}

function sanitizeText(input: string): string {
  const redacted = input
    .replace(BEARER_TEXT_PATTERN, "Bearer [redacted]")
    .replace(SECRET_TEXT_PATTERN, (_match, key: string) => `${key}=[redacted]`)
    .replace(HIGH_ENTROPY_TEXT_PATTERN, "[redacted-token]");
  return redacted.length > MAX_STRING_LENGTH ? `${redacted.slice(0, MAX_STRING_LENGTH)}…[truncated]` : redacted;
}
