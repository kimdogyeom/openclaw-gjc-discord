import {
  assertAllowedRoot,
  assertMutationAllowed,
  resolveGjcDiscordConfig,
  type GjcCoordinatorMutationClass,
  type GjcDiscordConfig,
  type RawGjcDiscordConfig,
} from "./config";
import {
  CoordinatorMcpClient,
  REQUIRED_COORDINATOR_TOOLS,
  type CoordinatorMcpTransport,
} from "./coordinator-mcp-client";

export type ReadinessResult = {
  ok: boolean;
  errors: string[];
  details?: Record<string, unknown>;
};

type SmokeCoordinatorClient = {
  initialize?: () => Promise<unknown> | unknown;
  listTools?: () => Promise<unknown> | unknown;
  assertRequiredTools?: () => Promise<unknown> | unknown;
  assertAllowedRoot?: (root: string) => Promise<unknown> | unknown;
  assertMutationAllowed?: (
    mutationClass: GjcCoordinatorMutationClass,
    allowMutation: boolean,
  ) => Promise<unknown> | unknown;
  assertMutation?: (
    mutationClass: GjcCoordinatorMutationClass,
    allowMutation: unknown,
  ) => Promise<unknown> | unknown;
  assertRoot?: (root: string) => Promise<unknown> | unknown;
  callTool?: (name: string, args?: Record<string, unknown>, options?: Record<string, unknown>) => Promise<unknown> | unknown;
  close?: () => Promise<unknown> | unknown;
};

export type ContractSmokeOptions = {
  configInput?: RawGjcDiscordConfig;
  config?: GjcDiscordConfig;
  root?: string;
  client?: SmokeCoordinatorClient;
  transport?: CoordinatorMcpTransport;
  timeoutMs?: number;
  requiredTools?: readonly string[];
};

export type RuntimeRequestReadinessOptions = {
  configInput?: RawGjcDiscordConfig;
  config?: GjcDiscordConfig;
  root?: string;
  toolName: string;
  args?: Record<string, unknown>;
  contractSmoke?: ReadinessResult;
  fakeLifecycleSmoke?: ReadinessResult;
};

export type FakeLifecycleSmokeOptions = {
  delegatePlanTerminal?: boolean;
  delegateExecuteTerminal?: boolean;
  includeFinalStatusResponse?: boolean;
  awaitTimeoutMs?: number;
};

const REQUIRED_MUTATION_CLASSES: readonly GjcCoordinatorMutationClass[] = [
  "sessions",
  "questions",
  "reports",
];

const MUTATING_TOOL_CLASSES: Readonly<Record<string, GjcCoordinatorMutationClass>> = {
  gjc_coordinator_register_session: "sessions",
  gjc_coordinator_start_session: "sessions",
  gjc_coordinator_send_prompt: "sessions",
  gjc_coordinator_submit_question_answer: "questions",
  gjc_coordinator_report_status: "reports",
  gjc_delegate_plan: "sessions",
  gjc_delegate_execute: "sessions",
  gjc_delegate_team: "sessions",
};

function readinessOk(details?: Record<string, unknown>): ReadinessResult {
  return { ok: true, errors: [], details };
}

function readinessError(error: unknown, details?: Record<string, unknown>): ReadinessResult {
  return {
    ok: false,
    errors: [error instanceof Error ? error.message : String(error)],
    details,
  };
}

function asToolNames(listToolsResponse: unknown): string[] {
  const normalizeTool = (tool: unknown): string => {
    if (typeof tool === "string") return tool;
    if (tool && typeof tool === "object" && "name" in tool) {
      return String((tool as { name: unknown }).name);
    }
    return String(tool);
  };

  if (Array.isArray(listToolsResponse)) {
    return listToolsResponse.map(normalizeTool);
  }
  if (listToolsResponse && typeof listToolsResponse === "object") {
    const maybeTools = (listToolsResponse as { tools?: unknown }).tools;
    if (Array.isArray(maybeTools)) {
      return maybeTools.map(normalizeTool);
    }
  }

  return [];
}

function missingRequiredTools(actualTools: readonly string[], requiredTools: readonly string[]): string[] {
  const actual = new Set(actualTools);
  return requiredTools.filter((tool) => !actual.has(tool));
}

async function createSmokeClient(
  config: GjcDiscordConfig,
  options: ContractSmokeOptions,
): Promise<{ client: SmokeCoordinatorClient; ownsClient: boolean }> {
  if (options.client) return { client: options.client, ownsClient: false };
  return {
    client: new CoordinatorMcpClient({
      config,
      ...(options.transport === undefined ? {} : { transport: options.transport }),
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    }),
    ownsClient: true,
  };
}

async function expectMutationGuard(
  client: SmokeCoordinatorClient,
  mutationClass: GjcCoordinatorMutationClass,
): Promise<void> {
  const guard = client.assertMutationAllowed ?? client.assertMutation;
  if (typeof guard !== "function") return;

  let rejected = false;
  try {
    await guard.call(client, mutationClass, false);
  } catch {
    rejected = true;
  }

  if (!rejected) {
    throw new Error(`Mutation class ${mutationClass} did not fail closed without allow_mutation:true`);
  }

  await guard.call(client, mutationClass, true);
}

export async function runContractSmoke(options: ContractSmokeOptions = {}): Promise<ReadinessResult> {
  let client: SmokeCoordinatorClient | undefined;
  let ownsClient = false;

  try {
    const config = options.config ?? resolveGjcDiscordConfig(options.configInput);
    const root = options.root ?? process.cwd();
    const requiredTools = options.requiredTools ?? REQUIRED_COORDINATOR_TOOLS;

    assertAllowedRoot(root, config.coordinator.allowedRoots);
    for (const mutationClass of REQUIRED_MUTATION_CLASSES) {
      assertMutationAllowed(mutationClass, config.coordinator.mutationClasses, true);
    }

    const created = await createSmokeClient(config, options);
    client = created.client;
    ownsClient = created.ownsClient;

    if (typeof client.initialize === "function") {
      await client.initialize();
    }

    const toolsResponse = typeof client.listTools === "function" ? await client.listTools() : [];
    const toolNames = asToolNames(toolsResponse);
    const missingTools = missingRequiredTools(toolNames, requiredTools);
    if (missingTools.length > 0) {
      throw new Error(`Coordinator MCP missing required tools: ${missingTools.join(", ")}`);
    }

    if (typeof client.assertRequiredTools === "function") {
      await client.assertRequiredTools();
    }

    const clientRootGuard = client.assertAllowedRoot ?? client.assertRoot;
    if (typeof clientRootGuard === "function") {
      await clientRootGuard.call(client, root);
    }

    for (const mutationClass of REQUIRED_MUTATION_CLASSES) {
      await expectMutationGuard(client, mutationClass);
    }

    return readinessOk({ toolCount: toolNames.length, requiredToolCount: requiredTools.length });
  } catch (error) {
    return readinessError(error);
  } finally {
    if (ownsClient && client && typeof client.close === "function") {
      await client.close();
    }
  }
}

export function assertConnectorReadyForRuntimeRequest(
  options: RuntimeRequestReadinessOptions,
): ReadinessResult {
  try {
    const config = options.config ?? resolveGjcDiscordConfig(options.configInput);
    if (!config.enabled) {
      throw new Error("GJC Discord Coordinator is disabled");
    }

    if (options.contractSmoke?.ok !== true) {
      throw new Error("Coordinator MCP discovery/contract smoke has not passed");
    }
    if (options.fakeLifecycleSmoke?.ok !== true) {
      throw new Error("fake lifecycle smoke has not passed");
    }
    const root = options.root ?? process.cwd();
    assertAllowedRoot(root, config.coordinator.allowedRoots);

    const mutationClass = MUTATING_TOOL_CLASSES[options.toolName];
    if (mutationClass) {
      assertMutationAllowed(mutationClass, config.coordinator.mutationClasses, options.args?.allow_mutation);
      if (options.args?.allow_mutation !== true) {
        throw new Error(`${options.toolName} requires allow_mutation:true`);
      }
    }

    return readinessOk({ mutationClass: mutationClass ?? null });
  } catch (error) {
    return readinessError(error, { toolName: options.toolName });
  }
}

type FakeCall = { name: string; args: Record<string, unknown> };

type FakeLifecycleState = {
  calls: FakeCall[];
  answeredQuestionIds: Set<string>;
  approvalToken: string;
  approvalEvents: Array<Record<string, unknown>>;
  report: Record<string, unknown>;
  terminalStatus: "success" | "non_terminal";
};

function terminalToolResult(id: string, status: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, status, terminal: true, finalResponse: { status, ...extra } };
}

function nonTerminalToolResult(id: string, status: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, status, terminal: false, ...extra };
}

async function submitQuestionAnswerExactlyOnce(
  state: FakeLifecycleState,
  questionId: string,
  answer: string,
): Promise<void> {
  if (state.answeredQuestionIds.has(questionId)) return;
  state.answeredQuestionIds.add(questionId);
  state.calls.push({
    name: "gjc_coordinator_submit_question_answer",
    args: { allow_mutation: true, question_id: questionId, answer },
  });
}

export async function runFakeLifecycleSmoke(
  options: FakeLifecycleSmokeOptions = {},
): Promise<ReadinessResult> {
  try {
    const state: FakeLifecycleState = {
      calls: [],
      answeredQuestionIds: new Set<string>(),
      approvalToken: "approval-token-stage1-smoke",
      approvalEvents: [],
      report: { stage: "stage1", status: "pending" },
      terminalStatus: "non_terminal",
    };

    const delegatePlanTerminal = options.delegatePlanTerminal ?? true;
    const delegateExecuteTerminal = options.delegateExecuteTerminal ?? true;
    const includeFinalStatusResponse = options.includeFinalStatusResponse ?? true;

    const initialized = { protocolVersion: "2024-11-05", serverInfo: { name: "fake-gjc-coordinator" } };
    const listedTools = { tools: REQUIRED_COORDINATOR_TOOLS.map((name) => ({ name })) };
    const openQuestions = [{ id: "question-1", status: "open", prompt: "Approve Stage 1?" }];

    state.calls.push({ name: "initialize", args: {} });
    state.calls.push({ name: "tools/list", args: {} });

    const missingTools = missingRequiredTools(asToolNames(listedTools), REQUIRED_COORDINATOR_TOOLS);
    if (missingTools.length > 0) {
      throw new Error(`Fake coordinator missing tools: ${missingTools.join(", ")}`);
    }

    state.calls.push({ name: "gjc_coordinator_list_questions", args: {} });
    await submitQuestionAnswerExactlyOnce(state, openQuestions[0]!.id, "approved");
    await submitQuestionAnswerExactlyOnce(state, openQuestions[0]!.id, "approved duplicate ignored");

    state.calls.push({ name: "gjc_delegate_plan", args: { allow_mutation: true, prompt: "stage1 fake plan" } });
    const planResult = delegatePlanTerminal
      ? terminalToolResult("delegate-plan-1", "approved", { summary: "stage1 terminal plan fixture" })
      : nonTerminalToolResult("delegate-plan-1", "running");

    if (!planResult.terminal) {
      return readinessError("delegate plan did not reach a terminal response before timeout", {
        initialized,
        listedTools,
        openQuestions,
        calls: state.calls,
        answerSubmissionCount: state.answeredQuestionIds.size,
        delegatePlan: planResult,
        status: "non_terminal",
        reason: "delegate plan did not reach a terminal response before timeout",
        timeoutMs: options.awaitTimeoutMs ?? 1,
      });
    }

    state.approvalEvents.push({ type: "approval_token_generated", token: state.approvalToken });
    state.approvalEvents.push({ type: "approval_token_approved", token: state.approvalToken });

    state.calls.push({ name: "gjc_delegate_execute", args: { allow_mutation: true, approval_token: state.approvalToken } });
    const executeResult = delegateExecuteTerminal
      ? terminalToolResult("delegate-execute-1", "success", { summary: "stage1 execute success" })
      : nonTerminalToolResult("delegate-execute-1", "running");

    if (!executeResult.terminal) {
      return readinessError("delegate execute did not reach a terminal response before timeout", {
        initialized,
        listedTools,
        openQuestions,
        calls: state.calls,
        answerSubmissionCount: state.answeredQuestionIds.size,
        delegatePlan: planResult,
        delegateExecute: executeResult,
        approvalEvents: state.approvalEvents,
        status: "non_terminal",
        reason: "delegate execute did not reach a terminal response before timeout",
        timeoutMs: options.awaitTimeoutMs ?? 1,
      });
    }

    state.report = includeFinalStatusResponse
      ? { stage: "stage1", status: "success", executionId: executeResult.id }
      : { stage: "stage1", status: "non_terminal", executionId: executeResult.id };
    state.terminalStatus = includeFinalStatusResponse ? "success" : "non_terminal";
    state.calls.push({ name: "gjc_coordinator_report_status", args: { allow_mutation: true, ...state.report } });
    state.calls.push({ name: "gjc_coordinator_read_status", args: { session_id: "stage1-fake-session" } });

    const details = {
      initialized,
      listedTools,
      openQuestions,
      calls: state.calls,
      answerSubmissionCount: state.answeredQuestionIds.size,
      delegatePlan: planResult,
      delegateExecute: executeResult,
      approvalToken: state.approvalToken,
      approvalEvents: state.approvalEvents,
      finalReport: state.report,
      status: state.terminalStatus,
      reason: includeFinalStatusResponse ? undefined : "missing final response left lifecycle non-terminal",
    };

    if (!includeFinalStatusResponse) {
      return readinessError("missing final response left lifecycle non-terminal", details);
    }

    return readinessOk(details);
  } catch (error) {
    return readinessError(error);
  }
}
