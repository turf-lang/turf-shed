import { expect, test } from "vitest";
import { findSecret } from "../src/secrets.ts";
import { generateToken } from "../src/tokens.ts";

// Assembled at run time so that secret scanners do not flag this file.
test.each([
  ["-----BEGIN OPENSSH " + "PRIVATE KEY-----", "a private key"],
  [generateToken(), "a turf-shed token"],
  ["github" + "_pat_" + "a1".repeat(20), "a GitHub token"],
  ["glpat" + "-" + "a1".repeat(10), "a GitLab token"],
  ["npm" + "_" + "a1".repeat(18), "an npm token"],
  ["AKIA" + "A1".repeat(8), "an AWS access key"],
  ["AIza" + "a".repeat(35), "a Google API key"],
  ["xoxb" + "-" + "1".repeat(12), "a Slack token"],
  ["sk" + "_live_" + "a1".repeat(12), "a Stripe key"],
  ["sk" + "-ant-api03-" + "a1".repeat(20), "an AI provider key"],
  [["eyJ" + "a".repeat(20), "eyJ" + "b".repeat(20), "c".repeat(20)].join("."), "a signed web token"],
])("finds a secret inside text (%#)", (secret, kind) => {
  expect(findSecret(`Set it to "${secret}" first.`)).toBe(kind);
});

test.each([
  "Pinned to 4281a4ee" + "0".repeat(32) + ", see src/sema/TypeChecker.h:123.",
  "Set GITHUB_TOKEN before the sync, and never commit PRIVATE KEY files.",
  "The task-based scheduler and risk-assessment-of-the-new-parser are next.",
  "Install npm_config_registry and shed_tokens support.",
])("leaves ordinary notes alone (%#)", (text) => {
  expect(findSecret(text)).toBeNull();
});
