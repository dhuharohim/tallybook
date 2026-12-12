import { formatMoney, isZeroDecimalCurrency, roundCurrency } from "./fx";
import type { AuditFlag, ReceiptRecord, SpendingPolicy } from "./types";

const ALCOHOL_KEYWORDS = [
  "beer",
  "lager",
  "ipa",
  "ale",
  "stout",
  "pilsner",
  "wine",
  "merlot",
  "cabernet",
  "chardonnay",
  "prosecco",
  "champagne",
  "whisky",
  "whiskey",
  "bourbon",
  "scotch",
  "vodka",
  "gin",
  "rum",
  "tequila",
  "cocktail",
  "martini",
  "mojito",
  "negroni",
  "sake",
  "shochu",
  "soju",
  "bier",
  "wein",
  "bir",
  "bintang",
  "heineken",
  "guinness",
  "asahi",
  "sapporo",
  "kirin",
  "draft pint",
  "pint of",
  "ビール",
  "生ビール",
  "日本酒",
  "ワイン",
  "ハイボール",
];

const ALCOHOL_REGEX = new RegExp(
  `(^|[^a-zA-Z])(${ALCOHOL_KEYWORDS.map((k) =>
    k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  ).join("|")})([^a-zA-Z]|$)`,
  "i"
);

const NON_ALCOHOL_EXCLUSION_RE =
  /\b(ginger\s+ale|root\s+beer|non[-\s]?alcoholic|alcohol[-\s]?free|0\.0%|0%|vinegar|cooking\s+wine|bir\s+pletok)\b/gi;

function isAlcoholText(text: string): boolean {
  // Strip explicitly non-alcoholic phrases first so mixed items like "Root Beer & Draft Beer" still trigger
  const cleaned = text.replace(NON_ALCOHOL_EXCLUSION_RE, " ");
  return ALCOHOL_REGEX.test(cleaned);
}

const UNSPACED_SCRIPT_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

export function buildCustomKeywordRegex(kw: string): RegExp {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (UNSPACED_SCRIPT_RE.test(kw)) {
    return new RegExp(escaped, "iu");
  }
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, "iu");
}

export function matchCustomKeyword(
  receipt: Pick<ReceiptRecord, "lineItems" | "merchant">,
  kw: string
): { matchedItem?: string; matchedMerchant?: string } | null {
  const cleaned = kw.trim();
  if (!cleaned) return null;
  const re = buildCustomKeywordRegex(cleaned);
  const matchedItem = receipt.lineItems.find((item) => re.test(item.description));
  if (matchedItem) return { matchedItem: matchedItem.description };
  if (receipt.merchant && re.test(receipt.merchant)) {
    return { matchedMerchant: receipt.merchant };
  }
  return null;
}

export function normalizeMerchant(name: string | null): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function dateDiffDays(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(da) || Number.isNaN(db)) return null;
  return Math.abs(Math.round((da - db) / 86_400_000));
}

export interface LineMathExpected {
  expected: number;
  includesTax: boolean;
  lineSum: number;
}

/**
 * Computes expected total from line items (+ tax when tax-exclusive is closer to printed total).
 * Returns null if lineItems is empty or contains unreadable (null) item amounts.
 */
export function computeExpectedLineTotal(
  receipt: ReceiptRecord
): LineMathExpected | null {
  if (receipt.total === null || receipt.lineItems.length === 0) return null;
  // Do not false-flag when some line items could not be parsed
  if (
    receipt.lineItems.some(
      (item) => typeof item.amount !== "number" || !Number.isFinite(item.amount)
    )
  ) {
    return null;
  }

  const currency = receipt.currency || "USD";
  const lineSum = receipt.lineItems.reduce(
    (acc, item) => acc + (item.amount as number),
    0
  );
  const diffDirect = Math.abs(lineSum - receipt.total);
  const diffWithTax =
    receipt.tax !== null
      ? Math.abs(lineSum + receipt.tax - receipt.total)
      : Number.POSITIVE_INFINITY;

  const includesTax = receipt.tax !== null && diffWithTax < diffDirect;
  const rawExpected = includesTax ? lineSum + (receipt.tax ?? 0) : lineSum;
  return {
    expected: roundCurrency(rawExpected, currency),
    includesTax,
    lineSum: roundCurrency(lineSum, currency),
  };
}

export function checkLineItemMismatch(receipt: ReceiptRecord): AuditFlag | null {
  const math = computeExpectedLineTotal(receipt);
  if (!math || receipt.total === null) return null;

  const currency = receipt.currency || "USD";
  const tolerance = isZeroDecimalCurrency(currency)
    ? Math.max(2, Math.abs(receipt.total) * 0.005)
    : Math.max(0.03, Math.abs(receipt.total) * 0.005);

  const bestDiff = Math.abs(math.expected - receipt.total);
  if (bestDiff <= tolerance) return null;

  const delta = roundCurrency(receipt.total - math.expected, currency);
  const sign = delta > 0 ? "+" : "";

  return {
    id: `${receipt.id}-math`,
    code: "TOTAL_MISMATCH",
    severity: "error",
    field: "total",
    message: `Printed total (${formatMoney(receipt.total, currency)}) does not match line items${
      math.includesTax ? " + tax" : ""
    } (${formatMoney(math.expected, currency)}, diff ${sign}${formatMoney(delta, currency)}).`,
  };
}

export function checkPolicyViolations(
  receipt: ReceiptRecord,
  policy: SpendingPolicy,
  targetCurrency: string
): AuditFlag[] {
  if (!policy.enabled || !receipt.isReadable) return [];
  const flags: AuditFlag[] = [];
  const converted =
    receipt.fx && receipt.fx.to.toUpperCase() === targetCurrency.toUpperCase()
      ? receipt.fx.convertedTotal
      : null;

  if (
    policy.maxMealAmount !== null &&
    receipt.category === "Meals" &&
    converted !== null &&
    converted > policy.maxMealAmount
  ) {
    flags.push({
      id: `${receipt.id}-policy-meal`,
      code: "POLICY_VIOLATION",
      severity: "warning",
      field: "total",
      message: `Meal expense (${formatMoney(converted, targetCurrency)}) exceeds policy limit of ${formatMoney(policy.maxMealAmount, targetCurrency)}.`,
    });
  }

  if (
    policy.maxReceiptAmount !== null &&
    converted !== null &&
    converted > policy.maxReceiptAmount
  ) {
    flags.push({
      id: `${receipt.id}-policy-max`,
      code: "POLICY_VIOLATION",
      severity: "warning",
      field: "total",
      message: `Receipt total (${formatMoney(converted, targetCurrency)}) exceeds single-receipt limit of ${formatMoney(policy.maxReceiptAmount, targetCurrency)}.`,
    });
  }

  if (policy.blockAlcohol) {
    const matchedItem = receipt.lineItems.find((item) =>
      isAlcoholText(item.description)
    );
    const matchedMerchant =
      !matchedItem && receipt.merchant && isAlcoholText(receipt.merchant);
    if (matchedItem || matchedMerchant) {
      flags.push({
        id: `${receipt.id}-policy-alcohol`,
        code: "POLICY_VIOLATION",
        severity: "warning",
        field: "lineItems",
        message: matchedItem
          ? `Policy blocks alcohol expenses (matched line item: "${matchedItem.description}").`
          : `Policy blocks alcohol expenses (matched merchant: "${receipt.merchant}").`,
      });
    }
  }

  const customKeywords = (policy.customFlagKeywords ?? [])
    .map((k) => k.trim())
    .filter((k) => k.length > 0);

  if (customKeywords.length > 0) {
    for (let kwIdx = 0; kwIdx < customKeywords.length; kwIdx++) {
      const kw = customKeywords[kwIdx];
      const match = matchCustomKeyword(receipt, kw);
      if (match) {
        const asciiSlug = kw
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        flags.push({
          id: `${receipt.id}-policy-kw-${kwIdx}-${asciiSlug || "u"}`,
          code: "POLICY_VIOLATION",
          severity: "warning",
          field: "lineItems",
          message: match.matchedItem
            ? `Custom policy rule "${kw}" flagged line item: "${match.matchedItem}".`
            : `Custom policy rule "${kw}" flagged merchant: "${match.matchedMerchant}".`,
        });
      }
    }
  }

  if (
    policy.requireTaxAbove !== null &&
    converted !== null &&
    converted >= policy.requireTaxAbove &&
    receipt.tax === null
  ) {
    flags.push({
      id: `${receipt.id}-policy-tax`,
      code: "POLICY_VIOLATION",
      severity: "warning",
      field: "tax",
      message: `Tax amount is required for receipts over ${formatMoney(policy.requireTaxAbove, targetCurrency)}.`,
    });
  }

  return flags;
}

export function auditAllReceipts(
  receipts: ReceiptRecord[],
  policy: SpendingPolicy,
  targetCurrency: string
): ReceiptRecord[] {
  return receipts.map((receipt, idx) => {
    const flags: AuditFlag[] = [];
    const edited = new Set(receipt.userEditedFields);

    // 1. Unreadable receipt check — clears once the user manually supplies core values
    const allCoreEmpty =
      !receipt.merchant?.trim() && receipt.total === null && !receipt.date;
    const manuallyRepaired =
      receipt.isReadable && edited.size > 0 && !allCoreEmpty;
    if (
      !manuallyRepaired &&
      (!receipt.isReadable || receipt.readabilityScore < 0.45 || allCoreEmpty)
    ) {
      flags.push({
        id: `${receipt.id}-unreadable`,
        code: "UNREADABLE",
        severity: "error",
        message:
          receipt.readabilityNote ||
          "Receipt image appears blurry, cropped, or unreadable. No values were guessed; enter fields manually or upload a clearer photo.",
      });
    }

    // 2. Missing required fields
    const requiredFields: Array<{
      key: keyof ReceiptRecord["confidence"];
      label: string;
      missing: boolean;
    }> = [
      { key: "merchant", label: "merchant", missing: !receipt.merchant?.trim() },
      { key: "date", label: "date", missing: !receipt.date?.trim() },
      { key: "total", label: "total", missing: receipt.total === null },
      { key: "currency", label: "currency", missing: !receipt.currency?.trim() },
      { key: "category", label: "category", missing: !receipt.category },
    ];

    const missingList = requiredFields.filter((f) => f.missing);
    if (missingList.length > 0) {
      flags.push({
        id: `${receipt.id}-missing`,
        code: "MISSING_FIELD",
        severity: missingList.some(
          (f) => f.key === "total" || f.key === "currency"
        )
          ? "error"
          : "warning",
        field: missingList[0].key,
        message: `Missing field${missingList.length > 1 ? "s" : ""}: ${missingList
          .map((f) => f.label)
          .join(", ")}.`,
      });
    }

    // 3. Low-confidence fields (skip fields the user already verified/edited)
    const lowConfFields = (
      ["merchant", "date", "total", "currency", "category"] as const
    ).filter((key) => {
      if (edited.has(key)) return false;
      const val = receipt[key];
      if (val === null || val === "") return false;
      return receipt.confidence[key] < 0.65;
    });

    if (lowConfFields.length > 0) {
      flags.push({
        id: `${receipt.id}-lowconf`,
        code: "LOW_CONFIDENCE",
        severity: "warning",
        field: lowConfFields[0],
        message: `Low extraction confidence on ${lowConfFields.join(", ")}. Please verify against the image.`,
      });
    }

    // 4. Line-item arithmetic check
    const mathFlag = checkLineItemMismatch(receipt);
    if (mathFlag) flags.push(mathFlag);

    // 5. Duplicate detection: check exact SHA-256 across all active earlier receipts FIRST, then fuzzy match
    const earlierActive = receipts
      .slice(0, idx)
      .filter((other) => !other.excluded);

    const exactDup = earlierActive.find(
      (other) =>
        Boolean(receipt.fileHash) &&
        Boolean(other.fileHash) &&
        receipt.fileHash === other.fileHash
    );

    if (exactDup) {
      flags.push({
        id: `${receipt.id}-dup-exact-${exactDup.id}`,
        code: "EXACT_DUPLICATE",
        severity: "error",
        relatedReceiptId: exactDup.id,
        message: `Exact duplicate file of ${exactDup.id} (${exactDup.merchant || exactDup.fileName}). Exclude one copy before exporting.`,
      });
    } else {
      const m1 = normalizeMerchant(receipt.merchant);
      const likelyDup = earlierActive.find((other) => {
        const m2 = normalizeMerchant(other.merchant);
        const sameMerchant =
          m1.length > 2 &&
          m2.length > 2 &&
          (m1 === m2 || m1.includes(m2) || m2.includes(m1));
        const sameCurrency =
          Boolean(receipt.currency) &&
          receipt.currency?.toUpperCase() === other.currency?.toUpperCase();
        const sameTotal =
          receipt.total !== null &&
          other.total !== null &&
          Math.abs(receipt.total - other.total) <= 0.01;
        // Require both dates to be present so undated receipts aren't falsely paired
        const dDiff = dateDiffDays(receipt.date, other.date);
        const closeDate = dDiff !== null && dDiff <= 1;
        return sameMerchant && sameCurrency && sameTotal && closeDate;
      });

      if (likelyDup) {
        flags.push({
          id: `${receipt.id}-dup-likely-${likelyDup.id}`,
          code: "LIKELY_DUPLICATE",
          severity: "warning",
          relatedReceiptId: likelyDup.id,
          message: `Likely duplicate of ${likelyDup.id} (same merchant, amount, and date).`,
        });
      }
    }

    // 6. FX error or latest-spot fallback notice
    if (receipt.fxError && receipt.total !== null && receipt.currency) {
      flags.push({
        id: `${receipt.id}-fx-error`,
        code: "FX_UNAVAILABLE",
        severity: "error",
        field: "currency",
        message: receipt.fxError,
      });
    } else if (receipt.fx?.isLatestFallback) {
      flags.push({
        id: `${receipt.id}-fx-latest`,
        code: "FX_UNAVAILABLE",
        severity: "warning",
        field: "date",
        message: `Historical rate for ${receipt.fx.requestedDate} was unavailable; converted using latest rate (${receipt.fx.rateDate}).`,
      });
    }

    // 7. Spending policy checks (Bonus #1)
    flags.push(...checkPolicyViolations(receipt, policy, targetCurrency));

    return {
      ...receipt,
      flags,
    };
  });
}
