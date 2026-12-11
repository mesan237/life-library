// How processing statuses and reasons are shown (UX spec §4). Safe to import in the browser.

export const STATUS_LABELS = {
  pending: "Waiting",
  running: "Working…",
  completed: "Done",
  failed: "Couldn't finish",
  skipped: "Not processed",
} as const;

export const STEP_LABELS = {
  claims: "Claims",
  categorization: "Category and Tags",
  summary: "Summary",
  evaluations: "Evaluations",
} as const;

/** User-facing message for each reason code (AI spec §4). */
export const REASON_MESSAGES: Record<string, string> = {
  ai_off: "AI is turned off.",
  account_deletion: "Not processed: your account was scheduled for deletion.",
  quota_reached: "You've used this month's AI budget.",
  global_cap_reached: "Processing is paused for everyone for a while. Your Discovery is safe.",
  content_not_found: "This page doesn't exist any more.",
  content_blocked: "This page is behind a paywall or login, so we can't read it.",
  content_unsupported: "We can't read this kind of link yet.",
  content_too_large: "This document is too large to read.",
  content_no_text: "This PDF has no readable text (it may be scanned).",
  content_timeout: "The page took too long to load.",
  provider_error: "The AI service didn't respond.",
  evidence_search_error: "The research databases didn't respond.",
  invalid_output: "The AI gave an answer we couldn't trust, so we didn't keep it.",
  model_refused: "The AI declined to process this.",
};

export function reasonMessage(reason: string | null): string {
  return (reason && REASON_MESSAGES[reason]) ?? "Something went wrong.";
}
