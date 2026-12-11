"use client";

import { useState } from "react";
import { ArrowRight, Plus, Users, X } from "lucide-react";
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
      {/* Members & Settlement Summary */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E2E6EE] bg-white p-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#1E4FD8]" />
            <h3 className="text-sm font-semibold text-[#141923]">
              Team members
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-[#5A6475]">
            Add everyone sharing this trip or event budget.
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {members.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EE] bg-[#F7F8FA] px-2.5 py-1 text-xs font-medium text-[#141923]"
              >
                {m}
                {members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m)}
                    className="text-[#8A94A6] hover:text-[#B91C1C]"
                  >
                    <X className="h-3 w-3" />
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
              placeholder="Add person name…"
              className="flex-1 rounded-md border border-[#D4DAE5] px-2.5 py-1.5 text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md bg-[#141923] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A3241]"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>

          {/* Balances */}
          <div className="mt-4 divide-y divide-[#EDF0F5] border-t border-[#E2E6EE] text-xs">
            {split.balances.map((b) => (
              <div key={b.member} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-medium text-[#141923]">{b.member}</span>
                  <span className="ml-2 text-[11px] text-[#5A6475]">
                    paid {formatMoney(b.paid, split.currency)} / share{" "}
                    {formatMoney(b.share, split.currency)}
                  </span>
                </div>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    b.net > 0
                      ? "text-[#15803D]"
                      : b.net < 0
                        ? "text-[#B91C1C]"
                        : "text-[#5A6475]"
                  }`}
                >
                  {b.net > 0 ? "+" : ""}
                  {formatMoney(b.net, split.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Who Owes Whom */}
        <div className="rounded-xl border border-[#E2E6EE] bg-white p-4">
          <h3 className="text-sm font-semibold text-[#141923]">
            Who owes whom
          </h3>
          <p className="mt-0.5 text-xs text-[#5A6475]">
            Minimum transfers required to settle{" "}
            <span className="font-mono font-medium text-[#141923]">
              {formatMoney(split.totalShared, split.currency)}
            </span>{" "}
            in {split.currency}.
          </p>

          {split.transfers.length === 0 ? (
            <div className="mt-6 rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] p-4 text-center text-xs text-[#5A6475]">
              All balances are settled. Assign payers below to calculate reimbursements.
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {split.transfers.map((t, i) => (
                <div
                  key={`${t.from}-${t.to}-${i}`}
                  className="flex items-center justify-between rounded-lg border border-[#DCFCE7] bg-[#F0FDF4] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2 font-medium text-[#141923]">
                    <span>{t.from}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{t.to}</span>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#15803D]">
                    {formatMoney(t.amount, split.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Per-Receipt Split Assignment */}
      <div className="rounded-xl border border-[#E2E6EE] bg-white">
        <div className="border-b border-[#E2E6EE] px-4 py-3">
          <h3 className="text-sm font-semibold text-[#141923]">
            Receipt cost assignment
          </h3>
          <p className="text-xs text-[#5A6475]">
            Pick who paid each receipt and who splits it.
          </p>
        </div>

        {includedReceipts.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5A6475]">
            No included receipts with converted totals yet.
          </div>
        ) : (
          <div className="divide-y divide-[#EDF0F5]">
            {includedReceipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-mono font-medium text-[#1E4FD8]">
                    {r.id}
                  </span>{" "}
                  <span className="font-medium text-[#141923]">
                    {r.merchant || r.fileName}
                  </span>{" "}
                  <span className="font-mono tabular-nums text-[#5A6475]">
                    ({formatMoney(r.fx!.convertedTotal, split.currency)})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5A6475]">
                    Paid by
                    <select
                      value={r.paidBy}
                      onChange={(e) =>
                        onUpdateReceiptSplit(r.id, { paidBy: e.target.value })
                      }
                      className="rounded border border-[#D4DAE5] bg-white px-2 py-1 text-xs text-[#141923]"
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
                          className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                            active
                              ? "bg-[#1E4FD8] text-white"
                              : "border border-[#E2E6EE] bg-[#F7F8FA] text-[#5A6475]"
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
