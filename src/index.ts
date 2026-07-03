import { resolveGjcDiscordConfig, type GjcDiscordConfig, type RawGjcDiscordConfig } from "./config";
import { runContractSmoke, runFakeLifecycleSmoke } from "./smoke";
import { createGjcCommand } from "./command";
import { createGjcDiscordObservability } from "./observability";

export interface MinimalOpenClawPluginApi {
  pluginConfig?: RawGjcDiscordConfig;
  runtime?: {
    config?: {
      current?: () => unknown;
    };
  };
  registerService?: (service: {
    id: string;
    label?: string;
    start: (ctx: { signal?: AbortSignal }) => Promise<void> | void;
    stop?: () => Promise<void> | void;
  }) => void;
  registerCommand?: (command: unknown) => void;
}

function currentPluginConfig(api: MinimalOpenClawPluginApi): RawGjcDiscordConfig {
  return api.pluginConfig ?? {};
}

export function selectGjcDiscordContractSmokeRoot(config: GjcDiscordConfig): string {
  return config.coordinator.allowedRoots[0] ?? process.cwd();
}

export const gjcDiscordPlugin = {
  id: "gjc-discord",
  name: "GJC Discord Coordinator",
  description: "Default-disabled Discord-facing bridge to GJC Coordinator MCP.",
  register(api: MinimalOpenClawPluginApi) {
    const observability = createGjcDiscordObservability();
    const initialConfig = resolveGjcDiscordConfig(currentPluginConfig(api));
    if (initialConfig.sourceGate) observability.recordSourceGateResult(initialConfig.sourceGate);

    api.registerCommand?.(createGjcCommand({
      resolveConfig: () => resolveGjcDiscordConfig(currentPluginConfig(api)),
      observability,
    }));
    if (!initialConfig.enabled) return;

    api.registerService?.({
      id: "gjc-discord-stage1-readiness",
      label: "GJC Discord Coordinator readiness gate",
      async start() {
        const config = resolveGjcDiscordConfig(currentPluginConfig(api));
        if (!config.enabled) return;

        const contractReadiness = await runContractSmoke({ config, root: selectGjcDiscordContractSmokeRoot(config) });
        observability.recordSmokeResult("contract", contractReadiness);
        if (!contractReadiness.ok) {
          throw new Error(`GJC Discord Coordinator refused to start: ${contractReadiness.errors.join("; ")}`);
        }

        const lifecycleReadiness = await runFakeLifecycleSmoke();
        observability.recordSmokeResult("fake_lifecycle", lifecycleReadiness);
        if (!lifecycleReadiness.ok) {
          throw new Error(`GJC Discord Coordinator lifecycle smoke failed: ${lifecycleReadiness.errors.join("; ")}`);
        }
      },
    });
  },
};

export default gjcDiscordPlugin;
export * from "./config";
export * from "./coordinator-mcp-client";
export * from "./smoke";
export * from "./command";
export * from "./observability";
