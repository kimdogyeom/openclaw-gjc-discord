import { describe, expect, test } from "bun:test";
import { resolveGjcDiscordConfig } from "../src/config";
import {
  createGjcCommand,
  isGjcHelpRequest,
  parseAndTriageGjcCommand,
  parseGjcCommandInput,
  resolveRepoAlias,
} from "../src/command";

function stage2Config() {
  return resolveGjcDiscordConfig({
    enabled: true,
    repoAliases: {
      openclaw: process.cwd(),
    },
    coordinator: {
      allowedRoots: [process.cwd()],
      mutationClasses: ["sessions", "questions", "reports"],
    },
  });
}

describe("Stage 2 /gjc command parsing and triage", () => {
  test("parses structured /gjc text into the four required fields", () => {
    const parsed = parseGjcCommandInput("/gjc repo:openclaw goal:'Ship Stage 2' acceptance:'tests pass' scope:'plugins only'");

    expect(parsed).toMatchObject({
      repoAlias: "openclaw",
      goalText: "Ship Stage 2",
      acceptanceCriteriaText: "tests pass",
      scopeText: "plugins only",
    });
  });

  test("triages complete requests into ralplan_running without Coordinator mutation", () => {
    const result = parseAndTriageGjcCommand({
      repo: "openclaw",
      goal: "Implement parser",
      acceptance_criteria: "Parser and triage tests pass",
      scope: "plugins/openclaw-gjc-discord only",
    }, stage2Config());

    expect(result.phase).toBe("ralplan_running");
    expect(result.missingFields).toEqual([]);
    expect(result.repo).toMatchObject({ repoAlias: "openclaw", cwd: process.cwd() });
    expect(result.coordinatorMutation).toBe(false);
  });

  test("triages incomplete freeform requests into deep_interview_proposed", () => {
    const result = parseAndTriageGjcCommand("/gjc repo:openclaw make the connector better", stage2Config());

    expect(result.phase).toBe("deep_interview_proposed");
    expect(result.missingFields).toEqual(["acceptance_criteria", "scope"]);
    expect(result.parsed.goalText).toBe("make the connector better");
    expect(result.coordinatorMutation).toBe(false);
  });

  test("rejects raw path injection instead of treating it as an alias", () => {
    expect(() => parseAndTriageGjcCommand({
      repo: "../workspace/gjc",
      goal: "bad",
      acceptance_criteria: "bad",
      scope: "bad",
    }, stage2Config())).toThrow(/raw path/);
  });

  test("rejects unknown aliases before any phase transition", () => {
    expect(() => resolveRepoAlias(stage2Config(), "missing")).toThrow(/Unknown repo alias/);
  });

  test("command handler renders ralplan_running or deep_interview_proposed without mutation", () => {
    const command = createGjcCommand({ resolveConfig: stage2Config });
    const complete = command.handler({ args: "repo:openclaw goal:Do acceptance:Done scope:Plugin" });
    const incomplete = command.handler({ args: "repo:openclaw Do something" });

    expect(complete.text).toContain("phase=ralplan_running");
    expect(complete.data?.coordinatorMutation).toBe(false);
    expect(incomplete.text).toContain("phase=deep_interview_proposed");
    expect(incomplete.data?.coordinatorMutation).toBe(false);
  });

  test("/gjc help renders usage without requiring workflow execution", () => {
    const command = createGjcCommand({ resolveConfig: stage2Config });
    const result = command.handler({ args: "/gjc help" });

    expect(isGjcHelpRequest("/gjc help")).toBe(true);
    expect(result.text).toContain("GJC Discord 사용법");
    expect(result.text).toContain("/gjc repo:<alias>");
    expect(result.text).toContain("repo alias: openclaw");
    expect(result.text).toContain("절대경로는 거부됩니다");
    expect(result.data).toMatchObject({
      command: "help",
      repoAliases: ["openclaw"],
      requiredFields: ["repo", "goal", "acceptance_criteria", "scope"],
    });
  });
});
