import {
  normalizeRepoAliasName,
  resolveGjcDiscordConfig,
  type GjcDiscordConfig,
  type RawGjcDiscordConfig,
} from "./config";
import {
  buildGjcDiscordHealthStatus,
  isGjcStatusRequest,
  renderGjcDiscordHealthStatus,
  type GjcDiscordObservability,
  type GjcDiscordSourceGateObservation,
} from "./observability";

export type GjcRequestPhase = "deep_interview_proposed" | "ralplan_running";
export type GjcRequestField = "repo" | "goal" | "acceptance_criteria" | "scope";

export interface ParsedGjcCommand {
  repoAlias?: string;
  goalText?: string;
  acceptanceCriteriaText?: string;
  scopeText?: string;
  rawText: string;
}

export interface ResolvedRepoAlias {
  repoAlias: string;
  cwd: string;
}

export interface GjcTriageResult {
  phase: GjcRequestPhase;
  parsed: ParsedGjcCommand;
  missingFields: GjcRequestField[];
  repo?: ResolvedRepoAlias;
  coordinatorMutation: false;
}

export class GjcCommandError extends Error {
  readonly code:
    | "raw_path_rejected"
    | "unknown_repo_alias"
    | "invalid_command_input";

  constructor(code: GjcCommandError["code"], message: string) {
    super(message);
    this.name = "GjcCommandError";
    this.code = code;
  }
}

export interface GjcCommandContext {
  args?: unknown;
  arguments?: unknown;
  options?: unknown;
}

const FIELD_ALIASES: Record<string, Exclude<GjcRequestField, "acceptance_criteria"> | "acceptance_criteria"> = {
  repo: "repo",
  goal: "goal",
  acceptance: "acceptance_criteria",
  acceptance_criteria: "acceptance_criteria",
  criteria: "acceptance_criteria",
  scope: "scope",
};

const FIELD_PATTERN = /(?:^|\s)(repo|goal|acceptance_criteria|acceptance|criteria|scope):/gi;

export function parseGjcCommandInput(input: unknown): ParsedGjcCommand {
  if (typeof input === "string") return parseGjcCommandText(input);
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return parseGjcCommandObject(input as Record<string, unknown>);
  }
  throw new GjcCommandError("invalid_command_input", "GJC command input must be text or a structured argument object");
}

export function resolveRepoAlias(config: GjcDiscordConfig, aliasInput: unknown): ResolvedRepoAlias {
  const repoAlias = normalizeRepoAliasName(aliasInput, "repo");
  const cwd = config.repoAliases[repoAlias];
  if (!cwd) {
    throw new GjcCommandError("unknown_repo_alias", `Unknown repo alias: ${repoAlias}`);
  }
  return { repoAlias, cwd };
}

export function triageGjcCommand(parsed: ParsedGjcCommand, config: GjcDiscordConfig): GjcTriageResult {
  const missingFields: GjcRequestField[] = [];
  if (!parsed.repoAlias) missingFields.push("repo");
  if (!parsed.goalText) missingFields.push("goal");
  if (!parsed.acceptanceCriteriaText) missingFields.push("acceptance_criteria");
  if (!parsed.scopeText) missingFields.push("scope");

  const repo = parsed.repoAlias ? resolveRepoAlias(config, parsed.repoAlias) : undefined;
  return {
    phase: missingFields.length === 0 ? "ralplan_running" : "deep_interview_proposed",
    parsed,
    missingFields,
    ...(repo ? { repo } : {}),
    coordinatorMutation: false,
  };
}

export function parseAndTriageGjcCommand(input: unknown, config: GjcDiscordConfig): GjcTriageResult {
  return triageGjcCommand(parseGjcCommandInput(input), config);
}

export interface CreateGjcCommandOptions {
  resolveConfig: () => GjcDiscordConfig;
  observability?: GjcDiscordObservability;
  sourceGate?: GjcDiscordSourceGateObservation;
}

export function createGjcCommand(options: CreateGjcCommandOptions) {
  return {
    name: "gjc",
    description: "Plan and execute a GJC workflow through the Coordinator MCP bridge.",
    ownership: "reserved",
    acceptsArgs: true,
    requireAuth: true,
    handler(ctx: GjcCommandContext) {
      const config = options.resolveConfig();
      const input = extractCommandInput(ctx);
      if (isGjcHelpRequest(input)) {
        const aliases = Object.keys(config.repoAliases).sort();
        return {
          text: renderGjcDiscordHelp(config),
          data: {
            command: "help",
            repoAliases: aliases,
            requiredFields: ["repo", "goal", "acceptance_criteria", "scope"],
          },
        };
      }
      if (isGjcStatusRequest(input)) {
        const status = buildGjcDiscordHealthStatus({
          config,
          observability: options.observability,
          sourceGate: options.sourceGate,
        });
        return { text: renderGjcDiscordHealthStatus(status), data: status };
      }
      if (!config.enabled) {
        return { text: "GJC Discord connector is disabled." };
      }

      try {
        const result = parseAndTriageGjcCommand(input, config);
        return { text: renderGjcTriageResult(result), data: result };
      } catch (error) {
        return { text: `GJC request rejected: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
  };
}

export function renderGjcTriageResult(result: GjcTriageResult): string {
  if (result.phase === "ralplan_running") {
    return `GJC request accepted for repo:${result.repo?.repoAlias}; phase=ralplan_running.`;
  }
  return `GJC request needs clarification; phase=deep_interview_proposed; missing=${result.missingFields.join(",") || "none"}.`;
}

export function renderGjcDiscordHelp(config: GjcDiscordConfig): string {
  const aliases = Object.keys(config.repoAliases).sort();
  const aliasList = aliases.length > 0 ? aliases.join(", ") : "(설정된 alias 없음)";
  const exampleAlias = aliases[0] ?? "commerce_be";
  return [
    "GJC Discord 사용법",
    "상태: /gjc status 또는 /gjc health",
    "도움말: /gjc help",
    '요청: /gjc repo:<alias> goal:"<목표>" acceptance:"<완료조건>" scope:"<작업범위>"',
    `repo alias: ${aliasList}`,
    "필수 필드: repo, goal, acceptance(또는 acceptance_criteria/criteria), scope",
    `예시: /gjc repo:${exampleAlias} goal:"결제 실패 처리 수정" acceptance:"관련 테스트 통과" scope:"payment flow"`,
    "주의: repo에는 alias만 입력하세요. 절대경로는 거부됩니다.",
  ].join("\n");
}

export function isGjcHelpRequest(input: unknown): boolean {
  if (typeof input === "string") return /^(?:\/gjc\s+)?help\s*$/i.test(input.trim());
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const record = input as Record<string, unknown>;
  return record.help === true || record.command === "help";
}

function parseGjcCommandObject(input: Record<string, unknown>): ParsedGjcCommand {
  const repoAlias = optionalAlias(input.repo ?? input.repoAlias, "repo");
  return {
    ...(repoAlias ? { repoAlias } : {}),
    ...optionalTextField(input.goal ?? input.goalText, "goalText"),
    ...optionalTextField(
      input.acceptance_criteria ?? input.acceptanceCriteria ?? input.acceptanceCriteriaText,
      "acceptanceCriteriaText",
    ),
    ...optionalTextField(input.scope ?? input.scopeText, "scopeText"),
    rawText: JSON.stringify(input),
  };
}

function parseGjcCommandText(input: string): ParsedGjcCommand {
  const rawText = input.trim().replace(/^\/gjc\b\s*/i, "");
  const matches = Array.from(rawText.matchAll(FIELD_PATTERN));
  if (matches.length === 0) return { rawText };

  const fields: Partial<Record<GjcRequestField, string>> = {};
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]!;
    const key = FIELD_ALIASES[match[1]!.toLowerCase()];
    const valueStart = match.index! + match[0]!.length;
    const valueEnd = matches[index + 1]?.index ?? rawText.length;
    const value = stripOuterQuotes(rawText.slice(valueStart, valueEnd).trim());
    if (value) {
      if (key === "repo") {
        const { alias, trailingGoal } = splitRepoValue(value);
        fields.repo = alias;
        if (trailingGoal && !fields.goal) fields.goal = trailingGoal;
      } else {
        fields[key] = value;
      }
    }
  }

  const repoAlias = optionalAlias(fields.repo, "repo");
  const trailingGoal = inferTrailingGoal(rawText, matches, fields.goal);
  return {
    ...(repoAlias ? { repoAlias } : {}),
    ...(trailingGoal ? { goalText: trailingGoal } : {}),
    ...optionalTextField(fields.acceptance_criteria, "acceptanceCriteriaText"),
    ...optionalTextField(fields.scope, "scopeText"),
    rawText,
  };
}

function splitRepoValue(value: string): { alias: string; trailingGoal?: string } {
  const parts = value.trim().split(/\s+/);
  const alias = parts.shift() ?? "";
  const trailingGoal = parts.join(" ").trim();
  return trailingGoal ? { alias, trailingGoal } : { alias };
}

function inferTrailingGoal(
  rawText: string,
  matches: RegExpMatchArray[],
  explicitGoal: string | undefined,
): string | undefined {
  if (explicitGoal) return explicitGoal;
  const repoMatch = matches.find((match) => match[1]?.toLowerCase() === "repo");
  if (!repoMatch || matches.length !== 1) return undefined;
  const repoValueStart = repoMatch.index! + repoMatch[0]!.length;
  const remainder = rawText.slice(repoValueStart).trim();
  const firstSpace = remainder.search(/\s/);
  if (firstSpace < 0) return undefined;
  return stripOuterQuotes(remainder.slice(firstSpace + 1).trim()) || undefined;
}

function optionalAlias(input: unknown, field: string): string | undefined {
  if (input === undefined || input === null || String(input).trim() === "") return undefined;
  try {
    return normalizeRepoAliasName(input, field);
  } catch (error) {
    throw new GjcCommandError("raw_path_rejected", error instanceof Error ? error.message : String(error));
  }
}

function optionalTextField<K extends "goalText" | "acceptanceCriteriaText" | "scopeText">(
  input: unknown,
  key: K,
): Partial<Record<K, string>> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "string") {
    throw new GjcCommandError("invalid_command_input", `${key} must be a string`);
  }
  const trimmed = stripOuterQuotes(input.trim());
  return trimmed ? { [key]: trimmed } as Partial<Record<K, string>> : {};
}

function stripOuterQuotes(input: string): string {
  if (input.length >= 2) {
    const first = input[0];
    const last = input[input.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return input.slice(1, -1).trim();
    }
  }
  return input;
}

function extractCommandInput(ctx: GjcCommandContext): unknown {
  return ctx.arguments ?? ctx.options ?? ctx.args ?? "";
}

export function resolveConfigForCommand(input: RawGjcDiscordConfig): GjcDiscordConfig {
  return resolveGjcDiscordConfig(input);
}
