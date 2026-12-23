// Omega (Future AGI) integration: a durable harness whose governed command
// independently verifies the morning report exists on disk, and whose
// promotion ledger persists under .omega/ across restarts.
// Uses the documented package-root API of @future-agi/omega-sdk 1.9.0.
//
// This verification is best-effort and must NEVER fail the night run:
// on Windows the Omega local sandbox can throw EPERM from fsync while
// persisting workspace ownership (invalid_workspace). Any Omega error is
// caught, reported through onError (the CLI logs it as an omega_error
// event), and returned as an "error: ..." receipt so demo/night continue
// and the morning report still gets written. If the packages are not
// installed this returns "unavailable" instead of failing.

import { join } from "node:path";

export async function omegaVerifyReport(
  reportPath,
  { onError = () => {}, loadSdk = () => import("@future-agi/omega-sdk") } = {},
) {
  if (process.env.OMEGA === "off") return "off";
  let defineHarness;
  try {
    ({ defineHarness } = await loadSdk());
  } catch {
    return "unavailable (run npm install)";
  }
  let harness;
  try {
    harness = await defineHarness({
      name: "miniapp-night-guard",
      rootDir: join(".omega", "night-guard"),
      sandbox: "local",
    }).start();
    const result = await harness.runGovernedCommand({
      command: process.execPath,
      args: [
        "-e",
        "const fs=require('fs');process.exit(fs.existsSync(process.argv[1])&&fs.statSync(process.argv[1]).size>0?0:1)",
        reportPath,
      ],
      label: "verify-morning-report",
    });
    return result.receipt.status;
  } catch (err) {
    // e.g. Windows: SandboxError invalid_workspace, cause EPERM fsync.
    try {
      onError(err);
    } catch {
      // Logging must not fail the run either.
    }
    const detail = err?.code ?? err?.message ?? String(err);
    return `error: ${detail} (Omega verification skipped, run continued)`;
  } finally {
    try {
      await harness?.stop();
    } catch {
      // A failing stop must not mask the receipt or crash the CLI.
    }
  }
}
