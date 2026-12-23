#!/usr/bin/env node
// MiniApp Night Guard CLI.
//   node src/index.mjs                      one pass over data/manifests.json
//   node src/index.mjs --fresh              clear checkpoint, then one pass
//   node src/index.mjs --limit 3            scan 3, stop (pull-the-plug demo);
//                                           run again without --limit to resume
//   node src/index.mjs --duration-hours 6 --interval-ms 240000
//                                           the real overnight run

import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NightGuard } from "./pipeline.mjs";
import { omegaVerifyReport } from "./omega.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const inputPath = flag("input", join(root, "data", "manifests.json"));
const outDir = flag("out", join(root, "runs"));
const intervalMs = Number(flag("interval-ms", "0"));
const durationMs = Number(flag("duration-hours", "0")) * 3600_000;
const limit = Number(flag("limit", "Infinity"));

if (args.includes("--fresh")) {
  rmSync(join(outDir, "state.json"), { force: true });
  rmSync(join(outDir, "events.jsonl"), { force: true });
}

const manifests = JSON.parse(readFileSync(inputPath, "utf8"));
const guard = new NightGuard({
  outDir,
  intervalMs,
  onEvent: (e) => console.log(`${e.ts} ${e.type}`, e.id ?? "", e.level ?? ""),
});

const { scanned, cycles } = await guard.run(manifests, { durationMs, limit });
const reportPath = guard.writeReport("pending");
// Omega verification is best-effort: a harness error (e.g. Windows EPERM
// fsync in its local sandbox) is logged as omega_error and must never
// crash demo/night or lose the morning report.
let receipt;
try {
  receipt = await omegaVerifyReport(reportPath, {
    onError: (err) =>
      guard.event("omega_error", {
        error: String(err?.code ?? err?.message ?? err),
        message: String(err?.message ?? err),
      }),
  });
} catch (err) {
  guard.event("omega_error", {
    error: String(err?.code ?? err?.message ?? err),
    message: String(err?.message ?? err),
  });
  receipt = `error: ${err?.code ?? err?.message ?? err} (Omega verification skipped, run continued)`;
}
guard.writeReport(receipt);
if (!receipt.startsWith("error:")) guard.event("omega_receipt", { receipt });
console.log(`\nScanned ${scanned} manifest(s) in ${cycles} cycle(s).`);
console.log(`Morning report: ${reportPath}`);
console.log(`Omega harness receipt: ${receipt}`);
