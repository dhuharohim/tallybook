import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { isValidIsoDate } from "./fx";
import { EXPENSE_CATEGORIES } from "./types";

// Verified vision-capable and tool-calling OpenRouter free models (no random openrouter/free router)
export const DEFAULT_VISION_MODELS = [
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
];

export const DEFAULT_CHAT_MODELS = [
  "nvidia/nemotron-3.5-lightning:free",
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
];

export function getVisionModelChain(): string[] {
  const envList = process.env.OPENROUTER_VISION_MODELS;
  if (envList && envList.trim()) {
    return envList
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return DEFAULT_VISION_MODELS;
}

export function getChatModelChain(): string[] {
  const envList = process.env.OPENROUTER_CHAT_MODELS;
  if (envList && envList.trim()) {
    return envList
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return DEFAULT_CHAT_MODELS;
}

export function resolveOpenRouterClient(headerKey?: string | null) {
  const apiKey =
    (headerKey && headerKey.trim()) || process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Missing OPENROUTER_API_KEY. Configure it in .env.local or Vercel environment variables."
    );
  }

  return createOpenRouter({
    apiKey,
    headers: {
      "HTTP-Referer":
        process.env.NEXT_PUBLIC_APP_URL || "https://tallybook-blond.vercel.app",
      "X-Title": "Tallybook Expense Agent",
    },
  });
}

/**
 * Parse locale-formatted numbers safely:
 * - "288,90 EUR" -> 288.9
 * - "Rp 188.700" -> 188700
 * - "1.250.000,50" -> 1250000.5
 * - "3,190" -> 3190
 * - "$46.80" -> 46.8
 */
const THREE_DECIMAL_RE = /\b(BHD|IQD|JOD|KWD|LYD|OMR|TND)\b/i;

export function parseLocaleNumber(raw: string): number | null {
  const isThreeDecimalCurrency = THREE_DECIMAL_RE.test(raw);
  const stripped = raw.replace(/[^\d.,\-]/g, "").trim();
  if (!stripped || stripped === "-") return null;

  const isNegative = stripped.startsWith("-");
  const unsigned = isNegative ? stripped.slice(1).replace(/-/g, "") : stripped.replace(/-/g, "");
  if (!unsigned) return null;

  const hasDot = unsigned.includes(".");
  const hasComma = unsigned.includes(",");

  let normalized = unsigned;
  if (hasDot && hasComma) {
    // Whichever appears last is the decimal separator
    if (unsigned.lastIndexOf(",") > unsigned.lastIndexOf(".")) {
      normalized = unsigned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = unsigned.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = unsigned.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else if (parts.length === 2 && isThreeDecimalCurrency && parts[1].length === 3) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = unsigned.replace(/,/g, "");
    }
  } else if (hasDot) {
    const parts = unsigned.split(".");
    // Indonesian/German thousands separator like "188.700" or "1.250.000"
    // Never strip decimal from "0.500" or 3-decimal currencies (KWD, BHD, etc.)
    if (
      parts.length > 2 ||
      (!isThreeDecimalCurrency &&
        parts.length === 2 &&
        parts[1].length === 3 &&
        parts[0].length <= 3 &&
        parts[0] !== "0")
    ) {
      normalized = unsigned.replace(/\./g, "");
    }
  }

  const parsed = Number(isNegative ? `-${normalized}` : normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

const NullableNumber = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    if (typeof val === "number") return Number.isFinite(val) ? val : null;
    return parseLocaleNumber(val);
  });

const ConfidenceValue = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined) return 0;
    const n = typeof val === "number" ? val : Number(val);
    if (!Number.isFinite(n)) return 0;
    if (n > 1 && n <= 100) return Math.round(n) / 100;
    return Math.max(0, Math.min(1, n));
  });

const CategoryField = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (!val) return null;
    const lower = val.trim().toLowerCase();
    const matched = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === lower);
    if (matched) return matched;
    if (
      lower.includes("food") ||
      lower.includes("meal") ||
      lower.includes("dining") ||
      lower.includes("restaurant") ||
      lower.includes("coffee")
    )
      return "Meals";
    if (
      lower.includes("hotel") ||
      lower.includes("lodg") ||
      lower.includes("stay") ||
      lower.includes("airbnb")
    )
      return "Lodging";
    if (
      lower.includes("flight") ||
      lower.includes("air") ||
      lower.includes("train") ||
      lower.includes("travel")
    )
      return "Travel";
    if (
      lower.includes("uber") ||
      lower.includes("taxi") ||
      lower.includes("grab") ||
      lower.includes("ride") ||
      lower.includes("transit") ||
      lower.includes("transport") ||
      lower.includes("parking")
    )
      return "Transport";
    if (
      lower.includes("soft") ||
      lower.includes("saas") ||
      lower.includes("cloud") ||
      lower.includes("sub")
    )
      return "Software";
    if (
      lower.includes("office") ||
      lower.includes("suppl") ||
      lower.includes("hardware") ||
      lower.includes("equip")
    )
      return "Supplies";
    if (
      lower.includes("util") ||
      lower.includes("phone") ||
      lower.includes("internet") ||
      lower.includes("electric")
    )
      return "Utilities";
    return "Other";
  });

const DEFAULT_CONFIDENCE = {
  merchant: 0,
  date: 0,
  total: 0,
  currency: 0,
  tax: 0,
  category: 0,
};

export const ExtractedReceiptSchema = z
  .object({
    isReadable: z
      .boolean()
      .nullable()
      .optional()
      .transform((v) => v ?? false),
    readabilityScore: ConfidenceValue.default(0.5),
    readabilityNote: z.string().nullable().optional().default(null),
    sourceLanguage: z.string().nullable().optional().default(null),
    merchant: z.string().nullable().optional().default(null),
    date: z
      .string()
      .nullable()
      .optional()
      .transform((v) => {
        if (!v) return null;
        const trimmed = v.trim();
        return isValidIsoDate(trimmed) ? trimmed : null;
      }),
    total: NullableNumber.default(null),
    subtotal: NullableNumber.default(null),
    tax: NullableNumber.default(null),
    currency: z
      .string()
      .nullable()
      .optional()
      .transform((v) => {
        if (!v) return null;
        const upper = v.trim().toUpperCase();
        return /^[A-Z]{3}$/.test(upper) ? upper : null;
      }),
    category: CategoryField.default(null),
    lineItems: z
      .array(
        z.object({
          description: z
            .string()
            .nullable()
            .optional()
            .transform((v) => v?.trim() || "Item"),
          quantity: NullableNumber.default(1),
          amount: NullableNumber.default(null),
        })
      )
      .nullable()
      .optional()
      .transform((v) => v ?? []),
    confidence: z
      .object({
        merchant: ConfidenceValue.default(0),
        date: ConfidenceValue.default(0),
        total: ConfidenceValue.default(0),
        currency: ConfidenceValue.default(0),
        tax: ConfidenceValue.default(0),
        category: ConfidenceValue.default(0),
      })
      .nullable()
      .optional()
      .transform((v) => v ?? DEFAULT_CONFIDENCE),
  })
  .refine(
    (data) =>
      data.isReadable === false ||
      Boolean(data.merchant) ||
      data.total !== null ||
      Boolean(data.date),
    {
      message:
        "Model returned empty readable receipt; retrying next model in chain",
    }
  );

export type ExtractedReceiptPayload = z.infer<typeof ExtractedReceiptSchema>;

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf("{");
    const last = candidate.lastIndexOf("}");
    if (first !== -1 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1));
    }
    throw new Error("Model response did not contain valid JSON");
  }
}
