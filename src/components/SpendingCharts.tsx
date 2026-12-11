"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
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

export function SpendingCharts({ summary }: SpendingChartsProps) {
  const currency = summary.targetCurrency;

  if (summary.includedCount === 0) {
    return (
      <div className="rounded-xl border border-[#E2E6EE] bg-white px-6 py-12 text-center">
        <p className="text-sm font-medium text-[#141923]">
          No spending data to chart yet
        </p>
        <p className="mt-1 text-xs text-[#5A6475]">
          Upload receipts or load the sample pack to view category and weekly breakdowns.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Category Breakdown */}
      <div className="rounded-xl border border-[#E2E6EE] bg-white p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#141923]">
              Spending by category
            </h3>
            <p className="text-xs text-[#5A6475]">
              Included receipts converted to {currency}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#141923]">
            {formatMoney(summary.totalConverted, currency)}
          </span>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={summary.categories}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#EDF0F5" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 11, fill: "#5A6475" }}
                axisLine={{ stroke: "#E2E6EE" }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="category"
                width={84}
                tick={{ fontSize: 11, fill: "#141923" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(value) => [
                  formatMoney(Number(value), currency),
                  "Total",
                ]}
                contentStyle={{
                  fontSize: "12px",
                  borderRadius: "8px",
                  border: "1px solid #E2E6EE",
                }}
              />
              <Bar dataKey="amount" fill="#1E4FD8" radius={[0, 4, 4, 0]} barSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 divide-y divide-[#EDF0F5] border-t border-[#E2E6EE] text-xs">
          {summary.categories.map((c) => (
            <div key={c.category} className="flex items-center justify-between py-1.5">
              <span className="text-[#141923]">
                {c.category}{" "}
                <span className="text-[#8A94A6]">({c.count})</span>
              </span>
              <span className="font-mono tabular-nums text-[#141923]">
                {formatMoney(c.amount, currency)}{" "}
                <span className="text-[#8A94A6]">({c.sharePct}%)</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Weekly Breakdown */}
      <div className="rounded-xl border border-[#E2E6EE] bg-white p-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-[#141923]">
            Spending by week
          </h3>
          <p className="text-xs text-[#5A6475]">
            Grouped by Monday week start using each receipt&apos;s date
          </p>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={summary.weekly}
              margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#EDF0F5" vertical={false} />
              <XAxis
                dataKey="weekLabel"
                tick={{ fontSize: 11, fill: "#5A6475" }}
                axisLine={{ stroke: "#E2E6EE" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#5A6475" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(value) => [
                  formatMoney(Number(value), currency),
                  "Weekly Spend",
                ]}
                contentStyle={{
                  fontSize: "12px",
                  borderRadius: "8px",
                  border: "1px solid #E2E6EE",
                }}
              />
              <Bar dataKey="amount" fill="#141923" radius={[4, 4, 0, 0]} barSize={30} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 divide-y divide-[#EDF0F5] border-t border-[#E2E6EE] text-xs">
          {summary.weekly.map((w) => (
            <div key={w.weekKey} className="flex items-center justify-between py-1.5">
              <span className="text-[#141923]">
                Week of {w.weekLabel}{" "}
                <span className="text-[#8A94A6]">({w.count} receipts)</span>
              </span>
              <span className="font-mono tabular-nums text-[#141923]">
                {formatMoney(w.amount, currency)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
