"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Loader2,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  DateRangePicker,
  EMPTY_DATE_FILTER,
  type DateFilterValue,
} from "@/components/ui/DateRangePicker";
import {
  Badge,
  Button,
  Input,
  Select,
  TallyCard,
} from "@/components/ui/primitives";
import { formatFxRate, formatMoney, getMatchingFx, isValidIsoDate } from "@/lib/fx";
import { formatFlagLabel } from "@/lib/labels";
import { EXPENSE_CATEGORIES, type ReceiptRecord } from "@/lib/types";

type LedgerFilter =
  | "all"
  | "flagged"
  | "policy"
  | "duplicates"
  | "unreadable"
  | "excluded";

type SortKey = "id" | "date" | "fxRate" | "converted";
type SortDir = "asc" | "desc";

interface LedgerTableProps {
  receipts: ReceiptRecord[];
  targetCurrency: string;
  selectedId: string | null;
  isConvertingFx?: boolean;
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
      <Badge variant="success" dot>
        <span>Verified</span>
        <span className="font-mono opacity-80">{Math.round(avgConf * 100)}%</span>
      </Badge>
    );
  }

  const primary =
    receipt.flags.find((f) => f.severity === "error") ?? receipt.flags[0];
  const variant = primary.severity === "error" ? "danger" : "warning";

  return (
    <div
      title={receipt.flags.map((f) => f.message).join("\n")}
      className="flex flex-wrap items-center gap-1"
    >
      <Badge variant={variant} dot>
        {formatFlagLabel(primary.code)}
      </Badge>
      {receipt.flags.length > 1 && (
        <Badge variant="mono">+{receipt.flags.length - 1}</Badge>
      )}
    </div>
  );
}

function receiptNumericId(id: string): number {
  const n = Number(id.replace(/\D/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function LedgerTable({
  receipts,
  targetCurrency,
  selectedId,
  isConvertingFx = false,
  onSelect,
  onToggleExclude,
  onDelete,
}: LedgerTableProps) {
  const [filter, setFilter] = useState<LedgerFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(EMPTY_DATE_FILTER);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of receipts) {
      if (r.date && isValidIsoDate(r.date)) {
        set.add(r.date.slice(0, 7));
      }
    }
    return Array.from(set).sort().reverse();
  }, [receipts]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "id" ? "asc" : "desc");
    }
  };

  const filteredAndSorted = useMemo(() => {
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

      if (categoryFilter !== "all") {
        if (categoryFilter === "unassigned") {
          if (r.category !== null) return false;
        } else if (r.category !== categoryFilter) {
          return false;
        }
      }

      if (dateFilter.mode === "missing") {
        if (r.date !== null) return false;
      } else if (dateFilter.mode === "range") {
        if (!r.date) return false;
        if (dateFilter.from && r.date < dateFilter.from) return false;
        if (dateFilter.to && r.date > dateFilter.to) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const hay =
          `${r.id} ${r.merchant || ""} ${r.category || ""} ${r.currency || ""} ${r.fileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === "date") {
        const da = a.date ?? "";
        const db = b.date ?? "";
        if (da === db) return (receiptNumericId(a.id) - receiptNumericId(b.id)) * mult;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db) * mult;
      }
      if (sortKey === "fxRate") {
        const ra = getMatchingFx(a, targetCurrency)?.rate ?? null;
        const rb = getMatchingFx(b, targetCurrency)?.rate ?? null;
        if (ra === null && rb === null) return (receiptNumericId(a.id) - receiptNumericId(b.id)) * mult;
        if (ra === null) return 1;
        if (rb === null) return -1;
        if (ra === rb) return (a.total ?? 0) - (b.total ?? 0);
        return (ra - rb) * mult;
      }
      if (sortKey === "converted") {
        const ca = getMatchingFx(a, targetCurrency)?.convertedTotal ?? null;
        const cb = getMatchingFx(b, targetCurrency)?.convertedTotal ?? null;
        if (ca === null && cb === null) return (receiptNumericId(a.id) - receiptNumericId(b.id)) * mult;
        if (ca === null) return 1;
        if (cb === null) return -1;
        return (ca - cb) * mult;
      }
      return (receiptNumericId(a.id) - receiptNumericId(b.id)) * mult;
    });
  }, [
    receipts,
    targetCurrency,
    filter,
    categoryFilter,
    dateFilter,
    search,
    sortKey,
    sortDir,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSorted.length / pageSize)
  );
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginated = filteredAndSorted.slice(startIdx, startIdx + pageSize);

  useEffect(() => {
    setPage(1);
  }, [
    filter,
    categoryFilter,
    dateFilter,
    search,
    pageSize,
    sortKey,
    sortDir,
  ]);

  const hasActiveFilters =
    filter !== "all" ||
    categoryFilter !== "all" ||
    dateFilter.mode !== "all" ||
    search.trim().length > 0;

  const resetAllFilters = () => {
    setFilter("all");
    setCategoryFilter("all");
    setDateFilter(EMPTY_DATE_FILTER);
    setSearch("");
  };

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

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

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return (
        <ArrowUpDown
          className="h-3 w-3 opacity-45 group-hover/th:opacity-90"
          strokeWidth={1.75}
        />
      );
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-[#0D5C46]" strokeWidth={2.2} />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#0D5C46]" strokeWidth={2.2} />
    );
  };

  return (
    <TallyCard variant="default" pattern="ledger-grid">
      {/* Tier 1: Status Tabs Bar (Full-Width Archival Strip) */}
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-3 pt-1.5 sm:px-4">
        {filterChips.map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35 ${
                active
                  ? "text-[#0D5C46]"
                  : "text-[#524E48] hover:text-[#141311]"
              }`}
            >
              <span>{chip.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums ${
                  active
                    ? "bg-[#EBF6F2] font-semibold text-[#0D5C46]"
                    : "bg-[rgba(20,19,17,0.06)] text-[#7C766E]"
                }`}
              >
                {chip.count}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute right-2 bottom-0 left-2 h-[2px] rounded-full bg-[#0D5C46]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tier 2: Spacious Filter Toolbar (Search + Date Range Picker + Category) */}
      <div className="flex flex-col gap-2.5 border-b border-[rgba(20,19,17,0.08)] bg-white/80 px-3.5 py-3 sm:px-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="min-w-[200px] flex-1">
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, receipt ID, currency..."
              leadingIcon={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
            />
          </div>

          <div className="w-full sm:w-56">
            <DateRangePicker
              value={dateFilter}
              onChange={setDateFilter}
              availableMonths={availableMonths}
              align="right"
            />
          </div>

          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="unassigned">Unassigned</option>
            </Select>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetAllFilters}
              className="shrink-0 self-start sm:self-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reset
            </Button>
          )}
        </div>

        {/* Mobile Sort Selector */}
        <div className="flex items-center gap-2 md:hidden">
          <div className="flex-1">
            <Select
              prefixLabel="Sort"
              aria-label="Sort receipts"
              value={`${sortKey}:${sortDir}`}
              onChange={(e) => {
                const [k, d] = e.target.value.split(":") as [SortKey, SortDir];
                setSortKey(k);
                setSortDir(d);
              }}
              className="h-8"
            >
              <option value="id:asc">Receipt ID (A–Z)</option>
              <option value="id:desc">Receipt ID (Z–A)</option>
              <option value="date:desc">Date (Newest)</option>
              <option value="date:asc">Date (Oldest)</option>
              <option value="converted:desc">Converted (Highest)</option>
              <option value="converted:asc">Converted (Lowest)</option>
              <option value="fxRate:desc">FX Rate (Highest)</option>
              <option value="fxRate:asc">FX Rate (Lowest)</option>
            </Select>
          </div>
        </div>
      </div>

      {filteredAndSorted.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] text-[#7C766E]">
            <Receipt className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <p className="text-[14px] font-semibold text-[#141311]">
            {receipts.length === 0
              ? "Your expense ledger is empty"
              : "No receipts match this filter"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-[#524E48]">
            {receipts.length === 0
              ? "Upload receipt photos or PDFs above, or click Load 25 samples to test multilingual extraction, historical FX, and audit checks."
              : "Reset filters or search text to inspect all receipts."}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Stacked Receipt List (< md) */}
          <div className="divide-y divide-[rgba(20,19,17,0.08)] bg-white/85 md:hidden">
            {paginated.map((r) => {
              const isSelected = r.id === selectedId;
              const validFx = getMatchingFx(r, targetCurrency);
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
                  className={`flex items-start gap-3 p-4 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0D5C46] ${
                    isSelected
                      ? "bg-[#EBF6F2]/55 shadow-[inset_3px_0_0_#0D5C46]"
                      : "active:bg-[#FAF8F4]"
                  } ${r.excluded ? "opacity-55" : ""}`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#F4F2EC]">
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
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold text-[#0D5C46]">
                            {r.id}
                          </span>
                          <span className="truncate text-[14px] font-medium text-[#141311]">
                            {r.merchant || (
                              <span className="text-[#C82829]">
                                Unreadable receipt
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#524E48]">
                          <span className="font-mono tabular-nums">
                            {r.date || "Date missing"}
                          </span>
                          <span>·</span>
                          <span>{r.category || "Uncategorized"}</span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        {isConvertingFx ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[12px] text-[#0D5C46]">
                            <Loader2
                              className="h-3 w-3 animate-spin"
                              strokeWidth={2}
                            />
                            Converting...
                          </span>
                        ) : (
                          <div
                            className={`font-mono text-[14px] font-semibold tabular-nums ${
                              r.excluded
                                ? "line-through text-[#7C766E]"
                                : "text-[#141311]"
                            }`}
                          >
                            {validFx
                              ? formatMoney(validFx.convertedTotal, targetCurrency)
                              : "—"}
                          </div>
                        )}
                        <div className="font-mono text-[11px] tabular-nums text-[#7C766E]">
                          {r.total !== null
                            ? formatMoney(r.total, r.currency)
                            : "Missing"}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <StatusSummary receipt={r} />
                      <span className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[#0D5C46]">
                        Inspect
                        <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Full-Width Sortable Accounting Table (>= md) */}
          <div className="hidden overflow-x-auto bg-white/85 md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7C766E]">
                  <th className="py-2.5 pl-4 pr-3">
                    <button
                      type="button"
                      onClick={() => toggleSort("id")}
                      className="group/th inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-[#141311]"
                    >
                      Receipt
                      {renderSortIcon("id")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("date")}
                      className="group/th inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-[#141311]"
                    >
                      Date
                      {renderSortIcon("date")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("fxRate")}
                      className="group/th ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-[#141311]"
                    >
                      Original &amp; FX Rate
                      {renderSortIcon("fxRate")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("converted")}
                      className="group/th ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-[#141311]"
                    >
                      Converted ({targetCurrency})
                      {renderSortIcon("converted")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(20,19,17,0.07)] text-[13px]">
                {paginated.map((r) => {
                  const isSelected = r.id === selectedId;
                  const validFx = getMatchingFx(r, targetCurrency);
                  return (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      onClick={() => onSelect(r.id)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(r.id);
                        }
                      }}
                      className={`group cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0D5C46] ${
                        isSelected
                          ? "bg-[#EBF6F2]/55 shadow-[inset_3px_0_0_#0D5C46]"
                          : "hover:bg-[#FAF8F4]"
                      } ${r.excluded ? "opacity-55" : ""}`}
                    >
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#F4F2EC]">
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
                              <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold text-[#0D5C46]">
                                {r.id}
                              </span>
                              <span className="max-w-[210px] truncate font-medium text-[#141311]">
                                {r.merchant || (
                                  <span className="text-[#C82829]">
                                    Unreadable receipt
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#7C766E]">
                              <span className="max-w-[160px] truncate">
                                {r.fileName}
                              </span>
                              {r.sourceLanguage && (
                                <>
                                  <span>·</span>
                                  <span>{r.sourceLanguage}</span>
                                </>
                              )}
                              {r.userEditedFields.length > 0 && (
                                <Badge
                                  variant="brand"
                                  className="px-1.5 py-0 text-[10px]"
                                >
                                  Edited
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[12px] tabular-nums text-[#141311]">
                        {r.date || (
                          <span className="text-[#B45309]">Missing</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3">
                        <Badge variant="neutral">
                          {r.category || "Unassigned"}
                        </Badge>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[12px] tabular-nums text-[#524E48]">
                        {r.total !== null ? (
                          <div>
                            <div className="font-medium text-[#141311]">
                              {formatMoney(r.total, r.currency)}
                            </div>
                            {isConvertingFx ? (
                              <div className="text-[10px] text-[#0D5C46]">
                                Fetching rate...
                              </div>
                            ) : (
                              validFx &&
                              validFx.source !== "same-currency" && (
                                <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#7C766E]">
                                  <span
                                    className={
                                      validFx.rateMode === "agreed"
                                        ? "font-semibold text-[#B67B2A]"
                                        : "text-[#0D5C46]"
                                    }
                                  >
                                    {validFx.rateMode === "agreed"
                                      ? "Agreed"
                                      : "Daily"}
                                  </span>
                                  <span>
                                    {formatFxRate(validFx.rate)} · {validFx.rateDate}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        ) : (
                          <span className="text-[#C82829]">Missing</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[13px] font-semibold tabular-nums text-[#141311]">
                        {isConvertingFx ? (
                          <span className="inline-flex items-center justify-end gap-1.5 text-[12px] font-medium text-[#0D5C46]">
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              strokeWidth={2}
                            />
                            Converting...
                          </span>
                        ) : r.excluded ? (
                          <span className="line-through text-[#7C766E]">
                            {validFx
                              ? formatMoney(validFx.convertedTotal, targetCurrency)
                              : "—"}
                          </span>
                        ) : validFx ? (
                          formatMoney(validFx.convertedTotal, targetCurrency)
                        ) : (
                          <span className="text-[#7C766E]">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3">
                        <StatusSummary receipt={r} />
                      </td>

                      <td
                        className="whitespace-nowrap py-3 pl-2 pr-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant={r.excluded ? "primary" : "ghost"}
                            size="icon"
                            onClick={() => onToggleExclude(r.id)}
                            aria-label={
                              r.excluded
                                ? `Include receipt ${r.id} in totals`
                                : `Exclude receipt ${r.id} from totals`
                            }
                            title={
                              r.excluded
                                ? "Include in totals"
                                : "Exclude from totals"
                            }
                            className="h-8 w-8"
                          >
                            <EyeOff className="h-3.5 w-3.5" strokeWidth={1.65} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => onDelete(r.id)}
                            aria-label={`Delete receipt ${r.id}`}
                            title="Delete receipt"
                            className="h-8 w-8 text-[#7C766E] hover:bg-[#FEF2F2] hover:text-[#C82829]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination & Rows-Per-Page Footer */}
          <div className="flex flex-col gap-3 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#524E48]">
              <span className="font-mono tabular-nums">
                Showing{" "}
                <strong className="font-semibold text-[#141311]">
                  {startIdx + 1}–
                  {Math.min(startIdx + pageSize, filteredAndSorted.length)}
                </strong>{" "}
                of{" "}
                <strong className="font-semibold text-[#141311]">
                  {filteredAndSorted.length}
                </strong>
              </span>

              <div className="w-[126px]">
                <Select
                  prefixLabel="Show"
                  mono
                  aria-label="Rows per page"
                  value={String(pageSize)}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-8"
                >
                  {[5, 10, 25, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                Prev
              </Button>

              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(
                    (p) =>
                      p === 1 ||
                      p === totalPages ||
                      Math.abs(p - safePage) <= 1
                  )
                  .map((p, idx, arr) => {
                    const showEllipsis = idx > 0 && p - arr[idx - 1] > 1;
                    return (
                      <span key={p} className="inline-flex items-center gap-1">
                        {showEllipsis && (
                          <span className="px-1 font-mono text-[11px] text-[#7C766E]">
                            …
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setPage(p)}
                          className={`inline-flex h-7 min-w-[28px] cursor-pointer items-center justify-center rounded-md border px-2 font-mono text-[12px] tabular-nums transition-colors ${
                            p === safePage
                              ? "border-[#0D5C46] bg-[#0D5C46] font-semibold text-white"
                              : "border-[rgba(20,19,17,0.1)] bg-white text-[#524E48] hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                          }`}
                        >
                          {p}
                        </button>
                      </span>
                    );
                  })}
              </div>

              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </div>
          </div>
        </>
      )}
    </TallyCard>
  );
}
