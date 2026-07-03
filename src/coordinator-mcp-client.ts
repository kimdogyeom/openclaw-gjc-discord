import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface, type Interface as ReadlineInterface } from "node:readline";
import { once } from "node:events";
import {
  assertAllowedRoot,
  assertMutationAllowed,
  buildCoordinatorMcpEnv,
  type GjcCoordinatorMutationClass,
  type GjcDiscordConfig,
  type GjcDiscordCoordinatorConfig,
} from "./config";

export const REQUIRED_COORDINATOR_TOOLS = [
  "gjc_coordinator_list_sessions",
  "gjc_coordinator_read_status",
  "gjc_coordinator_read_tail",
  "gjc_coordinator_list_questions",
  "gjc_coordinator_list_artifacts",
  "gjc_coordinator_read_artifact",
  "gjc_coordinator_read_coordination_status",
  "gjc_coordinator_watch_events",
  "gjc_coordinator_register_session",
  "gjc_coordinator_start_session",
  "gjc_coordinator_send_prompt",
  "gjc_coordinator_submit_question_answer",
  "gjc_coordinator_read_turn",
  "gjc_coordinator_await_turn",
  "gjc_coordinator_report_status",
  "gjc_delegate_plan",
  "gjc_delegate_execute",
  "gjc_delegate_team",
] as const;

export type RequiredCoordinatorToolName =
  (typeof REQUIRED_COORDINATOR_TOOLS)[number];

export type JsonObject = Record<string, unknown>;

export interface CoordinatorMcpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface CoordinatorMcpTransport {
  request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
  close(): Promise<void> | void;
}

export interface CoordinatorMcpClientOptions {
  config: GjcDiscordConfig | GjcDiscordCoordinatorConfig;
  transport?: CoordinatorMcpTransport;
  timeoutMs?: number;
}

export type CoordinatorMcpErrorCode =
  | "disabled"
  | "transport_closed"
  | "timeout"
  | "protocol_error"
  | "remote_error"
  | "missing_tool"
  | "root_not_allowed"
  | "mutation_not_allowed";

export class CoordinatorMcpError extends Error {
  readonly code: CoordinatorMcpErrorCode;
  readonly causeValue?: unknown;
  readonly data?: unknown;

  constructor(
    code: CoordinatorMcpErrorCode,
    message: string,
    options: { cause?: unknown; data?: unknown } = {},
  ) {
    super(message);
    this.name = "CoordinatorMcpError";
    this.code = code;
    this.causeValue = options.cause;
    this.data = options.data;
  }
}

export class NewlineJsonRpcTransport implements CoordinatorMcpTransport {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly lines: ReadlineInterface;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 1;
  private closed = false;

  constructor(options: {
    command: string;
    args?: readonly string[];
    cwd?: string;
    env?: NodeJS.ProcessEnv;
  }) {
    this.child = spawn(options.command, [...(options.args ?? [])], {
      cwd: options.cwd,
      env: options.env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.lines = createInterface({ input: this.child.stdout });

    this.lines.on("line", (line) => this.handleLine(line));
    this.child.once("error", (error) => this.rejectAll(error));
    this.child.once("exit", (code, signal) => {
      this.closed = true;
      this.rejectAll(
        new CoordinatorMcpError(
          "transport_closed",
          `Coordinator MCP process exited with code ${String(code)} signal ${String(signal)}`,
        ),
      );
    });
  }

  async request(
    method: string,
    params?: unknown,
    timeoutMs = 5_000,
  ): Promise<unknown> {
    if (this.closed || !this.child.stdin.writable) {
      throw new CoordinatorMcpError(
        "transport_closed",
        "Coordinator MCP transport is closed",
      );
    }

    const id = this.nextId++;
    const payload: JsonObject = { jsonrpc: "2.0", id, method };
    if (params !== undefined) {
      payload.params = params;
    }

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new CoordinatorMcpError(
            "timeout",
            `Coordinator MCP request timed out: ${method}`,
          ),
        );
      }, timeoutMs);

      this.pending.set(id, { method, resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify(payload)}\n`, (error) => {
        if (error === undefined || error === null) {
          return;
        }

        clearTimeout(timer);
        this.pending.delete(id);
        reject(
          new CoordinatorMcpError("transport_closed", "failed to write request", {
            cause: error,
          }),
        );
      });
    });
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }

    this.closed = true;
    this.lines.close();
    this.rejectAll(
      new CoordinatorMcpError("transport_closed", "Coordinator MCP transport closed"),
    );

    if (!this.child.killed) {
      this.child.kill("SIGTERM");
      await Promise.race([
        once(this.child, "exit").then(() => undefined),
        delay(1_000).then(() => {
          if (!this.child.killed) {
            this.child.kill("SIGKILL");
          }
        }),
      ]);
    }
  }

  private handleLine(line: string): void {
    if (line.trim() === "") {
      return;
    }

    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch (error) {
      this.rejectAll(
        new CoordinatorMcpError("protocol_error", "invalid JSON-RPC line", {
          cause: error,
        }),
      );
      return;
    }

    if (!isJsonObject(message) || typeof message.id !== "number") {
      return;
    }

    const pending = this.pending.get(message.id);
    if (pending === undefined) {
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(message.id);

    if ("error" in message) {
      pending.reject(
        new CoordinatorMcpError(
          "remote_error",
          `Coordinator MCP request failed: ${pending.method}`,
          { data: message.error },
        ),
      );
      return;
    }

    pending.resolve(message.result);
  }

  private rejectAll(error: unknown): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }
}

export class InMemoryCoordinatorMcpTransport implements CoordinatorMcpTransport {
  readonly calls: Array<{ method: string; params?: unknown }> = [];
  private readonly handlers = new Map<string, InMemoryHandler>();
  private closed = false;

  constructor(handlers: Record<string, InMemoryHandler> = {}) {
    for (const [method, handler] of Object.entries(handlers)) {
      this.handlers.set(method, handler);
    }
  }

  setHandler(method: string, handler: InMemoryHandler): void {
    this.handlers.set(method, handler);
  }

  async request(method: string, params?: unknown): Promise<unknown> {
    if (this.closed) {
      throw new CoordinatorMcpError(
        "transport_closed",
        "in-memory Coordinator MCP transport is closed",
      );
    }

    this.calls.push({ method, params });
    const handler = this.handlers.get(method);
    if (handler === undefined) {
      throw new CoordinatorMcpError("remote_error", `unhandled method: ${method}`);
    }

    return handler(params);
  }

  close(): void {
    this.closed = true;
  }
}

export type InMemoryHandler = (params?: unknown) => unknown | Promise<unknown>;

export class CoordinatorMcpClient {
  readonly config: GjcDiscordCoordinatorConfig;
  private readonly transport: CoordinatorMcpTransport;
  private readonly timeoutMs: number;
  private toolNames?: Set<string>;

  constructor(options: CoordinatorMcpClientOptions) {
    const enabled = "coordinator" in options.config ? options.config.enabled : true;
    if (!enabled) {
      throw new CoordinatorMcpError(
        "disabled",
        "GJC Discord Coordinator MCP integration is disabled",
      );
    }

    this.config = "coordinator" in options.config
      ? options.config.coordinator
      : options.config;
    this.timeoutMs = options.timeoutMs ?? this.config.smokeTimeoutMs;
    this.transport = options.transport ?? new NewlineJsonRpcTransport({
      command: this.config.command,
      args: this.config.args,
      env: buildCoordinatorMcpEnv(this.config),
    });
  }

  async initialize(params: JsonObject = {}): Promise<unknown> {
    return this.transport.request("initialize", params, this.timeoutMs);
  }

  async listTools(): Promise<CoordinatorMcpTool[]> {
    const result = await this.transport.request(
      "tools/list",
      undefined,
      this.timeoutMs,
    );
    const tools = parseToolsList(result);
    this.toolNames = new Set(tools.map((tool) => tool.name));
    return tools;
  }

  async assertRequiredTools(
    requiredTools: readonly string[] = REQUIRED_COORDINATOR_TOOLS,
  ): Promise<void> {
    const knownTools = this.toolNames ?? new Set(
      (await this.listTools()).map((tool) => tool.name),
    );
    const missing = requiredTools.filter((tool) => !knownTools.has(tool));

    if (missing.length > 0) {
      throw new CoordinatorMcpError(
        "missing_tool",
        `Coordinator MCP is missing required tools: ${missing.join(", ")}`,
        { data: missing },
      );
    }
  }

  assertRoot(requestedPath: string): string {
    try {
      return assertAllowedRoot(requestedPath, this.config.allowedRoots);
    } catch (error) {
      throw new CoordinatorMcpError("root_not_allowed", "root is not allowed", {
        cause: error,
      });
    }
  }

  assertMutation(
    mutationClass: GjcCoordinatorMutationClass,
    allowMutation: unknown,
  ): void {
    try {
      assertMutationAllowed(
        mutationClass,
        this.config.mutationClasses,
        allowMutation,
      );
    } catch (error) {
      throw new CoordinatorMcpError(
        "mutation_not_allowed",
        "Coordinator MCP mutation is not allowed",
        { cause: error },
      );
    }
  }

  async callTool<T = unknown>(
    name: RequiredCoordinatorToolName,
    args: JsonObject = {},
    options: { timeoutMs?: number } = {},
  ): Promise<T> {
    this.assertToolKnown(name);
    this.assertToolRoots(args);
    this.assertToolMutation(name, args);

    const result = await this.transport.request(
      "tools/call",
      { name, arguments: args },
      options.timeoutMs ?? this.timeoutMs,
    );

    return result as T;
  }

  async close(): Promise<void> {
    await this.transport.close();
  }

  private assertToolKnown(name: RequiredCoordinatorToolName): void {
    if (!REQUIRED_COORDINATOR_TOOLS.includes(name)) {
      throw new CoordinatorMcpError(
        "missing_tool",
        `unknown GJC Coordinator MCP tool: ${name}`,
      );
    }
  }

  private assertToolRoots(args: JsonObject): void {
    for (const field of ["root", "workdir", "cwd", "repo"] as const) {
      const value = args[field];
      if (typeof value === "string") {
        this.assertRoot(value);
      }
    }
  }

  private assertToolMutation(name: RequiredCoordinatorToolName, args: JsonObject): void {
    const mutationClass = mutationClassForTool(name);
    if (mutationClass === undefined) {
      return;
    }

    this.assertMutation(mutationClass, args.allow_mutation);
  }
}

export function mutationClassForTool(
  name: RequiredCoordinatorToolName,
): GjcCoordinatorMutationClass | undefined {
  if (
    name === "gjc_coordinator_register_session" ||
    name === "gjc_coordinator_start_session" ||
    name === "gjc_coordinator_send_prompt" ||
    name === "gjc_delegate_plan" ||
    name === "gjc_delegate_execute" ||
    name === "gjc_delegate_team"
  ) {
    return "sessions";
  }

  if (name === "gjc_coordinator_submit_question_answer") {
    return "questions";
  }

  if (name === "gjc_coordinator_report_status") {
    return "reports";
  }

  return undefined;
}

function parseToolsList(result: unknown): CoordinatorMcpTool[] {
  if (!isJsonObject(result) || !Array.isArray(result.tools)) {
    throw new CoordinatorMcpError(
      "protocol_error",
      "tools/list did not return a tools array",
    );
  }

  return result.tools.map((tool, index) => {
    if (!isJsonObject(tool) || typeof tool.name !== "string") {
      throw new CoordinatorMcpError(
        "protocol_error",
        `tools/list returned invalid tool at index ${index}`,
      );
    }

    return {
      name: tool.name,
      ...(typeof tool.description === "string"
        ? { description: tool.description }
        : {}),
      ...("inputSchema" in tool ? { inputSchema: tool.inputSchema } : {}),
    };
  });
}


function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface PendingRequest {
  method: string;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}
