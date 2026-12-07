// How Risk levels and the medical notice are worded (UX spec §5.2, §5.3; P12).
// Safe to import in the browser. Subject to Product HQ review.

export const RISK_LABELS = {
  low: "Low risk",
  elevated: "Elevated risk",
  high: "High risk",
} as const;

export const ELEVATED_MESSAGE =
  "This involves supplements, diet or demanding exercise. Talk to a health professional before you try it, especially if you take medication or have a health condition.";

export const HIGH_TITLE = "Do not act on this without a health professional.";
export const HIGH_MESSAGE =
  "It involves medication, fasting or treating a medical condition, which can cause serious harm.";

export const NOT_MEDICAL_ADVICE =
  "Life Library is not medical advice. Verdicts summarise research found automatically and can be wrong or out of date. Talk to a health professional before changing your medication, diet, supplements or exercise.";

export const NO_CLAIMS_MESSAGE =
  "No checkable claims found. This reads as an opinion or personal experience, so there is nothing to evaluate.";
