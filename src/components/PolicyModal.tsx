"use client";

import { useEffect } from "react";
import { KeyRound, X } from "lucide-react";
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
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#171614]/35 p-0 sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-in w-full max-w-md rounded-t-2xl border border-[rgba(23,22,20,0.12)] bg-white shadow-[0_12px_32px_rgba(23,22,20,0.12)] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-[rgba(23,22,20,0.08)] px-5 py-4">
          <h2 className="text-[15px] font-medium text-[#171614]">
            Spending policy and API key
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close policy dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#F6F5F2] hover:text-[#171614]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-5 text-[13px]">
          <label className="flex items-center justify-between gap-4 rounded-lg border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] px-3.5 py-3">
            <div>
              <div className="font-medium text-[#171614]">
                Enable policy checks
              </div>
              <div className="text-[12px] text-[#57534E]">
                Flag receipts that break your rules
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.enabled}
              onChange={(e) =>
                onChangePolicy({ ...policy, enabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#1B49C8]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#57534E]">
                Max per meal ({targetCurrency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={policy.maxMealAmount ?? ""}
                placeholder="No limit"
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxMealAmount: parseNonNegative(e.target.value),
                  })
                }
                className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] px-3 font-mono text-[13px] text-[#171614] focus:border-[#1B49C8] focus:outline-none sm:h-9"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#57534E]">
                Max per receipt ({targetCurrency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={policy.maxReceiptAmount ?? ""}
                placeholder="No limit"
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxReceiptAmount: parseNonNegative(e.target.value),
                  })
                }
                className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] px-3 font-mono text-[13px] text-[#171614] focus:border-[#1B49C8] focus:outline-none sm:h-9"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium text-[#171614]">
                Flag alcohol line items
              </div>
              <div className="text-[12px] text-[#57534E]">
                Checks English, Japanese, German, and Indonesian keywords
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.blockAlcohol}
              onChange={(e) =>
                onChangePolicy({ ...policy, blockAlcohol: e.target.checked })
              }
              className="h-4 w-4 accent-[#1B49C8]"
            />
          </label>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#57534E]">
              Require tax line above ({targetCurrency})
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={policy.requireTaxAbove ?? ""}
              placeholder="Optional"
              onChange={(e) =>
                onChangePolicy({
                  ...policy,
                  requireTaxAbove: parseNonNegative(e.target.value),
                })
              }
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] px-3 font-mono text-[13px] text-[#171614] focus:border-[#1B49C8] focus:outline-none sm:h-9"
            />
          </div>

          <div className="border-t border-[rgba(23,22,20,0.08)] pt-4">
            <div className="mb-1 flex items-center gap-2 font-medium text-[#171614]">
              <KeyRound className="h-4 w-4 text-[#57534E]" strokeWidth={1.5} />
              OpenRouter key override
            </div>
            <p className="mb-2 text-[12px] text-[#57534E]">
              Optional. Kept in memory for this session only and never stored
            </p>
            <input
              type="password"
              value={byokKey}
              onChange={(e) => onChangeByokKey(e.target.value)}
              placeholder="sk-or-v1-..."
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] px-3 font-mono text-[13px] text-[#171614] focus:border-[#1B49C8] focus:outline-none sm:h-9"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-[rgba(23,22,20,0.08)] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-[#171614] px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#2E2C28]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
