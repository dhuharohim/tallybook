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

export type FlagSeverity = "error" | "warning";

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
  dailyRate?: number;
  agreedRate?: number | null;
  rateMode?: "daily" | "agreed";
  rateDate: string;
  requestedDate: string;
  convertedTotal: number;
  convertedTax: number | null;
  source: "frankfurter" | "currency-api" | "same-currency" | "agreed-rate";
  isLatestFallback?: boolean;
}

export interface ReceiptRecord {
  id: string; // e.g. R-01
  fileName: string;
  fileType: string;
  fileHash: string;
  previewDataUrl: string;
  sourceLanguage: string | null;
  extractionModel: string;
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
  excluded: boolean;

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
  customFlagKeywords?: string[]; // user-defined restricted item/merchant keywords
  requireTaxAbove: number | null; // in target currency
}

export const DEFAULT_CUSTOM_FLAG_KEYWORDS = [
  "minibar",
  "spa",
  "gift card",
  "casino",
  "tobacco",
];

export const DEFAULT_POLICY: SpendingPolicy = {
  enabled: true,
  maxMealAmount: 60,
  maxReceiptAmount: 500,
  blockAlcohol: true,
  customFlagKeywords: [...DEFAULT_CUSTOM_FLAG_KEYWORDS],
  requireTaxAbove: null,
};

const CURRENCY_POLICY_SCALE: Record<string, { meal: number; receipt: number }> = {
  USD: { meal: 60, receipt: 500 },
  EUR: { meal: 55, receipt: 450 },
  GBP: { meal: 50, receipt: 400 },
  SGD: { meal: 80, receipt: 650 },
  AUD: { meal: 90, receipt: 750 },
  CAD: { meal: 85, receipt: 700 },
  INR: { meal: 5000, receipt: 40000 },
  JPY: { meal: 9000, receipt: 75000 },
  IDR: { meal: 950000, receipt: 8000000 },
};

export function defaultPolicyForCurrency(currency: string): SpendingPolicy {
  const preset = CURRENCY_POLICY_SCALE[currency.toUpperCase()] ?? {
    meal: 60,
    receipt: 500,
  };
  return {
    enabled: true,
    maxMealAmount: preset.meal,
    maxReceiptAmount: preset.receipt,
    blockAlcohol: true,
    customFlagKeywords: [...DEFAULT_CUSTOM_FLAG_KEYWORDS],
    requireTaxAbove: null,
  };
}

export interface CategoryTotal {
  category: string;
  amount: number;
  count: number;
  sharePct: number;
}

export interface WeeklyTotal {
  weekKey: string; // Monday ISO date YYYY-MM-DD (or 9999-99-99 for undated)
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
  unconvertedIncludedCount: number;
  errorFlagCount: number;
  warningFlagCount: number;
  policyViolationCount: number;
  categories: CategoryTotal[];
  weekly: WeeklyTotal[];
}

export interface MemberBalance {
  member: string;
  paid: number;
  share: number;
  net: number;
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
  amountText: string;
}
