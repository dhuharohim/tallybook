"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Input,
  Select,
  TallyCard,
} from "@/components/ui/primitives";
import { formatMoney, getMatchingFx } from "@/lib/fx";
import type { ReceiptRecord, SplitSummary } from "@/lib/types";

interface SplitCostsPanelProps {
  receipts: ReceiptRecord[];
  members: string[];
  split: SplitSummary;
  onAddMember: (name: string) => void;
  onRemoveMember: (name: string) => void;
  onUpdateReceiptSplit: (
    receiptId: string,
    patch: { paidBy?: string; splitAmong?: string[] }
  ) => void;
  onBulkUpdateReceiptSplit: (
    receiptIds: string[],
    patch: { paidBy?: string; splitAmong?: string[] }
  ) => void;
}

export function SplitCostsPanel({
  receipts,
  members,
  split,
  onAddMember,
  onRemoveMember,
  onUpdateReceiptSplit,
  onBulkUpdateReceiptSplit,
}: SplitCostsPanelProps) {
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  const [payerFilter, setPayerFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPayer, setBulkPayer] = useState(members[0] || "Alex");
  const [bulkSplitMembers, setBulkSplitMembers] = useState<string[]>(members);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const includedReceipts = useMemo(
    () =>
      receipts.filter(
        (r) => !r.excluded && Boolean(getMatchingFx(r, split.currency))
      ),
    [receipts, split.currency]
  );

  useEffect(() => {
    if (!members.includes(bulkPayer) && members.length > 0) {
      setBulkPayer(members[0]);
    }
    if (payerFilter !== "all" && !members.includes(payerFilter)) {
      setPayerFilter("all");
    }
    setBulkSplitMembers((prev) => {
      const valid = prev.filter((m) => members.includes(m));
      return valid.length > 0 ? valid : [...members];
    });
  }, [members, bulkPayer, payerFilter]);

  const filtered = useMemo(() => {
    return includedReceipts.filter((r) => {
      if (payerFilter !== "all" && r.paidBy !== payerFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${r.id} ${r.merchant || ""} ${r.category || ""} ${r.paidBy}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [includedReceipts, payerFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginated = filtered.slice(startIdx, startIdx + pageSize);

  useEffect(() => {
    setPage(1);
  }, [search, payerFilter, pageSize]);

  useEffect(() => {
    const validSet = new Set(filtered.map((r) => r.id));
    setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [filtered]);

  const allPageSelected =
    paginated.length > 0 && paginated.every((r) => selectedIds.includes(r.id));
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectPage = () => {
    if (allPageSelected) {
      const pageSet = new Set(paginated.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...paginated.map((r) => r.id)]))
      );
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    onAddMember(cleaned);
    setNewName("");
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Members & Net Balances */}
        <TallyCard
          variant="default"
          pattern="ledger-grid"
          spotlight
          className="p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Team members
              </h3>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                People sharing this trip or project budget
              </p>
            </div>
            <Badge variant="neutral">
              <Users className="h-3 w-3" strokeWidth={1.75} />
              {members.length}
            </Badge>
          </div>

          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {members.map((m) => (
              <span
                key={m}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] px-2.5 text-[12px] font-medium text-[#141311]"
              >
                {m}
                {members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m)}
                    aria-label={`Remove ${m}`}
                    className="cursor-pointer text-[#7C766E] transition-colors hover:text-[#C82829]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </span>
            ))}
          </div>

          <form onSubmit={handleAdd} className="mt-3 flex gap-2">
            <Input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Add team member..."
            />
            <Button type="submit" variant="primary" size="md">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add
            </Button>
          </form>

          <div className="mt-4 divide-y divide-[rgba(20,19,17,0.08)] border-t border-[rgba(20,19,17,0.08)] text-[13px]">
            {split.balances.map((b) => (
              <div
                key={b.member}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-medium text-[#141311]">{b.member}</span>
                  <span className="ml-2 font-mono text-[11px] tabular-nums text-[#7C766E]">
                    paid {formatMoney(b.paid, split.currency)} · share{" "}
                    {formatMoney(b.share, split.currency)}
                  </span>
                </div>
                <Badge
                  variant={
                    b.net > 0 ? "success" : b.net < 0 ? "danger" : "neutral"
                  }
                  className="font-mono"
                >
                  {b.net > 0 ? "+" : ""}
                  {formatMoney(b.net, split.currency)}
                </Badge>
              </div>
            ))}
          </div>
        </TallyCard>

        {/* Settlement Transfers */}
        <TallyCard
          variant="default"
          pattern="concentric"
          spotlight
          className="p-5 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Settlement plan
              </h3>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Minimum transfers across{" "}
                <span className="font-mono font-semibold tabular-nums text-[#141311]">
                  {formatMoney(split.totalShared, split.currency)}
                </span>
              </p>
            </div>
            <Badge variant="brand">{split.transfers.length}</Badge>
          </div>

          {split.transfers.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[rgba(20,19,17,0.14)] bg-[#FAF8F4] p-5 text-center text-[13px] text-[#524E48]">
              Everyone is settled up
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {split.transfers.map((t, i) => (
                <div
                  key={`${t.from}-${t.to}-${i}`}
                  className="flex items-center justify-between rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] px-3.5 py-3 text-[13px]"
                >
                  <div className="flex items-center gap-2 font-medium text-[#141311]">
                    <span>{t.from}</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-[#0D5C46]"
                      strokeWidth={1.75}
                    />
                    <span>{t.to}</span>
                  </div>
                  <Badge variant="brand" className="font-mono font-semibold">
                    {formatMoney(t.amount, split.currency)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </TallyCard>
      </div>

      {/* High-Efficiency Receipt Assignment with Search, Payer Filter, Bulk Actions & Pagination */}
      <TallyCard variant="default" pattern="diagonal-weave">
        <div className="flex flex-col gap-3 border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  Receipt assignment
                </h3>
                <Badge variant="mono">{includedReceipts.length}</Badge>
              </div>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Select multiple receipts for bulk updates or assign individually
              </p>
            </div>

            {includedReceipts.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() =>
                  onBulkUpdateReceiptSplit(
                    includedReceipts.map((r) => r.id),
                    { splitAmong: [...members] }
                  )
                }
              >
                <Sparkles className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.75} />
                Split all equally
              </Button>
            )}
          </div>

          {/* Search + Payer Filter */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-40">
                <Select
                  prefixLabel="Payer"
                  value={payerFilter}
                  onChange={(e) => setPayerFilter(e.target.value)}
                  className="h-8"
                >
                  <option value="all">All</option>
                  {members.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              {filtered.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setSelectedIds(
                      allFilteredSelected ? [] : filtered.map((r) => r.id)
                    )
                  }
                >
                  <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {allFilteredSelected
                    ? "Deselect all"
                    : `Select all ${filtered.length}`}
                </Button>
              )}
            </div>

            <div className="w-full sm:w-56">
              <Input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search merchant or ID..."
                leadingIcon={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
                className="h-8"
              />
            </div>
          </div>

          {/* Contextual Bulk Action Bar when >= 1 receipt selected */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#0D5C46]/25 bg-[#EBF6F2] px-3.5 py-2.5 text-[12px]">
              <div className="flex items-center gap-2 font-semibold text-[#0D5C46]">
                <Badge variant="brand">{selectedIds.length} selected</Badge>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="cursor-pointer text-[11px] font-medium underline"
                >
                  Clear
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-36">
                    <Select
                      prefixLabel="Payer"
                      value={bulkPayer}
                      onChange={(e) => setBulkPayer(e.target.value)}
                      className="h-8"
                    >
                      {members.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="brand"
                    size="xs"
                    onClick={() => {
                      onBulkUpdateReceiptSplit(selectedIds, {
                        paidBy: bulkPayer,
                      });
                    }}
                  >
                    Apply payer
                  </Button>
                </div>

                <span className="hidden h-4 w-px bg-[#0D5C46]/20 sm:inline-block" />

                <div className="flex flex-wrap items-center gap-1">
                  {members.map((m) => {
                    const active = bulkSplitMembers.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setBulkSplitMembers((prev) => {
                            const next = active
                              ? prev.filter((x) => x !== m)
                              : [...prev, m];
                            return next.length > 0 ? next : [m];
                          })
                        }
                        className={`h-7 cursor-pointer rounded-md border px-2 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[#0D5C46] bg-[#0D5C46] text-white"
                            : "border-[rgba(20,19,17,0.14)] bg-white text-[#524E48]"
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                  <Button
                    type="button"
                    variant="primary"
                    size="xs"
                    onClick={() => {
                      onBulkUpdateReceiptSplit(selectedIds, {
                        splitAmong: bulkSplitMembers,
                      });
                    }}
                  >
                    Apply split
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white/85 p-8 text-center text-[13px] text-[#524E48]">
            {includedReceipts.length === 0
              ? "No included receipts with converted totals yet"
              : "No receipts match this filter"}
          </div>
        ) : (
          <>
            {/* Compact Table Header */}
            <div className="hidden items-center justify-between border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7C766E] md:flex">
              <label className="inline-flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectPage}
                  className="h-3.5 w-3.5 rounded accent-[#0D5C46]"
                />
                <span>Receipt &amp; Amount</span>
              </label>
              <span>Paid by &amp; Split among</span>
            </div>

            <div className="divide-y divide-[rgba(20,19,17,0.07)] bg-white/90">
              {paginated.map((r) => {
                const checked = selectedIds.includes(r.id);
                return (
                  <div
                    key={r.id}
                    className={`flex flex-col gap-2.5 px-4 py-3 text-[13px] transition-colors sm:px-5 md:flex-row md:items-center md:justify-between ${
                      checked ? "bg-[#EBF6F2]/45" : "hover:bg-[#FAF8F4]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRow(r.id)}
                        aria-label={`Select ${r.id}`}
                        className="h-4 w-4 shrink-0 cursor-pointer rounded accent-[#0D5C46]"
                      />
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-[#0D5C46]">
                          {r.id}
                        </span>
                        <span className="max-w-[220px] truncate font-medium text-[#141311]">
                          {r.merchant || r.fileName}
                        </span>
                        <span className="font-mono text-[12px] font-semibold tabular-nums text-[#524E48]">
                          {formatMoney(
                            getMatchingFx(r, split.currency)?.convertedTotal ?? null,
                            split.currency
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-7 md:pl-0">
                      <div className="w-32">
                        <Select
                          prefixLabel="Paid"
                          value={r.paidBy}
                          onChange={(e) =>
                            onUpdateReceiptSplit(r.id, {
                              paidBy: e.target.value,
                            })
                          }
                          className="h-8"
                        >
                          {members.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {members.map((m) => {
                          const active = r.splitAmong.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                const next = active
                                  ? r.splitAmong.filter((x) => x !== m)
                                  : [...r.splitAmong, m];
                                onUpdateReceiptSplit(r.id, {
                                  splitAmong: next.length > 0 ? next : [m],
                                });
                              }}
                              className={`h-7 cursor-pointer rounded-md border px-2 text-[11px] font-medium transition-colors duration-150 ${
                                active
                                  ? "border-[#0D5C46] bg-[#0D5C46] text-white"
                                  : "border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#524E48] hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-col gap-3 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#524E48]">
                <span className="font-mono tabular-nums">
                  Showing{" "}
                  <strong className="font-semibold text-[#141311]">
                    {startIdx + 1}–{Math.min(startIdx + pageSize, filtered.length)}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-semibold text-[#141311]">
                    {filtered.length}
                  </strong>
                </span>
                <div className="w-[122px]">
                  <Select
                    prefixLabel="Show"
                    mono
                    aria-label="Assignment rows per page"
                    value={String(pageSize)}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-8"
                  >
                    {[10, 25, 50].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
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
                <span className="px-2 font-mono text-[12px] tabular-nums text-[#524E48]">
                  {safePage} / {totalPages}
                </span>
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
    </div>
  );
}
