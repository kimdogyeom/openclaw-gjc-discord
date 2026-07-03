import { REQUIRED_COORDINATOR_TOOLS } from "../src/coordinator-mcp-client";
import type { GjcCoordinatorMutationClass, RawGjcDiscordConfig } from "../src/config";

export function createEnabledConfigInput(overrides: Record<string, unknown> = {}): RawGjcDiscordConfig {
  return {
    enabled: true,
    coordinator: {
      allowedRoots: [process.cwd()],
      mutationClasses: ["sessions", "questions", "reports"],
    },
    ...overrides,
  } as RawGjcDiscordConfig;
}

export class FakeSmokeClient {
  initialized = false;
  tools: readonly string[];

  constructor(tools: readonly string[] = REQUIRED_COORDINATOR_TOOLS) {
    this.tools = tools;
  }

  async initialize(): Promise<void> {
    this.initialized = true;
  }

  async listTools(): Promise<{ tools: Array<{ name: string }> }> {
    return { tools: this.tools.map((name) => ({ name })) };
  }

  async assertRequiredTools(): Promise<void> {
    const actual = new Set(this.tools);
    const missing = REQUIRED_COORDINATOR_TOOLS.filter((tool) => !actual.has(tool));
    if (missing.length > 0) {
      throw new Error(`missing required fake tools: ${missing.join(", ")}`);
    }
  }

  async assertAllowedRoot(): Promise<void> {
    return undefined;
  }

  async assertMutationAllowed(
    mutationClass: GjcCoordinatorMutationClass,
    allowMutation: boolean,
  ): Promise<void> {
    if (!allowMutation) {
      throw new Error(`${mutationClass} requires allow_mutation:true`);
    }
  }
}
