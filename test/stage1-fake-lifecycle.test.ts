import { describe, expect, test } from "bun:test";
import { runFakeLifecycleSmoke } from "../src/smoke";

describe("Stage 1 fake lifecycle smoke", () => {
  test("submits exactly one answer, completes delegate plan and execute, and records final status", async () => {
    const result = await runFakeLifecycleSmoke();

    expect(result.ok).toBe(true);
    expect(result.details?.answerSubmissionCount).toBe(1);
    expect(result.details?.status).toBe("success");
    expect(result.details?.approvalToken).toBe("approval-token-stage1-smoke");
    expect(result.details?.approvalEvents).toEqual([
      { type: "approval_token_generated", token: "approval-token-stage1-smoke" },
      { type: "approval_token_approved", token: "approval-token-stage1-smoke" },
    ]);

    const calls = result.details?.calls as Array<{ name: string }>;
    expect(calls.filter((call) => call.name === "gjc_coordinator_submit_question_answer")).toHaveLength(1);
    expect(calls.map((call) => call.name)).toContain("gjc_delegate_plan");
    expect(calls.map((call) => call.name)).toContain("gjc_delegate_execute");
    expect(result.details?.finalReport).toEqual({
      stage: "stage1",
      status: "success",
      executionId: "delegate-execute-1",
    });
  });

  test("leaves status non-terminal when delegate plan times out", async () => {
    const result = await runFakeLifecycleSmoke({ delegatePlanTerminal: false, awaitTimeoutMs: 5 });

    expect(result.ok).toBe(false);
    expect(result.details?.status).toBe("non_terminal");
    expect(result.details?.reason).toBe("delegate plan did not reach a terminal response before timeout");
    expect(result.errors.join("\n")).toContain("delegate plan");
    expect(result.details?.answerSubmissionCount).toBe(1);

    const calls = result.details?.calls as Array<{ name: string }>;
    expect(calls.map((call) => call.name)).not.toContain("gjc_delegate_execute");
  });

  test("leaves status non-terminal when delegate execute times out", async () => {
    const result = await runFakeLifecycleSmoke({ delegateExecuteTerminal: false, awaitTimeoutMs: 5 });

    expect(result.ok).toBe(false);
    expect(result.details?.status).toBe("non_terminal");
    expect(result.details?.reason).toBe("delegate execute did not reach a terminal response before timeout");
    expect(result.errors.join("\n")).toContain("delegate execute");
  });

  test("leaves status non-terminal when the final response is missing", async () => {
    const result = await runFakeLifecycleSmoke({ includeFinalStatusResponse: false });

    expect(result.ok).toBe(false);
    expect(result.details?.status).toBe("non_terminal");
    expect(result.details?.reason).toBe("missing final response left lifecycle non-terminal");
    expect(result.errors.join("\n")).toContain("missing final response");
    expect(result.details?.delegateExecute).toMatchObject({ terminal: true, status: "success" });
    expect(result.details?.finalReport).toEqual({
      stage: "stage1",
      status: "non_terminal",
      executionId: "delegate-execute-1",
    });
  });
});
