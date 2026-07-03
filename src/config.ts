import { realpathSync } from "node:fs";
import path from "node:path";

export const GJC_COORDINATOR_MUTATION_CLASSES = [
  "sessions",
  "questions",
  "reports",
] as const;

export type GjcCoordinatorMutationClass =
  (typeof GJC_COORDINATOR_MUTATION_CLASSES)[number];

const MUTATION_CLASS_SET = new Set<string>(GJC_COORDINATOR_MUTATION_CLASSES);

export interface RawGjcDiscordCoordinatorConfig {
  command?: unknown;
  args?: unknown;
  profile?: unknown;
  repo?: unknown;
  stateRoot?: unknown;
  allowedRoots?: unknown;
  mutationClasses?: unknown;
  sessionCommand?: unknown;
  artifactByteCap?: unknown;
  smokeTimeoutMs?: unknown;
}

export interface RawGjcDiscordSourceGateConfig {
  optionSelected?: unknown;
  goNoGo?: unknown;
  decisionRecordRef?: unknown;
}

export interface RawGjcDiscordConfig {
  enabled?: unknown;
  coordinator?: RawGjcDiscordCoordinatorConfig | null;
  repoAliases?: unknown;
  sourceGate?: RawGjcDiscordSourceGateConfig | null;
}

export interface GjcDiscordConfig {
  enabled: boolean;
  coordinator: GjcDiscordCoordinatorConfig;
  repoAliases: Record<string, string>;
  sourceGate?: GjcDiscordSourceGateConfig;
}

export interface GjcDiscordSourceGateConfig {
  optionSelected: string;
  goNoGo: string;
  decisionRecordRef?: string;
}

export interface GjcDiscordCoordinatorConfig {
  command: string;
  args: string[];
  profile: string;
  repo?: string;
  stateRoot?: string;
  allowedRoots: string[];
  mutationClasses: GjcCoordinatorMutationClass[];
  sessionCommand: string;
  artifactByteCap?: number;
  smokeTimeoutMs: number;
}

export interface ResolveGjcDiscordConfigOptions {
  cwd?: string;
}

export type CoordinatorMcpEnv = Record<string, string>;

const DEFAULT_COORDINATOR_ARGS = ["mcp-serve", "coordinator"] as const;
const DEFAULT_PROFILE = "openclaw-gjc-discord";
const DEFAULT_ARTIFACT_BYTE_CAP = 65_536;
const DEFAULT_SMOKE_TIMEOUT_MS = 5_000;

const REPO_ALIAS_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export function resolveGjcDiscordConfig(
  input: RawGjcDiscordConfig = {},
  options: ResolveGjcDiscordConfigOptions = {},
): GjcDiscordConfig {
  const coordinator = input.coordinator ?? {};
  if (typeof coordinator !== "object" || Array.isArray(coordinator)) {
    throw new TypeError("coordinator config must be an object");
  }

  const cwd = canonicalizePath(options.cwd ?? process.cwd(), process.cwd());
  const command = nonEmptyString(coordinator.command, "coordinator.command") ?? "gjc";
  const args = stringArray(coordinator.args, "coordinator.args") ?? [
    ...DEFAULT_COORDINATOR_ARGS,
  ];
  const profile = nonEmptyString(coordinator.profile, "coordinator.profile") ?? DEFAULT_PROFILE;
  const repo = optionalScopeString(coordinator.repo, "coordinator.repo");
  const stateRoot = optionalCanonicalPath(
    coordinator.stateRoot,
    "coordinator.stateRoot",
    cwd,
  );
  const allowedRoots = canonicalizeAllowedRoots(
    coordinator.allowedRoots,
    cwd,
  );
  const mutationClasses = resolveMutationClasses(coordinator.mutationClasses);
  const repoAliases = resolveRepoAliases(input.repoAliases, cwd, allowedRoots);
  const sessionCommand =
    nonEmptyString(coordinator.sessionCommand, "coordinator.sessionCommand") ?? command;
  const artifactByteCap = positiveInteger(
    coordinator.artifactByteCap,
    "coordinator.artifactByteCap",
  ) ?? DEFAULT_ARTIFACT_BYTE_CAP;
  const smokeTimeoutMs = positiveInteger(
    coordinator.smokeTimeoutMs,
    "coordinator.smokeTimeoutMs",
  ) ?? DEFAULT_SMOKE_TIMEOUT_MS;
  const sourceGate = resolveSourceGate(input.sourceGate);

  return {
    enabled: typeof input.enabled === "boolean" ? input.enabled : false,
    repoAliases,
    ...(sourceGate ? { sourceGate } : {}),
    coordinator: {
      command,
      args,
      profile,
      ...(repo === undefined ? {} : { repo }),
      ...(stateRoot === undefined ? {} : { stateRoot }),
      allowedRoots,
      mutationClasses,
      sessionCommand,
      artifactByteCap,
      smokeTimeoutMs,
    },
  };
}

export function buildCoordinatorMcpEnv(
  config: GjcDiscordConfig | GjcDiscordCoordinatorConfig,
  baseEnv: NodeJS.ProcessEnv = process.env,
): CoordinatorMcpEnv {
  const coordinator = "coordinator" in config ? config.coordinator : config;
  const env: CoordinatorMcpEnv = {};

  for (const [key, value] of Object.entries(baseEnv)) {
    if (typeof value === "string") {
      env[key] = value;
    }
  }

  env.GJC_COORDINATOR_MCP_WORKDIR_ROOTS = coordinator.allowedRoots.join(
    path.delimiter,
  );
  env.GJC_COORDINATOR_MCP_MUTATIONS = coordinator.mutationClasses.join(",");
  env.GJC_COORDINATOR_MCP_SESSION_COMMAND = coordinator.sessionCommand;
  env.GJC_COORDINATOR_MCP_PROFILE = coordinator.profile;

  if (coordinator.repo !== undefined) {
    env.GJC_COORDINATOR_MCP_REPO = coordinator.repo;
  } else {
    delete env.GJC_COORDINATOR_MCP_REPO;
  }

  if (coordinator.stateRoot !== undefined) {
    env.GJC_COORDINATOR_MCP_STATE_ROOT = coordinator.stateRoot;
  } else {
    delete env.GJC_COORDINATOR_MCP_STATE_ROOT;
  }

  if (coordinator.artifactByteCap !== undefined) {
    env.GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP = String(
      coordinator.artifactByteCap,
    );
  } else {
    delete env.GJC_COORDINATOR_MCP_ARTIFACT_BYTE_CAP;
  }

  return env;
}

export function assertAllowedRoot(
  requestedPath: string,
  allowedRoots: readonly string[],
): string {
  if (typeof requestedPath !== "string" || requestedPath.trim() === "") {
    throw new Error("requested root must be a non-empty string");
  }

  const requested = canonicalizePath(requestedPath, process.cwd());
  const allowed = allowedRoots.map((root) => canonicalizePath(root, process.cwd()));

  for (const root of allowed) {
    if (requested === root || requested.startsWith(`${root}${path.sep}`)) {
      return requested;
    }
  }

  throw new Error(`path is outside configured GJC Coordinator roots: ${requested}`);
}

export function assertMutationAllowed(
  mutationClass: GjcCoordinatorMutationClass,
  configuredClasses: readonly GjcCoordinatorMutationClass[],
  allowMutation: unknown,
): void {
  if (allowMutation !== true) {
    throw new Error(
      `mutation class ${mutationClass} requires per-call allow_mutation:true`,
    );
  }

  if (!configuredClasses.includes(mutationClass)) {
    throw new Error(`mutation class ${mutationClass} is not enabled`);
  }
}

function canonicalizeAllowedRoots(input: unknown, cwd: string): string[] {
  const roots = stringArray(input, "coordinator.allowedRoots") ?? [];
  const seen = new Set<string>();
  const canonicalRoots: string[] = [];

  for (const root of roots) {
    const canonical = canonicalizePath(root, cwd);
    if (!seen.has(canonical)) {
      seen.add(canonical);
      canonicalRoots.push(canonical);
    }
  }

  return canonicalRoots;
}

export function normalizeRepoAliasName(input: unknown, field = "repo alias"): string {
  const value = nonEmptyString(input, field);
  if (value === undefined) throw new TypeError(`${field} is required`);
  const normalized = value.trim().toLowerCase();
  if (
    normalized.includes("/") ||
    normalized.includes("\\") ||
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("~") ||
    !REPO_ALIAS_PATTERN.test(normalized)
  ) {
    throw new Error(`${field} must be a configured repo alias, not a raw path`);
  }
  return normalized;
}

function resolveRepoAliases(
  input: unknown,
  cwd: string,
  allowedRoots: readonly string[],
): Record<string, string> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("repoAliases must be an object mapping alias names to paths");
  }

  const aliases: Record<string, string> = {};
  for (const [rawAlias, rawPath] of Object.entries(input as Record<string, unknown>)) {
    const alias = normalizeRepoAliasName(rawAlias, `repoAliases key ${rawAlias}`);
    const target = optionalCanonicalPath(rawPath, `repoAliases.${alias}`, cwd);
    if (target === undefined) {
      throw new TypeError(`repoAliases.${alias} must be a non-empty string`);
    }
    aliases[alias] = assertAllowedRoot(target, allowedRoots);
  }
  return aliases;
}

function resolveSourceGate(input: RawGjcDiscordSourceGateConfig | null | undefined): GjcDiscordSourceGateConfig | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("sourceGate must be an object");
  }
  const optionSelected = nonEmptyString(input.optionSelected, "sourceGate.optionSelected");
  const goNoGo = nonEmptyString(input.goNoGo, "sourceGate.goNoGo");
  const decisionRecordRef = nonEmptyString(input.decisionRecordRef, "sourceGate.decisionRecordRef");
  if (!optionSelected && !goNoGo && !decisionRecordRef) return undefined;
  if (!optionSelected || !goNoGo) {
    throw new TypeError("sourceGate.optionSelected and sourceGate.goNoGo are required when sourceGate is provided");
  }
  return {
    optionSelected,
    goNoGo,
    ...(decisionRecordRef ? { decisionRecordRef } : {}),
  };
}

function resolveMutationClasses(input: unknown): GjcCoordinatorMutationClass[] {
  const values = stringArray(input, "coordinator.mutationClasses") ?? [];
  const seen = new Set<GjcCoordinatorMutationClass>();
  const classes: GjcCoordinatorMutationClass[] = [];

  for (const value of values) {
    if (!MUTATION_CLASS_SET.has(value)) {
      throw new Error(`unsupported mutation class: ${value}`);
    }

    const mutationClass = value as GjcCoordinatorMutationClass;
    if (!seen.has(mutationClass)) {
      seen.add(mutationClass);
      classes.push(mutationClass);
    }
  }

  return classes;
}

function nonEmptyString(input: unknown, field: string): string | undefined {
  if (input === undefined || input === null) {
    return undefined;
  }

  if (typeof input !== "string" || input.trim() === "") {
    throw new TypeError(`${field} must be a non-empty string`);
  }

  return input;
}

function stringArray(input: unknown, field: string): string[] | undefined {
  if (input === undefined || input === null) {
    return undefined;
  }

  if (!Array.isArray(input)) {
    throw new TypeError(`${field} must be an array of strings`);
  }

  return input.map((value, index) => {
    if (typeof value !== "string" || value.trim() === "") {
      throw new TypeError(`${field}[${index}] must be a non-empty string`);
    }

    return value;
  });
}

function positiveInteger(input: unknown, field: string): number | undefined {
  if (input === undefined || input === null) {
    return undefined;
  }

  if (!Number.isInteger(input) || input <= 0) {
    throw new TypeError(`${field} must be a positive integer`);
  }

  return input;
}

function optionalCanonicalPath(
  input: unknown,
  field: string,
  cwd: string,
): string | undefined {
  const value = nonEmptyString(input, field);
  return value === undefined ? undefined : canonicalizePath(value, cwd);
}
function optionalScopeString(input: unknown, field: string): string | undefined {
  const value = nonEmptyString(input, field);
  if (value === undefined) return undefined;
  const normalized = value.trim().replace(/[^a-zA-Z0-9_.-]+/g, "-").slice(0, 100);
  if (normalized.length === 0) {
    throw new TypeError(`${field} must contain at least one scope-safe character`);
  }
  return normalized;
}

function canonicalizePath(input: string, cwd: string): string {
  const resolved = path.resolve(cwd, input);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}
