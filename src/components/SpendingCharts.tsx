"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { Badge, TallyCard } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/fx";
import type { ReportSummary } from "@/lib/types";

interface SpendingChartsProps {
  summary: ReportSummary;
}

const CATEGORY_SWATCHES = [
  "#0D5C46",
  "#B67B2A",
  "#2F5D8C",
  "#A84A32",
  "#6B655D",
  "#4B6B5C",
];

function formatCompactTick(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(0)}k`;
  return String(val);
}

export function SpendingCharts({ summary }: SpendingChartsProps) {
  const currency = summary.targetCurrency;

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
          Upload receipts or load the 25 samples to inspect weekly cashflow and category allocation.
        </p>
      </TallyCard>
    );
  }

  const peakAmount = Math.max(...summary.weekly.map((w) => w.amount), 0);
  const peakWeek = summary.weekly.find(
    (w) => w.amount === peakAmount && peakAmount > 0
  );

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* shadcn Charts + Tremor styled Weekly Cashflow Bar Chart */}
      <TallyCard variant="default" pattern="ledger-grid" spotlight className="p-5 lg:col-span-7">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Weekly spending
              </h3>
              {peakWeek && (
                <Badge variant="brand">Peak: {peakWeek.weekLabel}</Badge>
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-[#524E48]">
              Converted totals grouped by Monday week start
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono text-[16px] font-semibold tabular-nums text-[#141311]">
              {formatMoney(summary.totalConverted, currency)}
            </div>
            <div className="font-mono text-[11px] text-[#7C766E]">
              {summary.weekly.length} period
              {summary.weekly.length === 1 ? "" : "s"}
            </div>
          </div>
        </div>

        <div className="h-[276px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={summary.weekly}
              margin={{ top: 10, right: 8, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient id="tbEmeraldPeak" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D5C46" stopOpacity={1} />
                  <stop offset="100%" stopColor="#0D5C46" stopOpacity={0.78} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(20,19,17,0.08)"
                vertical={false}
              />
              <XAxis
                dataKey="weekLabel"
                tick={{
                  fontSize: 11,
                  fill: "#7C766E",
                  fontFamily: "var(--font-mono)",
                }}
                axisLine={{ stroke: "rgba(20,19,17,0.12)" }}
                tickLine={false}
              />
              <YAxis
                width={56}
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
                    amount: number;
                    count: number;
                  };
                  return (
                    <div className="rounded-lg border border-[rgba(20,19,17,0.2)] bg-[#141311] px-3 py-2 text-white shadow-[0_8px_24px_rgba(20,19,17,0.22)]">
                      <div className="font-mono text-[10px] uppercase tracking-[0.04em] text-white/65">
                        {String(label)}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                        <span className="font-mono text-[13px] font-semibold tabular-nums">
                          {formatMoney(Number(row.amount), currency)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-white/70">
                        {row.count} receipt{row.count === 1 ? "" : "s"}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={46}>
                {summary.weekly.map((entry) => (
                  <Cell
                    key={entry.weekKey}
                    fill={
                      entry.amount === peakAmount && peakAmount > 0
                        ? "url(#tbEmeraldPeak)"
                        : "#D5D0C5"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </TallyCard>

      {/* Tremor-inspired Ranked Category Breakdown */}
      <TallyCard variant="default" pattern="concentric" spotlight className="flex flex-col justify-between p-5 lg:col-span-5">
        <div>
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Category allocation
              </h3>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Ranked share across included receipts
              </p>
            </div>
            <Badge variant="mono">{currency}</Badge>
          </div>

          <div className="space-y-4">
            {summary.categories.map((c, idx) => {
              const color = CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length];
              return (
                <div key={c.category}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span className="inline-flex items-center gap-2 font-medium text-[#141311]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      {c.category}
                      <span className="font-mono text-[11px] font-normal text-[#7C766E]">
                        ({c.count})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2 font-mono text-[12px] font-semibold tabular-nums text-[#141311]">
                      {formatMoney(c.amount, currency)}
                      <Badge variant="neutral" className="font-mono text-[10px]">
                        {c.sharePct}%
                      </Badge>
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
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

        <div className="mt-5 flex items-center justify-between border-t border-[rgba(20,19,17,0.08)] pt-3 text-[12px] text-[#524E48]">
          <span>Recoverable tax total</span>
          <span className="font-mono font-semibold tabular-nums text-[#141311]">
            {formatMoney(summary.totalTaxConverted, currency)}
          </span>
        </div>
      </TallyCard>
    </div>
  );
}
