// How Verdicts are worded (UX spec §5.1; P22). Safe to import in the browser.
// Subject to Product HQ review with P12.

export const VERDICT_LABELS = {
  well_supported: "Well supported",
  some_support: "Some support",
  mixed: "Mixed",
  not_supported: "Not supported",
  insufficient_evidence: "Insufficient evidence",
} as const;

export const VERDICT_MEANINGS = {
  well_supported: "Several good studies agree with this claim.",
  some_support: "Some research points this way, but it is limited.",
  mixed: "Studies disagree. Both sides are shown below.",
  not_supported: "The research found no effect, or the opposite.",
  insufficient_evidence:
    "We found too little research to judge this claim. That doesn't mean it's false.",
} as const;

export type VerdictKey = keyof typeof VERDICT_LABELS;

/** "Ada Lovelace, Grace Hopper, Alan Turing et al." */
export function authorList(authors: string[]): string {
  return authors.length > 3 ? `${authors.slice(0, 3).join(", ")} et al.` : authors.join(", ");
}
