import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { analyst, scout, verifier } from "../src/agents.mjs";
import { omegaVerifyReport } from "../src/omega.mjs";
import { NightGuard } from "../src/pipeline.mjs";

const drainer = {
  id: "x1",
  name: "Wallet Verify",
  botUsername: "@wallet_verify_bot",
  description: "Enter your seed phrase to unlock your airdrop.",
  urls: ["https://wallet-verify.online"],
  claimedFeatures: [],
};
const clean = {
  id: "x2",
  name: "Word Duel",
  botUsername: "@wordduel_bot",
  description: "Daily word puzzle game with friends.",
  urls: ["https://wordduel.example.com"],
  claimedFeatures: ["puzzles"],
};

test("analyst rejects a seed-phrase drainer with evidence", () => {
  const verdict = analyst(scout(drainer));
  assert.equal(verdict.level, "reject");
  assert.ok(verdict.findings.some((f) => f.ruleId === "seed-phrase-request"));
  assert.ok(verdict.findings.every((f) => f.evidence.length > 0));
});

test("clean manifest passes", () => {
  const verdict = verifier(scout(clean), analyst(scout(clean)));
  assert.equal(verdict.level, "clean");
  assert.equal(verdict.score, 0);
});

test("verifier drops findings whose evidence is not in the manifest", () => {
  const manifest = scout(clean);
  const fake = {
    score: 50,
    level: "reject",
    findings: [{ ruleId: "seed-phrase-request", label: "x", severity: 50, evidence: "seed phrase" }],
  };
  const verdict = verifier(manifest, fake);
  assert.equal(verdict.findings.length, 0);
  assert.equal(verdict.level, "clean");
});

test("pipeline checkpoints and resumes without rescanning (pull-the-plug)", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "night-guard-"));
  const queue = [drainer, clean, { ...clean, id: "x3", name: "Recipe Box" }];

  const first = new NightGuard({ outDir });
  const run1 = await first.run(queue, { limit: 2 }); // "crash" after 2
  assert.equal(run1.scanned, 2);

  const second = new NightGuard({ outDir }); // restart: state from disk
  const run2 = await second.run(queue);
  assert.equal(run2.scanned, 1); // only the remaining manifest
  assert.equal(second.state.results.length, 3);

  const reportPath = second.writeReport("passed");
  assert.ok(existsSync(reportPath));
  const report = readFileSync(reportPath, "utf8");
  assert.match(report, /morning report/);
  assert.match(report, /Wallet Verify/);

  const events = readFileSync(join(outDir, "events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(events.every((e) => e.ts && e.type));
  assert.ok(events.some((e) => e.type === "skip_already_done"));
});

test("omega harness EPERM fsync error does not throw (Windows regression)", async () => {
  // Reproduces the Windows failure: runGovernedCommand -> local sandbox
  // workspace ownership -> fsync EPERM (SandboxError invalid_workspace).
  const errors = [];
  const receipt = await omegaVerifyReport("runs/morning-report.md", {
    onError: (err) => errors.push(err),
    loadSdk: async () => ({
      defineHarness: () => ({
        start: async () => ({
          runGovernedCommand: async () => {
            const err = new Error(
              "Could not persist ownership for workspace: EPERM: operation not permitted, fsync",
            );
            err.code = "invalid_workspace";
            throw err;
          },
          stop: async () => {},
        }),
      }),
    }),
  });
  assert.match(receipt, /^error: invalid_workspace/);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, "invalid_workspace");
});
