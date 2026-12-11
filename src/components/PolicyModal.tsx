"use client";

import { useEffect } from "react";
import { KeyRound, ShieldCheck, X } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";
import type { SpendingPolicy } from "@/lib/types";

interface PolicyModalProps {
  open: boolean;
  targetCurrency: string;
  policy: SpendingPolicy;
  byokKey: string;
  onChangePolicy: (next: SpendingPolicy) => void;
  onChangeByokKey: (key: string) => void;
  onClose: () => void;
}

function parseNonNegative(raw: string): number | null {
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function PolicyModal({
  open,
  targetCurrency,
  policy,
  byokKey,
  onChangePolicy,
  onChangeByokKey,
  onClose,
}: PolicyModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spending policy and API key"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#141311]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-in w-full max-w-md overflow-hidden rounded-t-2xl border border-[rgba(20,19,17,0.14)] bg-white shadow-[0_20px_48px_rgba(20,19,17,0.2)] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Spending policy &amp; API key
              </h2>
              <p className="text-[11px] text-[#7C766E]">
                Deterministic rules applied to every receipt in {targetCurrency}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close policy dialog"
            className="h-8 w-8"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </Button>
        </div>

        <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-5 text-[13px]">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] px-3.5 py-3">
            <div>
              <div className="font-medium text-[#141311]">
                Enable policy checks
              </div>
              <div className="text-[12px] text-[#524E48]">
                Flag receipts that exceed spending limits or restricted items
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.enabled}
              onChange={(e) =>
                onChangePolicy({ ...policy, enabled: e.target.checked })
              }
              className="h-4 w-4 rounded accent-[#0D5C46]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#524E48]">
                Max per meal
              </label>
              <Input
                type="number"
                min="0"
                step="any"
                mono
                value={policy.maxMealAmount ?? ""}
                placeholder="No limit"
                trailingAddon={
                  <span className="font-mono text-[11px]">{targetCurrency}</span>
                }
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxMealAmount: parseNonNegative(e.target.value),
                  })
                }
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#524E48]">
                Max per receipt
              </label>
              <Input
                type="number"
                min="0"
                step="any"
                mono
                value={policy.maxReceiptAmount ?? ""}
                placeholder="No limit"
                trailingAddon={
                  <span className="font-mono text-[11px]">{targetCurrency}</span>
                }
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxReceiptAmount: parseNonNegative(e.target.value),
                  })
                }
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[rgba(20,19,17,0.08)] px-3.5 py-2.5">
            <div>
              <div className="font-medium text-[#141311]">
                Flag alcohol line items
              </div>
              <div className="text-[12px] text-[#524E48]">
                Checks English, Japanese, German, and Indonesian keywords
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.blockAlcohol}
              onChange={(e) =>
                onChangePolicy({ ...policy, blockAlcohol: e.target.checked })
              }
              className="h-4 w-4 rounded accent-[#0D5C46]"
            />
          </label>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#524E48]">
              Require tax line above
            </label>
            <Input
              type="number"
              min="0"
              step="any"
              mono
              value={policy.requireTaxAbove ?? ""}
              placeholder="Optional"
              trailingAddon={
                <span className="font-mono text-[11px]">{targetCurrency}</span>
              }
              onChange={(e) =>
                onChangePolicy({
                  ...policy,
                  requireTaxAbove: parseNonNegative(e.target.value),
                })
              }
            />
          </div>

          <div className="border-t border-[rgba(20,19,17,0.08)] pt-4">
            <div className="mb-1 flex items-center gap-2 font-medium text-[#141311]">
              <KeyRound className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.75} />
              OpenRouter key override
            </div>
            <p className="mb-2 text-[12px] text-[#524E48]">
              Optional. Kept in memory for this session only and never persisted
            </p>
            <Input
              type="password"
              mono
              value={byokKey}
              onChange={(e) => onChangeByokKey(e.target.value)}
              placeholder="sk-or-v1-..."
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" variant="primary" size="md" onClick={onClose}>
            Save &amp; close
          </Button>
        </div>
      </div>
    </div>
  );
}
