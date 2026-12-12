import { roundCurrency } from "./fx";
import type {
  CategoryTotal,
  ReceiptRecord,
  ReportSummary,
  WeeklyTotal,
} from "./types";

const UNDATED_KEY = "9999-99-99";

function getWeekStart(dateStr: string): { key: string; label: string } {
  const date = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return { key: UNDATED_KEY, label: "Undated" };
  }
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
  const target = targetCurrency.toUpperCase();
  let totalConverted = 0;
  let totalTaxConverted = 0;
  let includedCount = 0;
  let excludedCount = 0;
  let unconvertedIncludedCount = 0;
  let errorFlagCount = 0;
  let warningFlagCount = 0;
  let policyViolationCount = 0;

  const categoryMap = new Map<string, { amount: number; count: number }>();
  const weekMap = new Map<
    string,
    { label: string; amount: number; count: number }
  >();

  for (const r of receipts) {
    if (r.excluded) {
      excludedCount++;
      continue;
    }

    includedCount++;

    for (const f of r.flags) {
      if (f.severity === "error") errorFlagCount++;
      if (f.severity === "warning") warningFlagCount++;
      if (f.code === "POLICY_VIOLATION") policyViolationCount++;
    }

    const matchingFx =
      r.fx && r.fx.to.toUpperCase() === target ? r.fx : null;

    if (!matchingFx) {
      unconvertedIncludedCount++;
    }

    const amt = matchingFx?.convertedTotal ?? 0;
    const tax = matchingFx?.convertedTax ?? 0;
    totalConverted += amt;
    totalTaxConverted += tax;

    const cat = r.category || "Uncategorized";
    const prevCat = categoryMap.get(cat) ?? { amount: 0, count: 0 };
    categoryMap.set(cat, {
      amount: prevCat.amount + amt,
      count: prevCat.count + 1,
    });

    const week = r.date
      ? getWeekStart(r.date)
      : { key: UNDATED_KEY, label: "Undated" };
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

  const roundedTotal = roundCurrency(totalConverted, target);
  const roundedTax = roundCurrency(totalTaxConverted, target);

  const categories: CategoryTotal[] = Array.from(categoryMap.entries())
    .map(([category, info]) => {
      const amount = roundCurrency(info.amount, target);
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
      amount: roundCurrency(info.amount, target),
      count: info.count,
    }));

  return {
    targetCurrency: target,
    totalConverted: roundedTotal,
    totalTaxConverted: roundedTax,
    includedCount,
    excludedCount,
    totalCount: receipts.length,
    unconvertedIncludedCount,
    errorFlagCount,
    warningFlagCount,
    policyViolationCount,
    categories,
    weekly,
  };
}

export interface ReceiptFilter {
  category?: string;
  month?: string; // Supports YYYY-MM, YYYY-M, "March", "Mar 2025", "March 2025", "03"
  currency?: string;
  merchantContains?: string;
  flagCode?: string;
  paidBy?: string;
  includeExcluded?: boolean;
}

export const MONTH_NAMES: Record<string, string> = {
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

function parseMonthFilter(raw: string): { year?: string; month: string } | null {
  const m = raw.trim().toLowerCase();
  if (!m) return null;

  // YYYY-MM or YYYY-M
  const ym = m.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const mm = ym[2].padStart(2, "0");
    if (Number(mm) >= 1 && Number(mm) <= 12) {
      return { year: ym[1], month: mm };
    }
    return null;
  }

  // Bare 1-2 digit month "03" or "3"
  if (/^\d{1,2}$/.test(m)) {
    const n = Number(m);
    if (n >= 1 && n <= 12) return { month: String(n).padStart(2, "0") };
    return null;
  }

  // Bare month name ("march") or "march 2025" / "2025 march"
  const yearMatch = m.match(/\b(19\d{2}|20\d{2})\b/);
  const tokens = m.replace(/[^a-z]+/g, " ").trim().split(/\s+/);
  for (const tok of tokens) {
    if (MONTH_NAMES[tok]) {
      return { year: yearMatch?.[1], month: MONTH_NAMES[tok] };
    }
  }

  return null;
}

export function filterReceipts(
  receipts: ReceiptRecord[],
  filter: ReceiptFilter
): ReceiptRecord[] {
  const parsedMonth = filter.month ? parseMonthFilter(filter.month) : null;
  if (filter.month && !parsedMonth) {
    // Unparseable month filter should not silently match everything
    return [];
  }

  return receipts.filter((r) => {
    if (!filter.includeExcluded && r.excluded) return false;
    if (
      filter.category &&
      (r.category || "Uncategorized").toLowerCase() !==
        filter.category.toLowerCase()
    ) {
      return false;
    }
    if (parsedMonth) {
      if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return false;
      if (parsedMonth.year && r.date.slice(0, 4) !== parsedMonth.year) {
        return false;
      }
      if (r.date.slice(5, 7) !== parsedMonth.month) return false;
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
      !Array.isArray(r.flags)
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
      (r.paidBy || "").toLowerCase() !== filter.paidBy.toLowerCase()
    ) {
      return false;
    }
    return true;
  });
}
