import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { EXPENSE_CATEGORIES } from "./types";

export const DEFAULT_VISION_MODELS = [
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
  "openrouter/free",
];

export const DEFAULT_CHAT_MODELS = [
  "nvidia/nemotron-3.5-lightning:free",
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "openrouter/free",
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
  const apiKey = (headerKey && headerKey.trim()) || process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Missing OPENROUTER_API_KEY. Set it in .env.local or provide a temporary key in Settings."
    );
  }

  return createOpenRouter({
    apiKey,
    headers: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://tallybook.vercel.app",
      "X-Title": "Tallybook Expense Agent",
    },
  });
}

const NullableNumber = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    if (typeof val === "number") return Number.isFinite(val) ? val : null;
    const cleaned = val.replace(/[^0-9.\-]/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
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
    if (lower.includes("food") || lower.includes("meal") || lower.includes("dining") || lower.includes("restaurant") || lower.includes("coffee")) return "Meals";
    if (lower.includes("hotel") || lower.includes("lodg") || lower.includes("stay") || lower.includes("airbnb")) return "Lodging";
    if (lower.includes("flight") || lower.includes("air") || lower.includes("train") || lower.includes("travel")) return "Travel";
    if (lower.includes("uber") || lower.includes("taxi") || lower.includes("grab") || lower.includes("ride") || lower.includes("transit") || lower.includes("transport") || lower.includes("parking")) return "Transport";
    if (lower.includes("soft") || lower.includes("saas") || lower.includes("cloud") || lower.includes("sub")) return "Software";
    if (lower.includes("office") || lower.includes("suppl") || lower.includes("hardware") || lower.includes("equip")) return "Supplies";
    if (lower.includes("util") || lower.includes("phone") || lower.includes("internet") || lower.includes("electric")) return "Utilities";
    return "Other";
  });

export const ExtractedReceiptSchema = z.object({
  isReadable: z.boolean().default(true),
  readabilityScore: ConfidenceValue.default(0.8),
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
      return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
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
        description: z.string().default("Item"),
        quantity: NullableNumber.default(1),
        amount: NullableNumber.default(null),
      })
    )
    .optional()
    .default([]),
  confidence: z
    .object({
      merchant: ConfidenceValue.default(0),
      date: ConfidenceValue.default(0),
      total: ConfidenceValue.default(0),
      currency: ConfidenceValue.default(0),
      tax: ConfidenceValue.default(0),
      category: ConfidenceValue.default(0),
    })
    .optional()
    .default({
      merchant: 0,
      date: 0,
      total: 0,
      currency: 0,
      tax: 0,
      category: 0,
    }),
});

export type ExtractedReceiptPayload = z.infer<typeof ExtractedReceiptSchema>;

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip ```json ... ``` fences if present
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Attempt to locate outermost JSON object
    const first = candidate.indexOf("{");
    const last = candidate.lastIndexOf("}");
    if (first !== -1 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1));
    }
    throw new Error("Model response did not contain valid JSON");
  }
}
