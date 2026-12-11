"use client";

import { KeyRound, ShieldCheck, X } from "lucide-react";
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

export function PolicyModal({
  open,
  targetCurrency,
  policy,
  byokKey,
  onChangePolicy,
  onChangeByokKey,
  onClose,
}: PolicyModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141923]/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-xl border border-[#E2E6EE] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EE] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#1E4FD8]" />
            <h2 className="text-sm font-semibold text-[#141923]">
              Spending policy & API settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#5A6475] hover:bg-[#F7F8FA] hover:text-[#141923]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Enable Policy */}
          <label className="flex items-center justify-between rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] px-3 py-2.5">
            <div>
              <div className="font-medium text-[#141923]">
                Enable spending-policy checks
              </div>
              <div className="text-[11px] text-[#5A6475]">
                Automatically flag receipts violating company or club rules.
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.enabled}
              onChange={(e) =>
                onChangePolicy({ ...policy, enabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#1E4FD8]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-[#5A6475]">
                Max per meal ({targetCurrency})
              </label>
              <input
                type="number"
                step="any"
                value={policy.maxMealAmount ?? ""}
                placeholder="No limit"
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxMealAmount:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                className="w-full rounded-md border border-[#D4DAE5] px-2.5 py-1.5 font-mono text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-[#5A6475]">
                Max per receipt ({targetCurrency})
              </label>
              <input
                type="number"
                step="any"
                value={policy.maxReceiptAmount ?? ""}
                placeholder="No limit"
                onChange={(e) =>
                  onChangePolicy({
                    ...policy,
                    maxReceiptAmount:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                className="w-full rounded-md border border-[#D4DAE5] px-2.5 py-1.5 font-mono text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center justify-between">
            <div>
              <div className="font-medium text-[#141923]">
                Flag alcohol expenses
              </div>
              <div className="text-[11px] text-[#5A6475]">
                Checks line items and merchant names across English, Japanese, German, and Indonesian keywords.
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.blockAlcohol}
              onChange={(e) =>
                onChangePolicy({ ...policy, blockAlcohol: e.target.checked })
              }
              className="h-4 w-4 accent-[#1E4FD8]"
            />
          </label>

          <div>
            <label className="mb-1 block font-medium text-[#5A6475]">
              Require tax line above ({targetCurrency}, optional)
            </label>
            <input
              type="number"
              step="any"
              value={policy.requireTaxAbove ?? ""}
              placeholder="Optional threshold"
              onChange={(e) =>
                onChangePolicy({
                  ...policy,
                  requireTaxAbove:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
              className="w-full rounded-md border border-[#D4DAE5] px-2.5 py-1.5 font-mono text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>

          {/* Optional BYOK OpenRouter key */}
          <div className="border-t border-[#E2E6EE] pt-4">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-[#141923]">
              <KeyRound className="h-3.5 w-3.5 text-[#5A6475]" />
              Optional OpenRouter API key (session only)
            </div>
            <p className="mb-2 text-[11px] text-[#5A6475]">
              Leave blank to use the built-in server key. Kept in memory only and never saved to disk.
            </p>
            <input
              type="password"
              value={byokKey}
              onChange={(e) => onChangeByokKey(e.target.value)}
              placeholder="sk-or-v1-…"
              className="w-full rounded-md border border-[#D4DAE5] px-2.5 py-1.5 font-mono text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-[#E2E6EE] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#141923] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#2A3241]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
