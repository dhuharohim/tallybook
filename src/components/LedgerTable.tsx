"use client";

import { useState } from "react";
import { ChevronRight, EyeOff, Search, Trash2 } from "lucide-react";
import { formatMoney } from "@/lib/fx";
import { formatFlagLabel } from "@/lib/labels";
import type { ReceiptRecord } from "@/lib/types";

type LedgerFilter =
  | "all"
  | "flagged"
  | "policy"
  | "duplicates"
  | "unreadable"
  | "excluded";

interface LedgerTableProps {
  receipts: ReceiptRecord[];
  targetCurrency: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleExclude: (id: string) => void;
  onDelete: (id: string) => void;
}

function getAvgConfidence(r: ReceiptRecord): number {
  const vals = [
    r.confidence.merchant,
    r.confidence.date,
    r.confidence.total,
    r.confidence.currency,
  ];
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function StatusSummary({ receipt }: { receipt: ReceiptRecord }) {
  const avgConf = getAvgConfidence(receipt);

  if (receipt.flags.length === 0) {
    return (
      <span className="inline-flex items-center gap-2 text-[12px] text-[#57534E]">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#15803D]" />
        <span>Verified</span>
        <span className="font-mono tabular-nums text-[#78716C]">
          {Math.round(avgConf * 100)}%
        </span>
      </span>
    );
  }

  const primary = receipt.flags[0];
  const dotColor =
    primary.severity === "error" ? "bg-[#DC2626]" : "bg-[#B45309]";
  const textColor =
    primary.severity === "error" ? "text-[#B91C1C]" : "text-[#92400E]";

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span
        title={receipt.flags.map((f) => f.message).join("\n")}
        className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${textColor}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
        {formatFlagLabel(primary.code)}
      </span>
      {receipt.flags.length > 1 && (
        <span className="font-mono text-[12px] tabular-nums text-[#78716C]">
          +{receipt.flags.length - 1}
        </span>
      )}
    </div>
  );
}

export function LedgerTable({
  receipts,
  targetCurrency,
  selectedId,
  onSelect,
  onToggleExclude,
  onDelete,
}: LedgerTableProps) {
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [search, setSearch] = useState("");

  const filtered = receipts.filter((r) => {
    if (filter === "flagged" && r.flags.length === 0) return false;
    if (
      filter === "policy" &&
      !r.flags.some((f) => f.code === "POLICY_VIOLATION")
    )
      return false;
    if (
      filter === "duplicates" &&
      !r.flags.some(
        (f) => f.code === "EXACT_DUPLICATE" || f.code === "LIKELY_DUPLICATE"
      )
    )
      return false;
    if (
      filter === "unreadable" &&
      !r.flags.some((f) => f.code === "UNREADABLE")
    )
      return false;
    if (filter === "excluded" && !r.excluded) return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      const hay =
        `${r.id} ${r.merchant || ""} ${r.category || ""} ${r.currency || ""} ${r.fileName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filterChips: Array<{ id: LedgerFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: receipts.length },
    {
      id: "flagged",
      label: "Flagged",
      count: receipts.filter((r) => r.flags.length > 0).length,
    },
    {
      id: "policy",
      label: "Policy",
      count: receipts.filter((r) =>
        r.flags.some((f) => f.code === "POLICY_VIOLATION")
      ).length,
    },
    {
      id: "duplicates",
      label: "Duplicates",
      count: receipts.filter((r) =>
        r.flags.some(
          (f) => f.code === "EXACT_DUPLICATE" || f.code === "LIKELY_DUPLICATE"
        )
      ).length,
    },
    {
      id: "unreadable",
      label: "Unreadable",
      count: receipts.filter((r) =>
        r.flags.some((f) => f.code === "UNREADABLE")
      ).length,
    },
    {
      id: "excluded",
      label: "Excluded",
      count: receipts.filter((r) => r.excluded).length,
    },
  ];

  return (
    <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 border-b border-[rgba(23,22,20,0.08)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-1 sm:pb-0">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] ${
                  active
                    ? "bg-[#171614] text-white"
                    : "text-[#57534E] hover:bg-[#F6F5F2] hover:text-[#171614]"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`font-mono text-[12px] tabular-nums ${
                    active ? "text-white/75" : "text-[#78716C]"
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-56">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#78716C]"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter receipts"
            className="h-9 w-full rounded-lg border border-[rgba(23,22,20,0.12)] bg-[#F6F5F2] pl-9 pr-3 text-[13px] text-[#171614] placeholder:text-[#78716C] transition-colors duration-150 focus:border-[#1B49C8] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-[14px] font-medium text-[#171614]">
            {receipts.length === 0
              ? "No receipts in this ledger"
              : "No receipts match this filter"}
          </p>
          <p className="mt-1 text-[13px] text-[#57534E]">
            {receipts.length === 0
              ? "Upload receipts above or load the 6 synthetic samples to test extraction, historical FX, and audit checks"
              : "Switch back to All to inspect every receipt"}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Stacked Receipt List (< md) — Zero horizontal scrolling */}
          <div className="divide-y divide-[rgba(23,22,20,0.08)] md:hidden">
            {filtered.map((r) => {
              const isSelected = r.id === selectedId;
              return (
                <div
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(r.id);
                    }
                  }}
                  className={`flex items-start gap-3 p-4 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1B49C8] ${
                    isSelected ? "bg-[#1B49C8]/[0.05]" : "active:bg-[#F6F5F2]"
                  } ${r.excluded ? "opacity-55" : ""}`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[rgba(23,22,20,0.1)] bg-[#F6F5F2]">
                    {r.previewDataUrl && (
                      <img
                        src={r.previewDataUrl}
                        alt={r.fileName}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-medium text-[#1B49C8]">
                            {r.id}
                          </span>
                          <span className="truncate text-[14px] font-medium text-[#171614]">
                            {r.merchant || (
                              <span className="text-[#DC2626]">
                                Unreadable receipt
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#57534E]">
                          <span className="font-mono tabular-nums">
                            {r.date || "Date missing"}
                          </span>
                          <span>{r.category || "Uncategorized"}</span>
                          {r.sourceLanguage && (
                            <span className="text-[#78716C]">
                              {r.sourceLanguage}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div
                          className={`font-mono text-[14px] font-medium tabular-nums ${
                            r.excluded
                              ? "line-through text-[#78716C]"
                              : "text-[#171614]"
                          }`}
                        >
                          {r.fx
                            ? formatMoney(r.fx.convertedTotal, targetCurrency)
                            : "—"}
                        </div>
                        <div className="font-mono text-[12px] tabular-nums text-[#78716C]">
                          {r.total !== null
                            ? formatMoney(r.total, r.currency)
                            : "Missing"}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <StatusSummary receipt={r} />
                      <div className="flex items-center gap-1 text-[12px] text-[#78716C]">
                        <span>Inspect</span>
                        <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Accounting Ledger Table (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] text-[12px] font-medium text-[#57534E]">
                  <th className="py-3 pl-4 pr-3 font-medium">Receipt</th>
                  <th className="px-3 py-3 font-medium">Date</th>
                  <th className="px-3 py-3 font-medium">Category</th>
                  <th className="px-3 py-3 text-right font-medium">Original</th>
                  <th className="px-3 py-3 text-right font-medium">
                    Converted ({targetCurrency})
                  </th>
                  <th className="px-3 py-3 font-medium">Audit</th>
                  <th className="py-3 pl-2 pr-4 text-right font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(23,22,20,0.07)] text-[13px]">
                {filtered.map((r) => {
                  const isSelected = r.id === selectedId;
                  return (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      onClick={() => onSelect(r.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(r.id);
                        }
                      }}
                      className={`cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#1B49C8] ${
                        isSelected
                          ? "bg-[#1B49C8]/[0.05] shadow-[inset_2px_0_0_#1B49C8]"
                          : "hover:bg-[#FAF9F6]"
                      } ${r.excluded ? "opacity-55" : ""}`}
                    >
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-[rgba(23,22,20,0.1)] bg-[#F6F5F2]">
                            {r.previewDataUrl && (
                              <img
                                src={r.previewDataUrl}
                                alt={r.fileName}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[12px] font-medium text-[#1B49C8]">
                                {r.id}
                              </span>
                              <span className="max-w-[180px] truncate font-medium text-[#171614]">
                                {r.merchant || (
                                  <span className="text-[#DC2626]">
                                    Unreadable receipt
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[12px] text-[#78716C]">
                              <span className="max-w-[150px] truncate">
                                {r.fileName}
                              </span>
                              {r.sourceLanguage && (
                                <span>{r.sourceLanguage}</span>
                              )}
                              {r.userEditedFields.length > 0 && (
                                <span className="text-[#1B49C8]">Edited</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[12px] tabular-nums text-[#171614]">
                        {r.date || (
                          <span className="text-[#B45309]">Missing</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-[13px] text-[#57534E]">
                        {r.category || "Unassigned"}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[12px] tabular-nums text-[#57534E]">
                        {r.total !== null ? (
                          <div>
                            <div>{formatMoney(r.total, r.currency)}</div>
                            {r.fx && r.fx.source !== "same-currency" && (
                              <div className="text-[11px] text-[#78716C]">
                                {r.fx.rate.toFixed(4)} on {r.fx.rateDate}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#DC2626]">Missing</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[13px] font-medium tabular-nums text-[#171614]">
                        {r.excluded ? (
                          <span className="line-through text-[#78716C]">
                            {r.fx
                              ? formatMoney(r.fx.convertedTotal, targetCurrency)
                              : "—"}
                          </span>
                        ) : r.fx ? (
                          formatMoney(r.fx.convertedTotal, targetCurrency)
                        ) : (
                          <span className="text-[#78716C]">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3">
                        <StatusSummary receipt={r} />
                      </td>

                      <td
                        className="whitespace-nowrap py-3 pl-2 pr-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleExclude(r.id)}
                            title={
                              r.excluded
                                ? "Include in totals"
                                : "Exclude from totals"
                            }
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1B49C8] ${
                              r.excluded
                                ? "bg-[#171614] text-white"
                                : "text-[#78716C] hover:bg-[#F6F5F2] hover:text-[#171614]"
                            }`}
                          >
                            <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(r.id)}
                            title="Delete receipt"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#78716C] transition-colors duration-150 hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1B49C8]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
