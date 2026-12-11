"use client";

import { useState } from "react";
import { ArrowRight, Plus, X } from "lucide-react";
import { formatMoney } from "@/lib/fx";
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
}

export function SplitCostsPanel({
  receipts,
  members,
  split,
  onAddMember,
  onRemoveMember,
  onUpdateReceiptSplit,
}: SplitCostsPanelProps) {
  const [newName, setNewName] = useState("");
  const includedReceipts = receipts.filter((r) => !r.excluded && r.fx);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    onAddMember(cleaned);
    setNewName("");
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Members & Balances */}
        <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-5 shadow-[0_1px_2px_rgba(23,22,20,0.04)] lg:col-span-7">
          <h3 className="text-[15px] font-medium text-[#171614]">
            Team members
          </h3>
          <p className="mt-0.5 text-[12px] text-[#57534E]">
            People sharing this trip or event budget
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {members.map((m) => (
              <span
                key={m}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[rgba(23,22,20,0.1)] bg-[#F6F5F2] px-3 text-[13px] font-medium text-[#171614]"
              >
                {m}
                {members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m)}
                    aria-label={`Remove ${m}`}
                    className="text-[#78716C] hover:text-[#DC2626]"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                )}
              </span>
            ))}
          </div>

          <form onSubmit={handleAdd} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Add person"
              className="h-10 flex-1 rounded-lg border border-[rgba(23,22,20,0.14)] px-3 text-[13px] text-[#171614] placeholder:text-[#78716C] focus:border-[#1B49C8] focus:outline-none sm:h-9"
            />
            <button
              type="submit"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#171614] px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#2E2C28] sm:h-9"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Add
            </button>
          </form>

          <div className="mt-4 divide-y divide-[rgba(23,22,20,0.08)] border-t border-[rgba(23,22,20,0.08)] text-[13px]">
            {split.balances.map((b) => (
              <div
                key={b.member}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <span className="font-medium text-[#171614]">{b.member}</span>
                  <span className="ml-2 font-mono text-[12px] tabular-nums text-[#78716C]">
                    paid {formatMoney(b.paid, split.currency)} / share{" "}
                    {formatMoney(b.share, split.currency)}
                  </span>
                </div>
                <span
                  className={`font-mono font-medium tabular-nums ${
                    b.net > 0
                      ? "text-[#15803D]"
                      : b.net < 0
                        ? "text-[#DC2626]"
                        : "text-[#78716C]"
                  }`}
                >
                  {b.net > 0 ? "+" : ""}
                  {formatMoney(b.net, split.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Settlement Transfers */}
        <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-5 shadow-[0_1px_2px_rgba(23,22,20,0.04)] lg:col-span-5">
          <h3 className="text-[15px] font-medium text-[#171614]">
            Who owes whom
          </h3>
          <p className="mt-0.5 text-[12px] text-[#57534E]">
            Minimum transfers across{" "}
            <span className="font-mono font-medium tabular-nums text-[#171614]">
              {formatMoney(split.totalShared, split.currency)}
            </span>
          </p>

          {split.transfers.length === 0 ? (
            <div className="mt-5 rounded-lg border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] p-4 text-center text-[13px] text-[#57534E]">
              All balances are settled
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {split.transfers.map((t, i) => (
                <div
                  key={`${t.from}-${t.to}-${i}`}
                  className="flex items-center justify-between rounded-lg border border-[rgba(23,22,20,0.09)] bg-[#FAF9F6] px-3.5 py-3 text-[13px]"
                >
                  <div className="flex items-center gap-2 font-medium text-[#171614]">
                    <span>{t.from}</span>
                    <ArrowRight
                      className="h-4 w-4 text-[#78716C]"
                      strokeWidth={1.5}
                    />
                    <span>{t.to}</span>
                  </div>
                  <span className="font-mono font-medium tabular-nums text-[#15803D]">
                    {formatMoney(t.amount, split.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Per-Receipt Assignment */}
      <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
        <div className="border-b border-[rgba(23,22,20,0.08)] px-5 py-4">
          <h3 className="text-[15px] font-medium text-[#171614]">
            Receipt assignment
          </h3>
          <p className="mt-0.5 text-[12px] text-[#57534E]">
            Choose who paid each receipt and who splits it
          </p>
        </div>

        {includedReceipts.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[#57534E]">
            No included receipts with converted totals yet
          </div>
        ) : (
          <div className="divide-y divide-[rgba(23,22,20,0.08)]">
            {includedReceipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-3 px-5 py-3.5 text-[13px] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[12px] font-medium text-[#1B49C8]">
                    {r.id}
                  </span>{" "}
                  <span className="font-medium text-[#171614]">
                    {r.merchant || r.fileName}
                  </span>{" "}
                  <span className="font-mono tabular-nums text-[#57534E]">
                    {formatMoney(r.fx!.convertedTotal, split.currency)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-[12px] text-[#57534E]">
                    <span>Paid by</span>
                    <select
                      value={r.paidBy}
                      onChange={(e) =>
                        onUpdateReceiptSplit(r.id, { paidBy: e.target.value })
                      }
                      className="h-9 rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 text-[12px] text-[#171614] sm:h-8"
                    >
                      {members.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-wrap items-center gap-1.5">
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
                          className={`h-8 rounded-md px-2.5 text-[12px] font-medium transition-colors duration-150 ${
                            active
                              ? "bg-[#171614] text-white"
                              : "border border-[rgba(23,22,20,0.1)] bg-[#F6F5F2] text-[#57534E] hover:text-[#171614]"
                          }`}
                        >
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
