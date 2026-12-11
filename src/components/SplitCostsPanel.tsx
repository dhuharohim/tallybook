"use client";

import { useState } from "react";
import { ArrowRight, Plus, Users, X } from "lucide-react";
import {
  Badge,
  Button,
  Input,
  Select,
  TallyCard,
} from "@/components/ui/primitives";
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
        {/* Members & Net Balances */}
        <TallyCard variant="default" pattern="ledger-grid" spotlight className="p-5 lg:col-span-7">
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
        <TallyCard variant="default" pattern="concentric" spotlight className="p-5 lg:col-span-5">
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

      {/* Per-Receipt Split Assignment */}
      <TallyCard variant="default" pattern="diagonal-weave">
        <div className="border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-5 py-3.5">
          <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
            Receipt assignment
          </h3>
          <p className="mt-0.5 text-[12px] text-[#524E48]">
            Select who paid each receipt and who splits the bill
          </p>
        </div>

        {includedReceipts.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[#524E48]">
            No included receipts with converted totals yet
          </div>
        ) : (
          <div className="divide-y divide-[rgba(20,19,17,0.08)]">
            {includedReceipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-3 px-5 py-3.5 text-[13px] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#0D5C46]">
                      {r.id}
                    </span>
                    <span className="font-medium text-[#141311]">
                      {r.merchant || r.fileName}
                    </span>
                    <span className="font-mono text-[12px] tabular-nums text-[#524E48]">
                      {formatMoney(r.fx!.convertedTotal, split.currency)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="w-36">
                    <Select
                      prefixLabel="Paid"
                      value={r.paidBy}
                      onChange={(e) =>
                        onUpdateReceiptSplit(r.id, { paidBy: e.target.value })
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
                          className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium transition-colors duration-150 ${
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
            ))}
          </div>
        )}
      </TallyCard>
    </div>
  );
}
