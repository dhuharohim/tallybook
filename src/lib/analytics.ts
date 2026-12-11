import { roundCurrency } from "./fx";
import type {
  CategoryTotal,
  ReceiptRecord,
  ReportSummary,
  WeeklyTotal,
} from "./types";

function getWeekStart(dateStr: string): { key: string; label: string } {
  const date = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return { key: "unknown", label: "Undated" };
  }
  // Monday-based week start
  const day = date.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date.getTime() + diffToMonday * 86_400_000);
  const key = monday.toISOString().slice(0, 10);
  const label = monday.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return { key, label };
}

export function computeReportSummary(
  receipts: ReceiptRecord[],
  targetCurrency: string
): ReportSummary {
  let totalConverted = 0;
  let totalTaxConverted = 0;
  let includedCount = 0;
  let excludedCount = 0;
  let errorFlagCount = 0;
  let warningFlagCount = 0;
  let policyViolationCount = 0;
  let duplicateCount = 0;
  let unreadableCount = 0;

  const categoryMap = new Map<string, { amount: number; count: number }>();
  const weekMap = new Map<string, { label: string; amount: number; count: number }>();

  for (const r of receipts) {
    for (const f of r.flags) {
      if (f.severity === "error") errorFlagCount++;
      if (f.severity === "warning") warningFlagCount++;
      if (f.code === "POLICY_VIOLATION") policyViolationCount++;
      if (f.code === "EXACT_DUPLICATE" || f.code === "LIKELY_DUPLICATE")
        duplicateCount++;
      if (f.code === "UNREADABLE") unreadableCount++;
    }

    if (r.excluded) {
      excludedCount++;
      continue;
    }

    includedCount++;
    const amt = r.fx?.convertedTotal ?? 0;
    const tax = r.fx?.convertedTax ?? 0;
    totalConverted += amt;
    totalTaxConverted += tax;

    const cat = r.category || "Uncategorized";
    const prevCat = categoryMap.get(cat) ?? { amount: 0, count: 0 };
    categoryMap.set(cat, { amount: prevCat.amount + amt, count: prevCat.count + 1 });

    const week = r.date
      ? getWeekStart(r.date)
      : { key: "9999-99-99", label: "Undated" };
    const prevWeek = weekMap.get(week.key) ?? {
      label: week.label,
      amount: 0,
      count: 0,
    };
    weekMap.set(week.key, {
      label: week.label,
      amount: prevWeek.amount + amt,
      count: prevWeek.count + 1,
    });
  }

  const roundedTotal = roundCurrency(totalConverted, targetCurrency);
  const roundedTax = roundCurrency(totalTaxConverted, targetCurrency);

  const categories: CategoryTotal[] = Array.from(categoryMap.entries())
    .map(([category, info]) => {
      const amount = roundCurrency(info.amount, targetCurrency);
      const sharePct =
        roundedTotal > 0 ? Math.round((amount / roundedTotal) * 1000) / 10 : 0;
      return { category, amount, count: info.count, sharePct };
    })
    .sort((a, b) => b.amount - a.amount);

  const weekly: WeeklyTotal[] = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekKey, info]) => ({
      weekKey,
      weekLabel: info.label,
      amount: roundCurrency(info.amount, targetCurrency),
      count: info.count,
    }));

  return {
    targetCurrency,
    totalConverted: roundedTotal,
    totalTaxConverted: roundedTax,
    includedCount,
    excludedCount,
    totalCount: receipts.length,
    errorFlagCount,
    warningFlagCount,
    policyViolationCount,
    duplicateCount,
    unreadableCount,
    categories,
    weekly,
  };
}

export interface ReceiptFilter {
  category?: string;
  month?: string; // YYYY-MM or month name e.g. "march"
  currency?: string;
  merchantContains?: string;
  flagCode?: string;
  paidBy?: string;
  includeExcluded?: boolean;
}

const MONTH_NAMES: Record<string, string> = {
  january: "01",
  jan: "01",
  february: "02",
  feb: "02",
  march: "03",
  mar: "03",
  april: "04",
  apr: "04",
  may: "05",
  june: "06",
  jun: "06",
  july: "07",
  jul: "07",
  august: "08",
  aug: "08",
  september: "09",
  sep: "09",
  sept: "09",
  october: "10",
  oct: "10",
  november: "11",
  nov: "11",
  december: "12",
  dec: "12",
};

export function filterReceipts(
  receipts: ReceiptRecord[],
  filter: ReceiptFilter
): ReceiptRecord[] {
  return receipts.filter((r) => {
    if (!filter.includeExcluded && r.excluded) return false;
    if (
      filter.category &&
      (r.category || "").toLowerCase() !== filter.category.toLowerCase()
    ) {
      return false;
    }
    if (filter.month) {
      const m = filter.month.trim().toLowerCase();
      if (!r.date) return false;
      if (/^\d{4}-\d{2}$/.test(m)) {
        if (!r.date.startsWith(m)) return false;
      } else if (MONTH_NAMES[m]) {
        if (r.date.slice(5, 7) !== MONTH_NAMES[m]) return false;
      }
    }
    if (
      filter.currency &&
      (r.currency || "").toUpperCase() !== filter.currency.toUpperCase()
    ) {
      return false;
    }
    if (
      filter.merchantContains &&
      !(r.merchant || "")
        .toLowerCase()
        .includes(filter.merchantContains.toLowerCase())
    ) {
      return false;
    }
    if (
      filter.flagCode &&
      !r.flags.some(
        (f) => f.code.toLowerCase() === filter.flagCode!.toLowerCase()
      )
    ) {
      return false;
    }
    if (
      filter.paidBy &&
      r.paidBy.toLowerCase() !== filter.paidBy.toLowerCase()
    ) {
      return false;
    }
    return true;
  });
}
