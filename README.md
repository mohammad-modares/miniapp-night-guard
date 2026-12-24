# MiniApp Night Guard

An Omega agent team that works while you sleep: it re-scans Telegram Mini App
marketplace submission manifests overnight for scam/drainer patterns, verifies
every finding against quoted evidence, checkpoints after every item so a crash
never loses or repeats work, and writes a morning report for a human decision.

**Demo video:** https://youtu.be/xU7pKMSUkow

Built for the **Night Shift AI Hackathon** (WeMakeDevs) with **Tirion** (Sonar's
coding agent) running a free local model via **Ollama** (`qwen2.5:3b`), and
**Omega** by Future AGI (`@future-agi/omega-core`, `@future-agi/omega-sdk`,
`@future-agi/omega-memory`) as the durable agent harness. No API key, no paid
model, no network needed at runtime: verdicts are deterministic rules, so they
are reproducible and cannot be hallucinated.

## The agent team

| Agent | Job |
| --- | --- |
| **Scout** | Normalizes each manifest, hashes its content for dedupe/checkpointing |
| **Analyst** | Runs 8 scam/drainer rules (seed-phrase asks, guaranteed profit, impersonation, wallet-connect mismatch, look-alike domains, fee-to-unlock, urgency pressure) and quotes exact evidence |
| **Verifier** | Adversarial second pass: drops any finding whose evidence does not literally appear in the manifest; downgrades unsupported rejects to human review |
| **Reporter** | Writes `runs/morning-report.md` — counts, verdict table, quoted evidence |

After the scan, an **Omega harness** (`defineHarness` from
`@future-agi/omega-sdk`) runs a governed command that independently verifies
the morning report exists on disk; its receipt (`passed`) is recorded in the
report and the event log, and its promotion ledger persists under `.omega/`.

## Run it

Requires Node.js ≥ 22.18.

```powershell
npm.cmd install
npm.cmd test
npm.cmd run demo
```

- `npm.cmd test` — rule, verifier, and checkpoint-resume tests.
- `npm.cmd run demo` — one pass over the 12 sample manifests in
  `data/manifests.json`; writes `runs/events.jsonl` (timestamped log),
  `runs/state.json` (checkpoint) and `runs/morning-report.md`.
- **Pull-the-plug test:** `node src/index.mjs --limit 3`, then run
  `node src/index.mjs` again — it resumes and scans only the remaining
  manifests (`skip_already_done` in the log). Killing the process mid-run
  behaves the same way: state is checkpointed after every item.
- **The real overnight run (≥6 hours unattended):**
  `npm.cmd run night` — cycles the queue every ~4 minutes for 6 hours with
  heartbeat events, laptop plugged in and sleep disabled. The log timestamps
  in `runs/events.jsonl` are the proof; commit `runs/` with the submission.

Use your own queue with `--input path/to/manifests.json` (same shape as
`data/manifests.json`) and `--out runs` for the output folder. Set `OMEGA=off`
to skip the Omega harness step.

## SonarQube Cloud

1. Sign in at <https://sonarcloud.io> with GitHub (free for public projects).
2. Import this repository; keep the default Automatic Analysis.
3. In `sonar-project.properties`, replace `YOUR_GITHUB_ORG` /
   `YOUR_PROJECT_KEY` with the values SonarQube Cloud shows for the project
   (only needed if you later switch to CI-based analysis).
4. Push to `main` and confirm the quality gate passes; link the project in
   the hackathon submission.

## Honest scope

Sample manifests are synthetic fixtures modelled on real rejection patterns
(seed-phrase asks, guaranteed profit, impersonation). Verdicts are rule
matches with quoted evidence for a human to act on — nothing here
auto-publishes, auto-bans, or touches a production marketplace. `review`
means "a human decides in the morning", which is the point of the night shift.

## Tools used

- Tirion (main builder) + Ollama `qwen2.5:3b` local model — $0
- Omega by Future AGI — durable harness, governed verification command
- SonarQube Cloud — quality gate on `main`
- Node.js ≥ 22.18, zero runtime dependencies beyond Omega
