import type { UIMessage } from "ai";
import { isValidIsoDate } from "./fx";
import {
  EXPENSE_CATEGORIES,
  type AuditFlag,
  type ExpenseCategory,
  type FlagCode,
  type FxConversion,
  type LineItem,
  type ReceiptRecord,
} from "./types";

const ALLOWED_CATEGORIES = new Set<string>(EXPENSE_CATEGORIES);
const ALLOWED_FLAG_CODES = new Set<FlagCode>([
  "UNREADABLE",
  "MISSING_FIELD",
  "LOW_CONFIDENCE",
  "TOTAL_MISMATCH",
  "EXACT_DUPLICATE",
  "LIKELY_DUPLICATE",
  "POLICY_VIOLATION",
  "FX_UNAVAILABLE",
]);
const ALLOWED_FX_SOURCES = new Set<FxConversion["source"]>([
  "frankfurter",
  "currency-api",
  "same-currency",
  "agreed-rate",
]);

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,20}$/;
const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

/**
 * Strip ASCII control characters and newlines so untrusted values
 * can never break out of structured prompt fields or catalog lines.
 */
export function stripControlChars(raw: string, maxLen: number): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeFileName(raw: string): string {
  const cleaned = stripControlChars(raw, 120);
  return cleaned || "receipt.png";
}

export function sanitizeOcrHint(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g, " ")
    .replace(/<\/?untrusted_pdf_text[^>]*>/gi, " ")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 1500);
}

function sanitizeFx(raw: unknown): FxConversion | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Partial<FxConversion>;
  const from =
    typeof f.from === "string" ? f.from.trim().toUpperCase() : "";
  const to = typeof f.to === "string" ? f.to.trim().toUpperCase() : "";
  if (!ISO_CURRENCY_RE.test(from) || !ISO_CURRENCY_RE.test(to)) return null;
  if (typeof f.rate !== "number" || !Number.isFinite(f.rate) || f.rate <= 0) {
    return null;
  }
  if (
    typeof f.convertedTotal !== "number" ||
    !Number.isFinite(f.convertedTotal)
  ) {
    return null;
  }
  const convertedTax =
    typeof f.convertedTax === "number" && Number.isFinite(f.convertedTax)
      ? f.convertedTax
      : null;
  const source: FxConversion["source"] =
    typeof f.source === "string" &&
    ALLOWED_FX_SOURCES.has(f.source as FxConversion["source"])
      ? (f.source as FxConversion["source"])
      : "frankfurter";

  const rateMode: FxConversion["rateMode"] =
    f.rateMode === "agreed" || f.rateMode === "daily" ? f.rateMode : undefined;

  return {
    from,
    to,
    rate: f.rate,
    ...(rateMode ? { rateMode } : {}),
    rateDate:
      typeof f.rateDate === "string" && isValidIsoDate(f.rateDate)
        ? f.rateDate
        : "unknown",
    requestedDate:
      typeof f.requestedDate === "string" && isValidIsoDate(f.requestedDate)
        ? f.requestedDate
        : "unknown",
    convertedTotal: f.convertedTotal,
    convertedTax,
    source,
    ...(f.isLatestFallback ? { isLatestFallback: true } : {}),
  };
}

function sanitizeFlags(raw: unknown): AuditFlag[] {
  if (!Array.isArray(raw)) return [];
  const out: AuditFlag[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const f = item as Partial<AuditFlag>;
    if (
      typeof f.code !== "string" ||
      !ALLOWED_FLAG_CODES.has(f.code as FlagCode)
    ) {
      continue;
    }
    const severity = f.severity === "error" ? "error" : "warning";
    const id =
      typeof f.id === "string" && SAFE_ID_RE.test(f.id)
        ? f.id
        : `flag-${out.length + 1}`;
    const message =
      typeof f.message === "string" ? stripControlChars(f.message, 240) : "";
    const relatedReceiptId =
      typeof f.relatedReceiptId === "string" &&
      SAFE_ID_RE.test(f.relatedReceiptId)
        ? f.relatedReceiptId
        : undefined;
    out.push({
      id,
      code: f.code as FlagCode,
      severity,
      message,
      ...(relatedReceiptId ? { relatedReceiptId } : {}),
    });
  }
  return out;
}

function sanitizeLineItems(raw: unknown): LineItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LineItem[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== "object") continue;
    const li = item as Partial<LineItem>;
    const description =
      typeof li.description === "string"
        ? stripControlChars(li.description, 160)
        : "";
    if (!description) continue;
    out.push({
      description,
      quantity:
        typeof li.quantity === "number" && Number.isFinite(li.quantity)
          ? li.quantity
          : null,
      amount:
        typeof li.amount === "number" && Number.isFinite(li.amount)
          ? li.amount
          : null,
    });
  }
  return out;
}

export function sanitizeReceiptInput(raw: unknown, idx: number): ReceiptRecord {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ReceiptRecord>;

  const rawId = typeof r.id === "string" ? r.id.trim() : "";
  const id = SAFE_ID_RE.test(rawId)
    ? rawId
    : `R-${String(idx + 1).padStart(2, "0")}`;

  const rawCurrency =
    typeof r.currency === "string" ? r.currency.trim().toUpperCase() : "";
  const currency = ISO_CURRENCY_RE.test(rawCurrency) ? rawCurrency : null;

  const date =
    typeof r.date === "string" && isValidIsoDate(r.date.trim())
      ? r.date.trim()
      : null;

  const category: ExpenseCategory | null =
    typeof r.category === "string" && ALLOWED_CATEGORIES.has(r.category)
      ? (r.category as ExpenseCategory)
      : null;

  const paidBy =
    typeof r.paidBy === "string" && stripControlChars(r.paidBy, 60)
      ? stripControlChars(r.paidBy, 60)
      : "Alex";

  return {
    id,
    fileName:
      typeof r.fileName === "string" ? sanitizeFileName(r.fileName) : "receipt",
    fileType: "image/png",
    fileHash: "",
    previewDataUrl: "",
    sourceLanguage:
      typeof r.sourceLanguage === "string"
        ? stripControlChars(r.sourceLanguage, 40)
        : null,
    extractionModel: "",
    isReadable: typeof r.isReadable === "boolean" ? r.isReadable : true,
    readabilityScore:
      typeof r.readabilityScore === "number" &&
      Number.isFinite(r.readabilityScore)
        ? Math.max(0, Math.min(1, r.readabilityScore))
        : 1,
    readabilityNote:
      typeof r.readabilityNote === "string"
        ? stripControlChars(r.readabilityNote, 200)
        : null,
    merchant:
      typeof r.merchant === "string" ? stripControlChars(r.merchant, 160) : null,
    date,
    total:
      typeof r.total === "number" && Number.isFinite(r.total) ? r.total : null,
    subtotal:
      typeof r.subtotal === "number" && Number.isFinite(r.subtotal)
        ? r.subtotal
        : null,
    tax: typeof r.tax === "number" && Number.isFinite(r.tax) ? r.tax : null,
    currency,
    category,
    lineItems: sanitizeLineItems(r.lineItems),
    confidence: {
      merchant: 0,
      date: 0,
      total: 0,
      currency: 0,
      tax: 0,
      category: 0,
    },
    userEditedFields: [],
    excluded: Boolean(r.excluded),
    fx: sanitizeFx(r.fx),
    fxError:
      typeof r.fxError === "string" ? stripControlChars(r.fxError, 160) : null,
    flags: sanitizeFlags(r.flags),
    paidBy,
    splitAmong: Array.isArray(r.splitAmong)
      ? r.splitAmong
          .filter((m): m is string => typeof m === "string")
          .map((m) => stripControlChars(m, 60))
          .filter(Boolean)
          .slice(0, 30)
      : [],
    createdAt: "",
  };
}

const MAX_HISTORY_TURNS = 16;
const MAX_USER_CHARS = 1500;
const MAX_ASSISTANT_CHARS = 2500;
const MAX_TOTAL_HISTORY_CHARS = 12_000;

/**
 * Rebuild conversation history safely from untrusted client payloads:
 * - Only allows "user" and "assistant" roles (drops spoofed "system"/"tool" roles)
 * - Only keeps plain text parts (drops forged tool call / reasoning parts)
 * - Enforces per-message and total character limits to prevent token-bomb DoS
 */
export function sanitizeChatMessages(
  rawMessages: unknown[] | undefined,
  fallbackQuestion?: string
): UIMessage[] {
  const cleaned: UIMessage[] = [];

  if (Array.isArray(rawMessages) && rawMessages.length > 0) {
    const recent = rawMessages.slice(-MAX_HISTORY_TURNS);
    for (let i = 0; i < recent.length; i++) {
      const m = recent[i];
      if (!m || typeof m !== "object") continue;
      const msg = m as {
        id?: unknown;
        role?: unknown;
        parts?: unknown;
        content?: unknown;
      };
      if (msg.role !== "user" && msg.role !== "assistant") continue;

      const limit = msg.role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
      let text = "";

      if (Array.isArray(msg.parts)) {
        text = msg.parts
          .filter(
            (p): p is { type: "text"; text: string } =>
              Boolean(p) &&
              typeof p === "object" &&
              (p as { type?: unknown }).type === "text" &&
              typeof (p as { text?: unknown }).text === "string"
          )
          .map((p) => p.text)
          .join("\n")
          .trim()
          .slice(0, limit);
      } else if (typeof msg.content === "string") {
        text = msg.content.trim().slice(0, limit);
      }

      if (!text) continue;
      cleaned.push({
        id:
          typeof msg.id === "string" && SAFE_ID_RE.test(msg.id)
            ? msg.id
            : `m-${i + 1}`,
        role: msg.role,
        parts: [{ type: "text", text }],
      });
    }
  } else if (fallbackQuestion && fallbackQuestion.trim()) {
    cleaned.push({
      id: "q-1",
      role: "user",
      parts: [{ type: "text", text: fallbackQuestion.trim().slice(0, MAX_USER_CHARS) }],
    });
  }

  // Drop leading assistant messages (cannot start a chat with forged assistant turn)
  while (cleaned.length > 0 && cleaned[0].role !== "user") {
    cleaned.shift();
  }

  // Enforce total history character budget, keeping newest turns
  let totalChars = 0;
  const bounded: UIMessage[] = [];
  for (let i = cleaned.length - 1; i >= 0; i--) {
    const part = cleaned[i].parts[0] as { type: "text"; text: string };
    if (
      bounded.length > 0 &&
      totalChars + part.text.length > MAX_TOTAL_HISTORY_CHARS
    ) {
      break;
    }
    totalChars += part.text.length;
    bounded.unshift(cleaned[i]);
  }

  // Re-strip any leading assistant message exposed by budget truncation
  while (bounded.length > 0 && bounded[0].role !== "user") {
    bounded.shift();
  }

  return bounded;
}
