"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, EyeOff, Search, ShieldAlert, Trash2 } from "lucide-react";
import { formatMoney } from "@/lib/fx";
import type { ReceiptRecord } from "@/lib/types";

type LedgerFilter = "all" | "flagged" | "policy" | "duplicates" | "unreadable" | "excluded";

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
      const hay = `${r.id} ${r.merchant || ""} ${r.category || ""} ${r.currency || ""} ${r.fileName}`.toLowerCase();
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
    <div className="rounded-xl border border-[#E2E6EE] bg-white">
      <div className="flex flex-col gap-3 border-b border-[#E2E6EE] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-[#141923] text-white"
                    : "bg-[#F7F8FA] text-[#5A6475] hover:text-[#141923]"
                }`}
              >
                {chip.label}
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? "text-white/80" : "text-[#8A94A6]"
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-52">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8A94A6]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter merchant, currency…"
            className="w-full rounded-md border border-[#E2E6EE] bg-[#F7F8FA] py-1.5 pl-8 pr-2.5 text-xs text-[#141923] placeholder:text-[#8A94A6] focus:border-[#1E4FD8] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#141923]">
            {receipts.length === 0
              ? "No receipts in this expense report yet"
              : "No receipts match the current filter"}
          </p>
          <p className="mt-1 text-xs text-[#5A6475]">
            {receipts.length === 0
              ? "Upload receipts above or click “Load sample pack (6)” to test multilingual extraction, historical FX, and audit flags."
              : "Switch back to All to view every uploaded receipt."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E6EE] bg-[#F9FAFC] text-[#5A6475]">
                <th className="py-2.5 pl-4 pr-2 font-medium">Receipt</th>
                <th className="px-2 py-2.5 font-medium">Date</th>
                <th className="px-2 py-2.5 font-medium">Category</th>
                <th className="px-2 py-2.5 text-right font-medium">Original</th>
                <th className="px-2 py-2.5 text-right font-medium">
                  Converted ({targetCurrency})
                </th>
                <th className="px-2 py-2.5 font-medium">Audit status</th>
                <th className="py-2.5 pl-2 pr-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF0F5]">
              {filtered.map((r) => {
                const isSelected = r.id === selectedId;
                const avgConf = getAvgConfidence(r);
                const hasError = r.flags.some((f) => f.severity === "error");
                const hasWarn = r.flags.some((f) => f.severity === "warning");

                return (
                  <tr
                    key={r.id}
                    onClick={() => onSelect(r.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#1E4FD8]/[0.06]"
                        : "hover:bg-[#F7F8FA]"
                    } ${r.excluded ? "opacity-55" : ""}`}
                  >
                    <td className="py-3 pl-4 pr-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-[#E2E6EE] bg-[#F7F8FA]">
                          {r.previewDataUrl ? (
                            <img
                              src={r.previewDataUrl}
                              alt={r.fileName}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-medium text-[#1E4FD8]">
                              {r.id}
                            </span>
                            <span className="truncate font-medium text-[#141923]">
                              {r.merchant || (
                                <span className="italic text-[#B91C1C]">
                                  Unreadable merchant
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#5A6475]">
                            <span className="truncate max-w-[140px]">
                              {r.fileName}
                            </span>
                            {r.sourceLanguage && (
                              <span className="rounded bg-[#F0F2F6] px-1.5 py-0.2 text-[10px]">
                                {r.sourceLanguage}
                              </span>
                            )}
                            {r.userEditedFields.length > 0 && (
                              <span className="text-[#1E4FD8]">Edited</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-2 py-3 font-mono text-[11px] tabular-nums text-[#141923]">
                      {r.date || (
                        <span className="text-[#B45309]">Missing</span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-2 py-3">
                      <span className="inline-block rounded-md border border-[#E2E6EE] bg-[#F7F8FA] px-2 py-0.5 text-[11px] text-[#141923]">
                        {r.category || "Unassigned"}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-2 py-3 text-right font-mono tabular-nums text-[#5A6475]">
                      {r.total !== null ? (
                        <div>
                          <div>{formatMoney(r.total, r.currency)}</div>
                          {r.fx && r.fx.source !== "same-currency" && (
                            <div className="text-[10px] text-[#8A94A6]">
                              @{r.fx.rate.toFixed(4)} ({r.fx.rateDate})
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#B91C1C]">Missing</span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-2 py-3 text-right font-mono font-semibold tabular-nums text-[#141923]">
                      {r.excluded ? (
                        <span className="line-through text-[#8A94A6]">
                          {r.fx
                            ? formatMoney(r.fx.convertedTotal, targetCurrency)
                            : "—"}
                        </span>
                      ) : r.fx ? (
                        formatMoney(r.fx.convertedTotal, targetCurrency)
                      ) : (
                        <span className="text-[#8A94A6]">—</span>
                      )}
                    </td>

                    <td className="px-2 py-3">
                      {r.flags.length === 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified ({Math.round(avgConf * 100)}%)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {r.flags.slice(0, 2).map((f) => (
                            <span
                              key={f.id}
                              title={f.message}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                f.severity === "error"
                                  ? "bg-[#FEE2E2] text-[#B91C1C]"
                                  : "bg-[#FEF3C7] text-[#B45309]"
                              }`}
                            >
                              {f.code === "POLICY_VIOLATION" ? (
                                <ShieldAlert className="h-3 w-3" />
                              ) : (
                                <AlertTriangle className="h-3 w-3" />
                              )}
                              {f.code.replace(/_/g, " ")}
                            </span>
                          ))}
                          {r.flags.length > 2 && (
                            <span className="rounded-full bg-[#F0F2F6] px-1.5 py-0.5 text-[10px] text-[#5A6475]">
                              +{r.flags.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                      {!hasError && !hasWarn && r.excluded && (
                        <span className="ml-1 text-[10px] text-[#8A94A6]">
                          Excluded
                        </span>
                      )}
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
                              ? "Include back in report totals"
                              : "Exclude from report totals (e.g. duplicate)"
                          }
                          className={`rounded p-1 transition ${
                            r.excluded
                              ? "bg-[#141923] text-white"
                              : "text-[#5A6475] hover:bg-[#EDF0F5] hover:text-[#141923]"
                          }`}
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(r.id)}
                          title="Remove receipt"
                          className="rounded p-1 text-[#5A6475] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
