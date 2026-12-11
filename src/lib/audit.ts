import { formatMoney, isZeroDecimalCurrency } from "./fx";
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
  "酒",
  "ワイン",
  "ハイボール",
];

const ALCOHOL_REGEX = new RegExp(
  `(^|[^a-zA-Z])(${ALCOHOL_KEYWORDS.map((k) =>
    k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  ).join("|")})([^a-zA-Z]|$)`,
  "i"
);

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

export function checkLineItemMismatch(receipt: ReceiptRecord): AuditFlag | null {
  if (receipt.total === null) return null;
  const validAmounts = receipt.lineItems
    .map((item) => item.amount)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

  if (validAmounts.length === 0) return null;

  const lineSum = validAmounts.reduce((acc, n) => acc + n, 0);
  const currency = receipt.currency || "USD";
  const tolerance = isZeroDecimalCurrency(currency)
    ? Math.max(2, Math.abs(receipt.total) * 0.005)
    : Math.max(0.03, Math.abs(receipt.total) * 0.005);

  // Check both tax-inclusive (lineSum == total) and tax-exclusive (lineSum + tax == total)
  const diffDirect = Math.abs(lineSum - receipt.total);
  const diffWithTax =
    receipt.tax !== null
      ? Math.abs(lineSum + receipt.tax - receipt.total)
      : Number.POSITIVE_INFINITY;

  // Also check if subtotal matches lineSum and subtotal + tax matches total
  const diffViaSubtotal =
    receipt.subtotal !== null && receipt.tax !== null
      ? Math.abs(receipt.subtotal + receipt.tax - receipt.total) +
        Math.abs(lineSum - receipt.subtotal)
      : Number.POSITIVE_INFINITY;

  const bestDiff = Math.min(diffDirect, diffWithTax, diffViaSubtotal);
  if (bestDiff <= tolerance) return null;

  const expected =
    receipt.tax !== null && diffWithTax < diffDirect
      ? lineSum + receipt.tax
      : lineSum;
  const delta = receipt.total - expected;
  const sign = delta > 0 ? "+" : "";

  return {
    id: `${receipt.id}-math`,
    code: "TOTAL_MISMATCH",
    severity: "error",
    field: "total",
    message: `Printed total (${formatMoney(receipt.total, currency)}) does not match line items${
      receipt.tax !== null && diffWithTax < diffDirect ? " + tax" : ""
    } (${formatMoney(expected, currency)}, diff ${sign}${formatMoney(delta, currency)}).`,
  };
}

export function checkPolicyViolations(
  receipt: ReceiptRecord,
  policy: SpendingPolicy,
  targetCurrency: string
): AuditFlag[] {
  if (!policy.enabled || !receipt.isReadable) return [];
  const flags: AuditFlag[] = [];
  const converted = receipt.fx?.convertedTotal ?? null;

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
      ALCOHOL_REGEX.test(item.description)
    );
    const matchedMerchant =
      !matchedItem && receipt.merchant && ALCOHOL_REGEX.test(receipt.merchant);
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

    // 1. Unreadable receipt check
    const allCoreEmpty =
      !receipt.merchant && receipt.total === null && !receipt.date;
    if (!receipt.isReadable || receipt.readabilityScore < 0.45 || allCoreEmpty) {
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
        severity: missingList.some((f) => f.key === "total" || f.key === "currency")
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

    // 5. Exact & likely duplicate check against earlier receipts
    for (let prevIdx = 0; prevIdx < idx; prevIdx++) {
      const other = receipts[prevIdx];
      if (receipt.fileHash && other.fileHash && receipt.fileHash === other.fileHash) {
        flags.push({
          id: `${receipt.id}-dup-exact-${other.id}`,
          code: "EXACT_DUPLICATE",
          severity: "error",
          relatedReceiptId: other.id,
          message: `Exact duplicate file of ${other.id} (${other.merchant || other.fileName}). Exclude one copy before exporting.`,
        });
        break;
      }

      const m1 = normalizeMerchant(receipt.merchant);
      const m2 = normalizeMerchant(other.merchant);
      const sameMerchant =
        m1.length > 2 && m2.length > 2 && (m1 === m2 || m1.includes(m2) || m2.includes(m1));
      const sameCurrency =
        Boolean(receipt.currency) &&
        receipt.currency?.toUpperCase() === other.currency?.toUpperCase();
      const sameTotal =
        receipt.total !== null &&
        other.total !== null &&
        Math.abs(receipt.total - other.total) <= 0.01;
      const dDiff = dateDiffDays(receipt.date, other.date);
      const closeDate = dDiff !== null ? dDiff <= 1 : receipt.date === other.date;

      if (sameMerchant && sameCurrency && sameTotal && closeDate) {
        flags.push({
          id: `${receipt.id}-dup-likely-${other.id}`,
          code: "LIKELY_DUPLICATE",
          severity: "warning",
          relatedReceiptId: other.id,
          message: `Likely duplicate of ${other.id} (same merchant, amount, and date).`,
        });
        break;
      }
    }

    // 6. FX error
    if (receipt.fxError && receipt.total !== null && receipt.currency) {
      flags.push({
        id: `${receipt.id}-fx-error`,
        code: "FX_UNAVAILABLE",
        severity: "error",
        field: "currency",
        message: receipt.fxError,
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
