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

export type DocumentChangeAction =
  | "extracted"
  | "edited"
  | "excluded"
  | "included"
  | "split_updated"
  | "deleted"
  | "fx_agreed"
  | "policy_updated";

export interface FieldChangeDiff {
  field: string;
  before: string;
  after: string;
}

export interface DocumentChangeLog {
  id: string;
  timestamp: string; // ISO 8601 UTC
  byUser: string;
  action: DocumentChangeAction;
  receiptId?: string;
  documentLabel: string;
  summary: string;
  changes?: FieldChangeDiff[];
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

  // Per-document immutable change log (timestamp + actor + field diffs)
  changeLog?: DocumentChangeLog[];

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
  CHF: { meal: 55, receipt: 450 },
  SGD: { meal: 80, receipt: 650 },
  AUD: { meal: 90, receipt: 750 },
  CAD: { meal: 85, receipt: 700 },
  NZD: { meal: 100, receipt: 820 },
  AED: { meal: 220, receipt: 1850 },
  SAR: { meal: 225, receipt: 1875 },
  MYR: { meal: 270, receipt: 2250 },
  PLN: { meal: 240, receipt: 2000 },
  BRL: { meal: 330, receipt: 2750 },
  CNY: { meal: 430, receipt: 3600 },
  HKD: { meal: 470, receipt: 3900 },
  SEK: { meal: 630, receipt: 5250 },
  NOK: { meal: 650, receipt: 5400 },
  MXN: { meal: 1200, receipt: 10000 },
  ZAR: { meal: 1100, receipt: 9000 },
  TWD: { meal: 1950, receipt: 16200 },
  THB: { meal: 2100, receipt: 17500 },
  TRY: { meal: 2100, receipt: 17500 },
  PHP: { meal: 3500, receipt: 29000 },
  INR: { meal: 5000, receipt: 40000 },
  BDT: { meal: 7200, receipt: 60000 },
  JPY: { meal: 9000, receipt: 75000 },
  PKR: { meal: 16800, receipt: 140000 },
  HUF: { meal: 23000, receipt: 190000 },
  CLP: { meal: 58000, receipt: 480000 },
  KRW: { meal: 85000, receipt: 700000 },
  IDR: { meal: 950000, receipt: 8000000 },
  VND: { meal: 1500000, receipt: 12500000 },
};

export function defaultPolicyForCurrency(currency: string): SpendingPolicy {
  const preset = CURRENCY_POLICY_SCALE[currency.toUpperCase()] ?? null;
  return {
    enabled: true,
    maxMealAmount: preset ? preset.meal : null,
    maxReceiptAmount: preset ? preset.receipt : null,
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
