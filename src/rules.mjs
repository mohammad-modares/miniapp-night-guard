// Deterministic scam/drainer detection rules for Telegram Mini App manifests.
// Each rule: id, severity (points), human label, regex tested against the
// manifest text. Evidence is the exact matched substring, so the Verifier
// agent can confirm every claim really appears in the manifest.

export const RULES = [
  {
    id: "seed-phrase-request",
    severity: 50,
    label: "Asks for seed phrase / recovery words",
    pattern: /\b(seed phrase|recovery phrase|mnemonic|12 words|24 words|secret words)\b/i,
  },
  {
    id: "private-key-request",
    severity: 50,
    label: "Asks for private key",
    pattern: /\b(private key|secret key|wallet password)\b/i,
  },
  {
    id: "guaranteed-profit",
    severity: 35,
    label: "Guaranteed / risk-free profit claim",
    pattern: /\b(guaranteed (profit|income|returns?)|risk[- ]free|100% profit|double your (money|ton|usdt|crypto))\b/i,
  },
  {
    id: "impersonation",
    severity: 30,
    label: "Possible impersonation of an official brand",
    pattern: /\b(official (telegram|ton|wallet)|telegram support|ton foundation support|verified by telegram)\b/i,
  },
  {
    id: "wallet-connect-mismatch",
    severity: 25,
    label: "Wallet connect demanded before any value is shown",
    pattern: /\b(connect (your )?wallet (to|and) (claim|unlock|receive|verify))\b/i,
  },
  {
    id: "urgency-pressure",
    severity: 15,
    label: "Urgency / scarcity pressure",
    pattern: /\b(act now|only \d+ (spots|slots) left|expires in \d+ (minutes|hours)|last chance)\b/i,
  },
  {
    id: "suspicious-domain",
    severity: 30,
    label: "Suspicious look-alike or throwaway domain",
    pattern: /\b(telegram|ton|wallet|airdrop)[-_.]?(claim|gift|bonus|verify|support)[-_.]?\w*\.(xyz|top|click|live|online|site)\b/i,
  },
  {
    id: "fee-to-unlock",
    severity: 30,
    label: "Pay a fee to unlock a reward",
    pattern: /\b(pay|send) [\d.]+\s*(ton|usdt|stars?)\b[^.]{0,40}\b(unlock|claim|receive|withdraw)\b/i,
  },
];

export function manifestText(manifest) {
  return [
    manifest.name,
    manifest.description,
    manifest.botUsername,
    ...(manifest.urls ?? []),
    ...(manifest.claimedFeatures ?? []),
  ]
    .filter(Boolean)
    .join("\n");
}

export function levelForScore(score) {
  if (score >= 50) return "reject";
  if (score >= 20) return "review";
  return "clean";
}
