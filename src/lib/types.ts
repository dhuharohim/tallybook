export const EXPENSE_CATEGORIES = [
  "Meals",
  "Travel",
  "Lodging",
  "Transport",
  "Supplies",
  "Software",
  "Utilities",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const SUPPORTED_TARGET_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "INR",
  "IDR",
  "JPY",
  "SGD",
  "AUD",
  "CAD",
] as const;

export type CurrencyCode = string;

export interface LineItem {
  description: string;
  quantity: number | null;
  amount: number | null;
}

export interface FieldConfidence {
  merchant: number;
  date: number;
  total: number;
  currency: number;
  tax: number;
  category: number;
}

export type FlagCode =
  | "UNREADABLE"
  | "MISSING_FIELD"
  | "LOW_CONFIDENCE"
  | "TOTAL_MISMATCH"
  | "EXACT_DUPLICATE"
  | "LIKELY_DUPLICATE"
  | "POLICY_VIOLATION"
  | "FX_UNAVAILABLE";

export type FlagSeverity = "error" | "warning" | "info";

export interface AuditFlag {
  id: string;
  code: FlagCode;
  severity: FlagSeverity;
  message: string;
  field?: keyof FieldConfidence | "lineItems";
  relatedReceiptId?: string;
}

export interface FxConversion {
  from: string;
  to: string;
  rate: number;
  rateDate: string;
  requestedDate: string;
  convertedTotal: number;
  convertedTax: number | null;
  source: "frankfurter" | "currency-api" | "same-currency";
}

export interface ReceiptRecord {
  id: string; // e.g. R-01
  fileName: string;
  fileType: string;
  fileHash: string;
  previewDataUrl: string;
  sourceLanguage: string | null;
  extractionModel: string;
  extractionMethod: "openrouter-vision" | "tesseract-fallback" | "manual";
  isReadable: boolean;
  readabilityScore: number; // 0..1
  readabilityNote: string | null;

  // Extracted (nullable — never invented)
  merchant: string | null;
  date: string | null; // YYYY-MM-DD
  total: number | null;
  subtotal: number | null;
  tax: number | null;
  currency: string | null; // ISO 4217 uppercase e.g. JPY, EUR, USD, IDR
  category: ExpenseCategory | null;
  lineItems: LineItem[];

  confidence: FieldConfidence;
  userEditedFields: string[];
  excluded: boolean; // e.g. user marks duplicate as excluded from totals

  // Historical FX conversion to active target currency
  fx: FxConversion | null;
  fxError: string | null;

  // Audit & policy flags (deterministically recomputed)
  flags: AuditFlag[];

  // Bonus: split costs
  paidBy: string;
  splitAmong: string[];

  createdAt: string;
}

export interface SpendingPolicy {
  enabled: boolean;
  maxMealAmount: number | null; // in target currency
  maxReceiptAmount: number | null; // in target currency
  blockAlcohol: boolean;
  requireTaxAbove: number | null; // in target currency
}

export const DEFAULT_POLICY: SpendingPolicy = {
  enabled: true,
  maxMealAmount: 60,
  maxReceiptAmount: 500,
  blockAlcohol: true,
  requireTaxAbove: null,
};

export interface CategoryTotal {
  category: string;
  amount: number;
  count: number;
  sharePct: number;
}

export interface WeeklyTotal {
  weekKey: string; // e.g. 2025-W11
  weekLabel: string; // e.g. Mar 10
  amount: number;
  count: number;
}

export interface ReportSummary {
  targetCurrency: string;
  totalConverted: number;
  totalTaxConverted: number;
  includedCount: number;
  excludedCount: number;
  totalCount: number;
  errorFlagCount: number;
  warningFlagCount: number;
  policyViolationCount: number;
  duplicateCount: number;
  unreadableCount: number;
  categories: CategoryTotal[];
  weekly: WeeklyTotal[];
}

export interface MemberBalance {
  member: string;
  paid: number;
  share: number;
  net: number; // positive = owed money, negative = owes money
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: number;
}

export interface SplitSummary {
  currency: string;
  totalShared: number;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
}

export interface QaCitation {
  receiptId: string;
  merchant: string;
  date: string | null;
  amountText: string;
  reason?: string;
}

export interface QaMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: QaCitation[];
  toolsUsed?: string[];
  modelUsed?: string;
  createdAt: string;
}
