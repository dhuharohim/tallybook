"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  BarChart3,
  Globe2,
  Percent,
  Receipt,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { Badge, TallyCard } from "@/components/ui/primitives";
import { formatMoney, getMatchingFx, isValidIsoDate, roundCurrency } from "@/lib/fx";
import type { ReceiptRecord, ReportSummary } from "@/lib/types";

interface SpendingChartsProps {
  summary: ReportSummary;
  receipts: ReceiptRecord[];
  onSelectReceipt?: (id: string) => void;
}

const CATEGORY_SWATCHES = [
  "#0D5C46",
  "#B67B2A",
  "#2F5D8C",
  "#A84A32",
  "#6B655D",
  "#4B6B5C",
  "#7C5C8C",
  "#3B7A75",
];

const CURRENCY_SWATCHES = [
  "#0D5C46",
  "#2F5D8C",
  "#B67B2A",
  "#5B6B5E",
  "#A84A32",
  "#7C6F64",
];

function formatCompactTick(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(0)}k`;
  return String(Math.round(val));
}

function getMondayKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return dt.toISOString().slice(0, 10);
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatShortDate(iso: string, includeYear = false): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const y = parts[0].slice(2);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!m || !d || m < 1 || m > 12) return iso;
  return includeYear ? `${SHORT_MONTHS[m - 1]} ${d} '${y}` : `${SHORT_MONTHS[m - 1]} ${d}`;
}

export function SpendingCharts({
  summary,
  receipts,
  onSelectReceipt,
}: SpendingChartsProps) {
  const [granularity, setGranularity] = useState<"weekly" | "daily">("weekly");
  const currency = summary.targetCurrency;

  const analytics = useMemo(() => {
    const targetUpper = currency.toUpperCase();
    const included = receipts.filter((r) => !r.excluded);
    const converted = included.filter((r) => Boolean(getMatchingFx(r, currency)));

    // 1. Derived Financial KPIs
    const amounts = converted
      .map((r) => r.fx!.convertedTotal)
      .sort((a, b) => a - b);
    const avgReceipt =
      converted.length > 0
        ? roundCurrency(summary.totalConverted / converted.length, currency)
        : 0;
    const medianReceipt =
      amounts.length === 0
        ? 0
        : amounts.length % 2 === 1
          ? amounts[Math.floor(amounts.length / 2)]
          : roundCurrency(
              (amounts[amounts.length / 2 - 1] + amounts[amounts.length / 2]) / 2,
              currency
            );

    const taxReceiptCount = converted.filter(
      (r) => r.fx?.convertedTax !== null && (r.fx?.convertedTax ?? 0) > 0
    ).length;
    const effectiveTaxPct =
      summary.totalConverted > 0
        ? Math.round((summary.totalTaxConverted / summary.totalConverted) * 1000) /
          10
        : 0;

    let highestReceipt: ReceiptRecord | null = null;
    for (const r of converted) {
      if (
        !highestReceipt ||
        r.fx!.convertedTotal > highestReceipt.fx!.convertedTotal
      ) {
        highestReceipt = r;
      }
    }

    let foreignTotal = 0;
    const foreignCodes = new Set<string>();
    let agreedCount = 0;
    for (const r of converted) {
      const origCur = (r.currency || targetUpper).toUpperCase();
      if (origCur !== targetUpper) {
        foreignTotal += r.fx!.convertedTotal;
        foreignCodes.add(origCur);
      }
      if (r.fx?.rateMode === "agreed") agreedCount += 1;
    }
    const foreignExposurePct =
      summary.totalConverted > 0
        ? Math.round((foreignTotal / summary.totalConverted) * 1000) / 10
        : 0;

    // 2. Time-series (Weekly & Daily) with Net / Tax stacked + Cumulative curve
    const validDated = converted.filter((r) => r.date && isValidIsoDate(r.date));
    const undatedCount = converted.length - validDated.length;
    const distinctYears = new Set(validDated.map((r) => r.date!.slice(0, 4)));
    const spansMultiYear = distinctYears.size > 1;

    const buildSeries = (mode: "weekly" | "daily") => {
      const buckets = new Map<
        string,
        {
          key: string;
          label: string;
          net: number;
          tax: number;
          total: number;
          count: number;
        }
      >();

      for (const r of validDated) {
        const key = mode === "weekly" ? getMondayKey(r.date!) : r.date!;
        const label =
          mode === "weekly"
            ? `Wk ${formatShortDate(key, spansMultiYear)}`
            : formatShortDate(key, spansMultiYear);
        const totalAmt = r.fx!.convertedTotal;
        const rawTax = r.fx!.convertedTax ?? 0;
        let taxAmt = 0;
        let netAmt = totalAmt;
        if (totalAmt >= 0) {
          taxAmt = Math.min(totalAmt, Math.max(0, rawTax));
          netAmt = Math.max(0, totalAmt - taxAmt);
        } else {
          // Negative refund: clamp tax toward 0 matching refund sign
          taxAmt = rawTax < 0 ? Math.max(totalAmt, rawTax) : 0;
          netAmt = totalAmt - taxAmt;
        }

        const existing = buckets.get(key) ?? {
          key,
          label,
          net: 0,
          tax: 0,
          total: 0,
          count: 0,
        };
        existing.net = roundCurrency(existing.net + netAmt, currency);
        existing.tax = roundCurrency(existing.tax + taxAmt, currency);
        existing.total = roundCurrency(existing.total + totalAmt, currency);
        existing.count += 1;
        buckets.set(key, existing);
      }

      const sorted = Array.from(buckets.values()).sort((a, b) =>
        a.key.localeCompare(b.key)
      );
      let running = 0;
      return sorted.map((b) => {
        running = roundCurrency(running + b.total, currency);
        return { ...b, cumulative: running };
      });
    };

    const weeklySeries = buildSeries("weekly");
    const dailySeries = buildSeries("daily");

    // 3. Original Currency FX Exposure Breakdown
    const curMap = new Map<
      string,
      {
        currency: string;
        convertedTotal: number;
        originalTotal: number;
        count: number;
        agreedCount: number;
        isNative: boolean;
      }
    >();
    for (const r of converted) {
      const code = (r.currency || targetUpper).toUpperCase();
      const entry = curMap.get(code) ?? {
        currency: code,
        convertedTotal: 0,
        originalTotal: 0,
        count: 0,
        agreedCount: 0,
        isNative: code === targetUpper,
      };
      entry.convertedTotal = roundCurrency(
        entry.convertedTotal + r.fx!.convertedTotal,
        currency
      );
      if (r.total !== null) {
        entry.originalTotal = roundCurrency(entry.originalTotal + r.total, code);
      }
      entry.count += 1;
      if (r.fx?.rateMode === "agreed") entry.agreedCount += 1;
      curMap.set(code, entry);
    }

    const currencyExposure = Array.from(curMap.values())
      .map((c) => ({
        ...c,
        sharePct:
          summary.totalConverted > 0
            ? Math.round((c.convertedTotal / summary.totalConverted) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.convertedTotal - a.convertedTotal);

    // 4. Payer Clean vs Flagged Spend Matrix
    const payerMap = new Map<
      string,
      {
        payer: string;
        verified: number;
        flagged: number;
        total: number;
        receiptCount: number;
        flaggedCount: number;
      }
    >();
    for (const r of converted) {
      const payer = r.paidBy || "Unassigned";
      const entry = payerMap.get(payer) ?? {
        payer,
        verified: 0,
        flagged: 0,
        total: 0,
        receiptCount: 0,
        flaggedCount: 0,
      };
      const amt = r.fx!.convertedTotal;
      if (r.flags.length > 0) {
        entry.flagged = roundCurrency(entry.flagged + amt, currency);
        entry.flaggedCount += 1;
      } else {
        entry.verified = roundCurrency(entry.verified + amt, currency);
      }
      entry.total = roundCurrency(entry.total + amt, currency);
      entry.receiptCount += 1;
      payerMap.set(payer, entry);
    }
    const payerBreakdown = Array.from(payerMap.values()).sort(
      (a, b) => b.total - a.total
    );

    // 5. Audit Health Counters across all receipts
    const auditHealth = {
      verified: included.filter((r) => r.flags.length === 0).length,
      policy: included.filter((r) =>
        r.flags.some((f) => f.code === "POLICY_VIOLATION")
      ).length,
      mathMismatch: included.filter((r) =>
        r.flags.some((f) => f.code === "TOTAL_MISMATCH")
      ).length,
      duplicates: included.filter((r) =>
        r.flags.some(
          (f) => f.code === "EXACT_DUPLICATE" || f.code === "LIKELY_DUPLICATE"
        )
      ).length,
      unreadable: included.filter((r) =>
        r.flags.some((f) => f.code === "UNREADABLE")
      ).length,
      excluded: receipts.filter((r) => r.excluded).length,
    };

    return {
      convertedCount: converted.length,
      avgReceipt,
      medianReceipt,
      taxReceiptCount,
      effectiveTaxPct,
      highestReceipt,
      foreignTotal: roundCurrency(foreignTotal, currency),
      foreignExposurePct,
      foreignCurrencyCount: foreignCodes.size,
      agreedCount,
      weeklySeries,
      dailySeries,
      undatedCount,
      currencyExposure,
      payerBreakdown,
      auditHealth,
    };
  }, [receipts, summary, currency]);

  if (summary.includedCount === 0) {
    return (
      <TallyCard className="px-6 py-14 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] text-[#7C766E]">
          <BarChart3 className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <p className="text-[14px] font-semibold text-[#141311]">
          No analytics data yet
        </p>
        <p className="mt-1 text-[13px] text-[#524E48]">
          Upload receipts or load the 25 samples to unlock cashflow, tax, FX exposure, and payer risk analytics.
        </p>
      </TallyCard>
    );
  }

  const activeSeries =
    granularity === "weekly" ? analytics.weeklySeries : analytics.dailySeries;
  const peakPeriod = activeSeries.reduce<(typeof activeSeries)[number] | null>(
    (best, cur) => (!best || cur.total > best.total ? cur : best),
    null
  );

  return (
    <div className="space-y-4">
      {/* Row 1: 4 Derived Financial KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <TallyCard variant="default" pattern="ledger-grid" spotlight className="p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11.5px] font-medium text-[#524E48]">
              Average receipt
            </span>
            <Receipt className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.7} />
          </div>
          <div className="mt-2 font-mono text-[18px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141311] sm:text-[20px]">
            {formatMoney(analytics.avgReceipt, currency)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#7C766E]">
            Median {formatMoney(analytics.medianReceipt, currency)}
          </div>
        </TallyCard>

        <TallyCard variant="default" pattern="concentric" spotlight className="p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11.5px] font-medium text-[#524E48]">
              Effective tax rate
            </span>
            <Percent className="h-3.5 w-3.5 text-[#B67B2A]" strokeWidth={1.7} />
          </div>
          <div className="mt-2 font-mono text-[18px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141311] sm:text-[20px]">
            {analytics.effectiveTaxPct}%
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#7C766E]">
            {formatMoney(summary.totalTaxConverted, currency)} ·{" "}
            {analytics.taxReceiptCount} rec
          </div>
        </TallyCard>

        <TallyCard
          variant="default"
          pattern="diagonal-weave"
          spotlight
          role={analytics.highestReceipt && onSelectReceipt ? "button" : undefined}
          tabIndex={analytics.highestReceipt && onSelectReceipt ? 0 : undefined}
          onClick={() => {
            if (analytics.highestReceipt && onSelectReceipt) {
              onSelectReceipt(analytics.highestReceipt.id);
            }
          }}
          onKeyDown={(e) => {
            if (
              analytics.highestReceipt &&
              onSelectReceipt &&
              (e.key === "Enter" || e.key === " ")
            ) {
              e.preventDefault();
              onSelectReceipt(analytics.highestReceipt.id);
            }
          }}
          className={`p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35 ${analytics.highestReceipt && onSelectReceipt ? "cursor-pointer" : ""}`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11.5px] font-medium text-[#524E48]">
              Largest expense
            </span>
            <TrendingUp className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.7} />
          </div>
          <div className="mt-2 font-mono text-[18px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141311] sm:text-[20px]">
            {analytics.highestReceipt?.fx
              ? formatMoney(analytics.highestReceipt.fx.convertedTotal, currency)
              : "—"}
          </div>
          <div className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-[#7C766E]">
            {analytics.highestReceipt ? (
              <>
                <span className="shrink-0 font-mono font-semibold text-[#0D5C46]">
                  {analytics.highestReceipt.id}
                </span>
                <span className="truncate">
                  {analytics.highestReceipt.merchant || analytics.highestReceipt.fileName}
                </span>
                {onSelectReceipt && (
                  <ArrowUpRight className="h-3 w-3 shrink-0 text-[#0D5C46]" strokeWidth={1.75} />
                )}
              </>
            ) : (
              "No converted receipts"
            )}
          </div>
        </TallyCard>

        <TallyCard variant="default" pattern="ledger-grid" spotlight className="p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11.5px] font-medium text-[#524E48]">
              Foreign FX share
            </span>
            <Globe2 className="h-3.5 w-3.5 text-[#2F5D8C]" strokeWidth={1.7} />
          </div>
          <div className="mt-2 font-mono text-[18px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141311] sm:text-[20px]">
            {analytics.foreignExposurePct}%
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#7C766E]">
            {analytics.foreignCurrencyCount} foreign cur
            {analytics.agreedCount > 0 ? ` · ${analytics.agreedCount} agreed` : ""}
          </div>
        </TallyCard>
      </div>

      {/* Row 2: Cashflow Net+Tax & Cumulative Curve (7 cols) + Category Donut (5 cols) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <TallyCard
          variant="default"
          pattern="ledger-grid"
          spotlight
          className="p-5 lg:col-span-7"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  Cashflow &amp; cumulative spend
                </h3>
                {peakPeriod && (
                  <Badge variant="brand">Peak: {peakPeriod.label}</Badge>
                )}
                {analytics.undatedCount > 0 && (
                  <Badge variant="warning">
                    {analytics.undatedCount} undated omitted
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Net spend vs recoverable tax with running cumulative curve ({currency})
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#F4F2EC] p-0.5">
              {(["weekly", "daily"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setGranularity(mode)}
                  className={`h-7 cursor-pointer rounded-md px-2.5 text-[11.5px] font-medium capitalize transition-colors ${
                    granularity === mode
                      ? "bg-white text-[#141311] shadow-[0_1px_2px_rgba(20,19,17,0.08)]"
                      : "text-[#524E48] hover:text-[#141311]"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] text-[#524E48]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#0D5C46]" />
              Net spend
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#C9933B]" />
              Tax / VAT
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 rounded-full bg-[#141311]" />
              Cumulative total
            </span>
          </div>

          {activeSeries.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-[13px] text-[#7C766E]">
              Receipts need valid dates to plot time-series cashflow.
            </div>
          ) : (
            <div className="h-[268px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={activeSeries}
                  margin={{ top: 10, right: 6, left: 2, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(20,19,17,0.08)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{
                      fontSize: 11,
                      fill: "#7C766E",
                      fontFamily: "var(--font-mono)",
                    }}
                    axisLine={{ stroke: "rgba(20,19,17,0.12)" }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    width={52}
                    tickFormatter={formatCompactTick}
                    tick={{
                      fontSize: 11,
                      fill: "#7C766E",
                      fontFamily: "var(--font-mono)",
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    width={52}
                    tickFormatter={formatCompactTick}
                    tick={{
                      fontSize: 10.5,
                      fill: "#524E48",
                      fontFamily: "var(--font-mono)",
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(13,92,70,0.05)" }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as {
                        net: number;
                        tax: number;
                        total: number;
                        cumulative: number;
                        count: number;
                      };
                      return (
                        <div className="min-w-[190px] rounded-xl border border-[rgba(255,255,255,0.12)] bg-[#141311] px-3.5 py-2.5 text-white shadow-[0_12px_28px_rgba(20,19,17,0.28)]">
                          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1.5 font-mono text-[10.5px] uppercase tracking-[0.04em] text-white/70">
                            <span>{String(label)}</span>
                            <span>
                              {row.count} rec
                            </span>
                          </div>
                          <div className="mt-2 space-y-1 font-mono text-[12px] tabular-nums">
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-white/80">
                                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                                Net
                              </span>
                              <span>{formatMoney(row.net, currency)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-white/80">
                                <span className="h-2 w-2 rounded-full bg-[#F4D799]" />
                                Tax
                              </span>
                              <span>{formatMoney(row.tax, currency)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-1 font-semibold text-white">
                              <span>Period total</span>
                              <span>{formatMoney(row.total, currency)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4 text-[11px] text-[#A7F3D0]">
                              <span>Cumulative</span>
                              <span>{formatMoney(row.cumulative, currency)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="net"
                    stackId="spend"
                    fill="#0D5C46"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={38}
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="tax"
                    stackId="spend"
                    fill="#C9933B"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={38}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulative"
                    stroke="#141311"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#FFFFFF", stroke: "#141311", strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: "#0D5C46", stroke: "#FFFFFF", strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </TallyCard>

        {/* Category Allocation Donut + Ranked List */}
        <TallyCard
          variant="default"
          pattern="concentric"
          spotlight
          className="flex flex-col justify-between p-5 lg:col-span-5"
        >
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  Category allocation
                </h3>
                <p className="mt-0.5 text-[12px] text-[#524E48]">
                  Proportional spend across {summary.categories.length} categories
                </p>
              </div>
              <Badge variant="mono">{currency}</Badge>
            </div>

            {/* Interactive Donut Chart */}
            <div className="relative mx-auto h-[178px] w-full max-w-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.categories}
                    dataKey="amount"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={78}
                    paddingAngle={2}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  >
                    {summary.categories.map((entry, idx) => (
                      <Cell
                        key={entry.category}
                        fill={CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const c = payload[0].payload as {
                        category: string;
                        amount: number;
                        count: number;
                        sharePct: number;
                      };
                      return (
                        <div className="rounded-lg border border-white/10 bg-[#141311] px-3 py-2 text-white shadow-[0_8px_20px_rgba(20,19,17,0.24)]">
                          <div className="text-[12px] font-semibold">
                            {c.category}
                          </div>
                          <div className="mt-0.5 font-mono text-[12px] tabular-nums text-[#F4D799]">
                            {formatMoney(c.amount, currency)} ({c.sharePct}%)
                          </div>
                          <div className="text-[10.5px] text-white/70">
                            {c.count} receipt{c.count === 1 ? "" : "s"}
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#7C766E]">
                  Total
                </span>
                <span className="max-w-[96px] truncate font-mono text-[12.5px] font-semibold tabular-nums text-[#141311]">
                  {formatMoney(summary.totalConverted, currency)}
                </span>
              </div>
            </div>

            {/* Compact Ranked Breakdown (all categories) */}
            <div className="mt-2 space-y-2.5">
              {summary.categories.map((c, idx) => {
                const color = CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length];
                return (
                  <div key={c.category}>
                    <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                      <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[#141311]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="truncate">{c.category}</span>
                        <span className="font-mono text-[10.5px] font-normal text-[#7C766E]">
                          ({c.count})
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11.5px] font-semibold tabular-nums text-[#141311]">
                        {formatMoney(c.amount, currency)}
                        <span className="w-10 text-right text-[10.5px] font-normal text-[#7C766E]">
                          {c.sharePct}%
                        </span>
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(3, c.sharePct))}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </TallyCard>
      </div>

      {/* Row 3: Multi-Currency FX Exposure (6 cols) + Payer Spend vs Flagged Risk & Audit Health (6 cols) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Original Currency FX Exposure */}
        <TallyCard
          variant="default"
          pattern="diagonal-weave"
          spotlight
          className="p-5 lg:col-span-6"
        >
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Currency exposure (FX origin)
              </h3>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Converted {currency} spend grouped by receipt billing currency
              </p>
            </div>
            <Badge variant="mono">
              {analytics.currencyExposure.length} cur
            </Badge>
          </div>

          <div className="h-[224px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.currencyExposure}
                layout="vertical"
                margin={{ top: 2, right: 16, left: 4, bottom: 2 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(20,19,17,0.08)"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  tickFormatter={formatCompactTick}
                  tick={{
                    fontSize: 11,
                    fill: "#7C766E",
                    fontFamily: "var(--font-mono)",
                  }}
                  axisLine={{ stroke: "rgba(20,19,17,0.12)" }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="currency"
                  width={44}
                  tick={{
                    fontSize: 11.5,
                    fill: "#141311",
                    fontWeight: 600,
                    fontFamily: "var(--font-mono)",
                  }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(13,92,70,0.05)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as {
                      currency: string;
                      convertedTotal: number;
                      originalTotal: number;
                      count: number;
                      sharePct: number;
                      agreedCount: number;
                      isNative: boolean;
                    };
                    return (
                      <div className="rounded-xl border border-white/10 bg-[#141311] px-3.5 py-2.5 text-white shadow-[0_10px_24px_rgba(20,19,17,0.24)]">
                        <div className="flex items-center justify-between gap-4 font-mono text-[11px] font-semibold">
                          <span>{row.currency}</span>
                          <span className="text-[#F4D799]">{row.sharePct}%</span>
                        </div>
                        <div className="mt-1.5 space-y-0.5 font-mono text-[12px] tabular-nums">
                          <div>
                            Converted: {formatMoney(row.convertedTotal, currency)}
                          </div>
                          {!row.isNative && (
                            <div className="text-[11px] text-white/75">
                              Original sum:{" "}
                              {formatMoney(row.originalTotal, row.currency)}
                            </div>
                          )}
                          <div className="text-[10.5px] text-white/65">
                            {row.count} receipt{row.count === 1 ? "" : "s"}
                            {row.agreedCount > 0
                              ? ` · ${row.agreedCount} agreed rate`
                              : ""}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="convertedTotal"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={24}
                >
                  {analytics.currencyExposure.map((entry, idx) => (
                    <Cell
                      key={entry.currency}
                      fill={
                        entry.isNative
                          ? "#141311"
                          : CURRENCY_SWATCHES[idx % CURRENCY_SWATCHES.length]
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(20,19,17,0.08)] pt-3 text-[11.5px] text-[#524E48]">
            <span>Foreign currency total</span>
            <span className="font-mono font-semibold tabular-nums text-[#141311]">
              {formatMoney(analytics.foreignTotal, currency)} ({analytics.foreignExposurePct}%)
            </span>
          </div>
        </TallyCard>

        {/* Payer Clean vs Flagged Spend + Audit Health Matrix */}
        <TallyCard
          variant="default"
          pattern="ledger-grid"
          spotlight
          className="flex flex-col justify-between p-5 lg:col-span-6"
        >
          <div>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  Payer spend &amp; audit risk
                </h3>
                <p className="mt-0.5 text-[12px] text-[#524E48]">
                  Verified vs flagged expenditure by team member
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#524E48]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#0D5C46]" />
                  Verified
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#C82829]" />
                  Flagged
                </span>
              </div>
            </div>

            <div className="h-[192px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.payerBreakdown}
                  margin={{ top: 8, right: 8, left: 2, bottom: 2 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(20,19,17,0.08)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="payer"
                    tick={{ fontSize: 11.5, fill: "#141311", fontWeight: 500 }}
                    axisLine={{ stroke: "rgba(20,19,17,0.12)" }}
                    tickLine={false}
                  />
                  <YAxis
                    width={52}
                    tickFormatter={formatCompactTick}
                    tick={{
                      fontSize: 11,
                      fill: "#7C766E",
                      fontFamily: "var(--font-mono)",
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(13,92,70,0.05)" }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as {
                        verified: number;
                        flagged: number;
                        total: number;
                        receiptCount: number;
                        flaggedCount: number;
                      };
                      return (
                        <div className="rounded-xl border border-white/10 bg-[#141311] px-3.5 py-2.5 text-white shadow-[0_10px_24px_rgba(20,19,17,0.24)]">
                          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-1 text-[12px] font-semibold">
                            <span>{String(label)}</span>
                            <span className="font-mono text-[10.5px] font-normal text-white/70">
                              {row.receiptCount} rec
                            </span>
                          </div>
                          <div className="mt-1.5 space-y-1 font-mono text-[11.5px] tabular-nums">
                            <div className="flex items-center justify-between gap-4 text-[#A7F3D0]">
                              <span>Verified</span>
                              <span>{formatMoney(row.verified, currency)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4 text-[#FCA5A5]">
                              <span>Flagged ({row.flaggedCount})</span>
                              <span>{formatMoney(row.flagged, currency)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-1 font-semibold text-white">
                              <span>Total paid</span>
                              <span>{formatMoney(row.total, currency)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="verified"
                    stackId="payer"
                    fill="#0D5C46"
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="flagged"
                    stackId="payer"
                    fill="#C82829"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Audit Health Breakdown Strip */}
          <div className="mt-3 border-t border-[rgba(20,19,17,0.08)] pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#524E48]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.7} />
              Audit health distribution
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="success" dot>
                Verified {analytics.auditHealth.verified}
              </Badge>
              <Badge variant={analytics.auditHealth.policy > 0 ? "warning" : "neutral"}>
                Policy {analytics.auditHealth.policy}
              </Badge>
              <Badge variant={analytics.auditHealth.mathMismatch > 0 ? "danger" : "neutral"}>
                Math {analytics.auditHealth.mathMismatch}
              </Badge>
              <Badge variant={analytics.auditHealth.duplicates > 0 ? "danger" : "neutral"}>
                Duplicates {analytics.auditHealth.duplicates}
              </Badge>
              <Badge variant={analytics.auditHealth.unreadable > 0 ? "danger" : "neutral"}>
                Unreadable {analytics.auditHealth.unreadable}
              </Badge>
              {analytics.auditHealth.excluded > 0 && (
                <Badge variant="mono">
                  Excluded {analytics.auditHealth.excluded}
                </Badge>
              )}
            </div>
          </div>
        </TallyCard>
      </div>
    </div>
  );
}
