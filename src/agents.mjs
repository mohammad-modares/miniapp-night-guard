// The four Night Guard agents. Deterministic on purpose: verdicts must be
// reproducible and evidence-backed, so no model output can invent a finding.
// A local Ollama model (via Tirion) helped build this project; the runtime
// pipeline itself needs no API key and no network.

import { createHash } from "node:crypto";
import { RULES, levelForScore, manifestText } from "./rules.mjs";

/** Scout: normalize a raw manifest, hash it for dedupe/checkpointing. */
export function scout(raw) {
  const manifest = {
    id: String(raw.id ?? raw.botUsername ?? raw.name ?? "unknown"),
    name: String(raw.name ?? "").trim(),
    description: String(raw.description ?? "").trim(),
    botUsername: String(raw.botUsername ?? "").trim(),
    urls: Array.isArray(raw.urls) ? raw.urls.map(String) : [],
    claimedFeatures: Array.isArray(raw.claimedFeatures)
      ? raw.claimedFeatures.map(String)
      : [],
  };
  const hash = createHash("sha256")
    .update(manifestText(manifest))
    .digest("hex")
    .slice(0, 16);
  return { ...manifest, hash };
}

/** Analyst: run every rule, collect evidence-backed findings and a score. */
export function analyst(manifest) {
  const text = manifestText(manifest);
  const findings = [];
  for (const rule of RULES) {
    const match = text.match(rule.pattern);
    if (match) {
      findings.push({
        ruleId: rule.id,
        label: rule.label,
        severity: rule.severity,
        evidence: match[0],
      });
    }
  }
  const score = findings.reduce((sum, f) => sum + f.severity, 0);
  return { score, level: levelForScore(score), findings };
}

/**
 * Verifier: adversarial second pass. Every finding's evidence must literally
 * appear in the manifest; unsupported findings are dropped and the verdict is
 * recomputed. A reject with no high-severity finding is downgraded to review
 * for a human instead of being auto-rejected.
 */
export function verifier(manifest, verdict) {
  const text = manifestText(manifest).toLowerCase();
  const supported = verdict.findings.filter((f) =>
    text.includes(f.evidence.toLowerCase()),
  );
  const dropped = verdict.findings.length - supported.length;
  const score = supported.reduce((sum, f) => sum + f.severity, 0);
  let level = levelForScore(score);
  let note = dropped > 0 ? `dropped ${dropped} unsupported finding(s)` : "all evidence verified";
  if (level === "reject" && score < 80 && !supported.some((f) => f.severity >= 35)) {
    level = "review";
    note += "; reject downgraded to review (no high-severity finding)";
  }
  return { score, level, findings: supported, verifierNote: note };
}

/** Reporter: render the morning report a human reads with coffee. */
export function reporter(results, meta) {
  const counts = { clean: 0, review: 0, reject: 0 };
  for (const r of results) counts[r.level] += 1;
  const lines = [
    "# MiniApp Night Guard — morning report",
    "",
    `- Run started: ${meta.startedAt}`,
    `- Report generated: ${meta.generatedAt}`,
    `- Manifests scanned: ${results.length}`,
    `- Clean: ${counts.clean} · Needs human review: ${counts.review} · Rejected: ${counts.reject}`,
    `- Omega harness receipt: ${meta.omegaReceipt ?? "not run"}`,
    "",
    "| App | Bot | Verdict | Score | Evidence |",
    "| --- | --- | --- | ---: | --- |",
  ];
  for (const r of results) {
    const evidence =
      r.findings.map((f) => `${f.label}: "${f.evidence}"`).join("; ") || "—";
    lines.push(
      `| ${r.name} | ${r.botUsername} | ${r.level} | ${r.score} | ${evidence} |`,
    );
  }
  lines.push(
    "",
    "Verdicts are deterministic rule matches with quoted evidence, verified by a",
    "second agent pass. `review` items need a human decision; nothing here",
    "auto-publishes or auto-bans a real submission.",
    "",
  );
  return lines.join("\n");
}
