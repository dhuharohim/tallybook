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
import { formatMoney } from "@/lib/fx";
import type { ReportSummary } from "@/lib/types";

interface SpendingChartsProps {
  summary: ReportSummary;
}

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
      <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
        <p className="text-[14px] font-medium text-[#171614]">
          No spending data yet
        </p>
        <p className="mt-1 text-[13px] text-[#57534E]">
          Upload receipts or load the 6 samples to see weekly trends and category share
        </p>
      </div>
    );
  }

  const peakAmount = Math.max(...summary.weekly.map((w) => w.amount), 0);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Primary wide chart */}
      <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-5 shadow-[0_1px_2px_rgba(23,22,20,0.04)] lg:col-span-7">
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-medium text-[#171614]">
              Spending by week
            </h3>
            <p className="mt-0.5 text-[12px] text-[#57534E]">
              Peak week highlighted in cobalt, grouped by Monday start
            </p>
          </div>
          <span className="font-mono text-[14px] font-medium tabular-nums text-[#171614]">
            {formatMoney(summary.totalConverted, currency)}
          </span>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={summary.weekly}
              margin={{ top: 8, right: 8, left: 4, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(23,22,20,0.08)"
                vertical={false}
              />
              <XAxis
                dataKey="weekLabel"
                tick={{
                  fontSize: 12,
                  fill: "#78716C",
                  fontFamily: "var(--font-mono)",
                }}
                axisLine={{ stroke: "rgba(23,22,20,0.12)" }}
                tickLine={false}
              />
              <YAxis
                width={56}
                tickFormatter={formatCompactTick}
                tick={{
                  fontSize: 12,
                  fill: "#78716C",
                  fontFamily: "var(--font-mono)",
                }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "rgba(23,22,20,0.04)" }}
                formatter={(value) => [
                  formatMoney(Number(value), currency),
                  "Spend",
                ]}
                contentStyle={{
                  fontSize: "12px",
                  borderRadius: "8px",
                  border: "1px solid rgba(23,22,20,0.12)",
                  backgroundColor: "#FFFFFF",
                  boxShadow: "0 8px 24px rgba(23,22,20,0.08)",
                }}
              />
              <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={44}>
                {summary.weekly.map((entry) => (
                  <Cell
                    key={entry.weekKey}
                    fill={
                      entry.amount === peakAmount && peakAmount > 0
                        ? "#1B49C8"
                        : "#CFCBC3"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Asymmetric ranked category breakdown */}
      <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-5 shadow-[0_1px_2px_rgba(23,22,20,0.04)] lg:col-span-5">
        <div className="mb-4">
          <h3 className="text-[15px] font-medium text-[#171614]">
            Category breakdown
          </h3>
          <p className="mt-0.5 text-[12px] text-[#57534E]">
            Share of included expenses in {currency}
          </p>
        </div>

        <div className="space-y-4">
          {summary.categories.map((c, idx) => (
            <div key={c.category}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="font-medium text-[#171614]">
                  {c.category}
                  <span className="ml-2 font-mono text-[12px] font-normal tabular-nums text-[#78716C]">
                    {c.count}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[#171614]">
                  {formatMoney(c.amount, currency)}
                  <span className="ml-2 text-[12px] text-[#78716C]">
                    {c.sharePct}%
                  </span>
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(2, c.sharePct))}%`,
                    backgroundColor: idx === 0 ? "#1B49C8" : "#57534E",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
