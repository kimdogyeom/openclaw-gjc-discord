import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import {
  APPROVAL_TOKEN_VERSION,
  assertApprovalTokenForScope,
  buildApprovalCallbackPayload,
  createApprovalTokenDigest,
  createScopeHash,
  encodeApprovalScope,
  normalizeLineEndings,
  parseApprovalCallbackPayload,
  rejectApprovalHashMismatch,
  rejectUnknownApprovalVersion,
  selectPlanArtifactHash,
  type ApprovalScope,
} from "../src/approval-token";

function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function baseScope(overrides: Partial<ApprovalScope> = {}): ApprovalScope {
  return {
    version: APPROVAL_TOKEN_VERSION,
    task_id: "task-123",
    repo_alias: "openclaw",
    cwd: "/workspace/openclaw",
    goal_text: "Ship Stage 3 approval tokens",
    acceptance_criteria_text: "Stable hashes\nand bounded callbacks",
    scope_summary: "plugins/openclaw-gjc-discord only",
    ralplan_turn_id: "turn-456",
    plan_artifact_ref: ".gjc/plans/approved.md",
    plan_artifact_hash: "a".repeat(64),
    ...overrides,
  };
}

describe("Stage 3 approval token contract", () => {
  test("canonical JSON is stable across key order and ignores unapproved fields", () => {
    const ordered = baseScope();
    const reordered = {
      ignored: "not committed",
      plan_artifact_hash: ordered.plan_artifact_hash,
      plan_artifact_ref: ordered.plan_artifact_ref,
      ralplan_turn_id: ordered.ralplan_turn_id,
      scope_summary: ordered.scope_summary,
      acceptance_criteria_text: ordered.acceptance_criteria_text,
      goal_text: ordered.goal_text,
      cwd: ordered.cwd,
      repo_alias: ordered.repo_alias,
      task_id: ordered.task_id,
      version: ordered.version,
    };

    const canonical = encodeApprovalScope(ordered);

    expect(encodeApprovalScope(reordered)).toBe(canonical);
    expect(canonical).toBe(JSON.stringify({
      acceptance_criteria_text: "Stable hashes\nand bounded callbacks",
      cwd: "/workspace/openclaw",
      goal_text: "Ship Stage 3 approval tokens",
      plan_artifact_hash: "a".repeat(64),
      plan_artifact_ref: ".gjc/plans/approved.md",
      ralplan_turn_id: "turn-456",
      repo_alias: "openclaw",
      scope_summary: "plugins/openclaw-gjc-discord only",
      task_id: "task-123",
      version: APPROVAL_TOKEN_VERSION,
    }));
    expect(canonical).not.toContain("ignored");
  });

  test("line-ending normalization and trimmed text fields produce identical canonical JSON and scope hash", () => {
    const lf = baseScope({
      goal_text: "one\ntwo",
      acceptance_criteria_text: "three\nfour",
      scope_summary: "five\nsix",
    });
    const mixed = baseScope({
      goal_text: "  one\r\ntwo  ",
      acceptance_criteria_text: "\tthree\rfour\n",
      scope_summary: "\nfive\r\nsix ",
    });

    expect(normalizeLineEndings("a\r\nb\rc")).toBe("a\nb\nc");
    expect(encodeApprovalScope(mixed)).toBe(encodeApprovalScope(lf));
    expect(createScopeHash(mixed)).toBe(createScopeHash(lf));
  });

  test("scope hash and approval token digest use the approved LF-joined inputs", () => {
    const scope = baseScope();
    const canonicalJson = encodeApprovalScope(scope);
    const scopeHash = sha256Hex(canonicalJson);
    const expectedToken = sha256Hex([
      APPROVAL_TOKEN_VERSION,
      scope.task_id,
      scope.plan_artifact_ref,
      scope.plan_artifact_hash,
      scopeHash,
    ].join("\n"));

    expect(createScopeHash(scope)).toBe(scopeHash);
    expect(createApprovalTokenDigest(scope)).toBe(expectedToken);
  });

  test("plan artifact hash selection prefers metadata, exact text, then ref-only caveat", () => {
    const metadata = selectPlanArtifactHash({
      planArtifactRef: "artifact://plan",
      metadataHash: "SHA256:" + "B".repeat(64),
      exactText: "ignored",
    });
    const exact = selectPlanArtifactHash({
      planArtifactRef: "artifact://plan",
      exactText: "line 1\r\nline 2",
    });
    const refOnly = selectPlanArtifactHash({ planArtifactRef: "artifact://plan" });

    expect(metadata).toEqual({
      planArtifactHash: "b".repeat(64),
      source: "metadata",
    });
    expect(exact).toEqual({
      planArtifactHash: sha256Hex("line 1\r\nline 2"),
      source: "exact_text",
    });
    expect(refOnly).toMatchObject({
      planArtifactHash: sha256Hex("artifact://plan"),
      source: "ref_only",
    });
    expect(refOnly.caveat).toContain("hash commits only to the artifact reference");
  });

  test("callback payload builder and parser enforce shape, action, version, and bounds", () => {
    const token = createApprovalTokenDigest(baseScope());
    const payload = buildApprovalCallbackPayload({ taskId: "task-123", tokenDigest: token, action: "approve" });

    expect(payload).toEqual({
      kind: "gjc_plan_approval",
      v: APPROVAL_TOKEN_VERSION,
      task: "task-123",
      tok: token,
      act: "approve",
    });
    expect(parseApprovalCallbackPayload(payload)).toEqual(payload);
    expect(parseApprovalCallbackPayload(JSON.stringify(payload))).toEqual(payload);
    expect(() => parseApprovalCallbackPayload({ ...payload, extra: "field" })).toThrow(/shape is invalid/);
    expect(() => parseApprovalCallbackPayload({ ...payload, act: "maybe" })).toThrow(/Unsupported approval action/);
    expect(() => parseApprovalCallbackPayload({ ...payload, v: "gjc-approval-v0" })).toThrow(/Unsupported approval callback version/);
    expect(() => buildApprovalCallbackPayload({
      taskId: "t".repeat(65),
      tokenDigest: token,
      action: "reject",
    })).toThrow(/task id is too long/);
  });

  test("wrong version and token hash mismatches are rejected", () => {
    const scope = baseScope();
    const token = createApprovalTokenDigest(scope);
    const wrongToken = sha256Hex("wrong");

    expect(() => rejectUnknownApprovalVersion("gjc-approval-v0")).toThrow(/Unsupported approval token version/);
    expect(() => encodeApprovalScope({ ...scope, version: "gjc-approval-v0" })).toThrow(/Unsupported approval token version/);
    expect(() => rejectApprovalHashMismatch(token, wrongToken)).toThrow(/does not match/);
    expect(() => assertApprovalTokenForScope(scope, wrongToken)).toThrow(/does not match/);
    expect(() => assertApprovalTokenForScope(scope, token)).not.toThrow();
  });
});
