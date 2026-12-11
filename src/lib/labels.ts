import type { FlagCode } from "./types";

const FLAG_LABELS: Record<FlagCode, string> = {
  UNREADABLE: "Unreadable",
  MISSING_FIELD: "Missing field",
  LOW_CONFIDENCE: "Low confidence",
  TOTAL_MISMATCH: "Total mismatch",
  EXACT_DUPLICATE: "Exact duplicate",
  LIKELY_DUPLICATE: "Likely duplicate",
  POLICY_VIOLATION: "Policy check",
  FX_UNAVAILABLE: "Rate unavailable",
};

export function formatFlagLabel(code: FlagCode): string {
  return FLAG_LABELS[code] || code;
}
