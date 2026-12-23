// Crash-safe pipeline: every step is checkpointed to disk before moving on.
// Kill the process mid-run (the pull-the-plug test), restart it, and it
// resumes from the last saved item — completed manifests are never rescanned
// in the same cycle.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyst, reporter, scout, verifier } from "./agents.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();

export class NightGuard {
  constructor({ outDir = "runs", intervalMs = 0, onEvent = () => {} } = {}) {
    this.outDir = outDir;
    this.intervalMs = intervalMs;
    this.onEvent = onEvent;
    mkdirSync(outDir, { recursive: true });
    this.statePath = join(outDir, "state.json");
    this.eventsPath = join(outDir, "events.jsonl");
    this.reportPath = join(outDir, "morning-report.md");
    this.state = existsSync(this.statePath)
      ? JSON.parse(readFileSync(this.statePath, "utf8"))
      : { startedAt: now(), processed: {}, results: [] };
  }

  event(type, detail = {}) {
    const entry = { ts: now(), type, ...detail };
    appendFileSync(this.eventsPath, JSON.stringify(entry) + "\n");
    this.onEvent(entry);
    return entry;
  }

  checkpoint() {
    writeFileSync(this.statePath, JSON.stringify(this.state, null, 2));
  }

  /** Scan one manifest through Scout -> Analyst -> Verifier. Idempotent per cycle. */
  async scanOne(raw, cycle = 1) {
    const manifest = scout(raw);
    const key = `${cycle}:${manifest.id}:${manifest.hash}`;
    if (this.state.processed[key]) {
      this.event("skip_already_done", { id: manifest.id, cycle });
      return null;
    }
    this.event("scout", { id: manifest.id, cycle, hash: manifest.hash });
    const verdict = verifier(manifest, analyst(manifest));
    this.event("verdict", {
      id: manifest.id,
      cycle,
      level: verdict.level,
      score: verdict.score,
      findings: verdict.findings.map((f) => f.ruleId),
      verifierNote: verdict.verifierNote,
    });
    const result = {
      id: manifest.id,
      name: manifest.name,
      botUsername: manifest.botUsername,
      cycle,
      scannedAt: now(),
      ...verdict,
    };
    this.state.processed[key] = result.scannedAt;
    this.state.results.push(result);
    this.checkpoint(); // durable before the next item starts
    if (this.intervalMs > 0) await sleep(this.intervalMs);
    return result;
  }

  /**
   * Run cycles over the queue until `durationMs` elapses (0 = one cycle).
   * Each cycle re-scans the queue (manifests change overnight in real life),
   * with a heartbeat event so the log shows continuous unattended activity.
   */
  async run(manifests, { durationMs = 0, limit = Infinity } = {}) {
    const deadline = Date.now() + durationMs;
    let cycle = 1;
    let scanned = 0;
    this.event("run_started", { manifests: manifests.length, durationMs });
    for (;;) {
      for (const raw of manifests) {
        if (scanned >= limit) break;
        const result = await this.scanOne(raw, cycle);
        if (result) scanned += 1;
      }
      this.event("heartbeat", { cycle, scannedTotal: scanned });
      if (scanned >= limit || Date.now() >= deadline) break;
      cycle += 1;
      if (this.intervalMs > 0) await sleep(this.intervalMs);
    }
    this.event("run_finished", { cycles: cycle, scannedTotal: scanned });
    return { scanned, cycles: cycle };
  }

  writeReport(omegaReceipt) {
    const markdown = reporter(this.state.results, {
      startedAt: this.state.startedAt,
      generatedAt: now(),
      omegaReceipt,
    });
    writeFileSync(this.reportPath, markdown);
    this.event("report_written", { path: this.reportPath, results: this.state.results.length });
    return this.reportPath;
  }
}
