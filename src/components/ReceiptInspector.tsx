"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { formatMoney } from "@/lib/fx";
import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type FieldConfidence,
  type LineItem,
  type ReceiptRecord,
} from "@/lib/types";

interface ReceiptInspectorProps {
  receipt: ReceiptRecord | null;
  targetCurrency: string;
  members: string[];
  isUpdatingFx: boolean;
  onUpdateField: (
    receiptId: string,
    patch: Partial<ReceiptRecord>,
    editedField?: string,
    needsFxRefresh?: boolean
  ) => void;
  onJumpToReceipt: (id: string) => void;
}

function ConfidenceBadge({
  score,
  isEdited,
  isMissing,
}: {
  score: number;
  isEdited: boolean;
  isMissing: boolean;
}) {
  if (isEdited) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded bg-[#1E4FD8]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#1E4FD8]">
        <Check className="h-2.5 w-2.5" /> Verified
      </span>
    );
  }
  if (isMissing) {
    return (
      <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-medium text-[#B91C1C]">
        Missing
      </span>
    );
  }
  const pct = Math.round(score * 100);
  if (score >= 0.85) {
    return (
      <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#15803D]">
        {pct}%
      </span>
    );
  }
  if (score >= 0.65) {
    return (
      <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#B45309]">
        {pct}%
      </span>
    );
  }
  return (
    <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#B91C1C]">
      Low {pct}%
    </span>
  );
}

export function ReceiptInspector({
  receipt,
  targetCurrency,
  members,
  isUpdatingFx,
  onUpdateField,
  onJumpToReceipt,
}: ReceiptInspectorProps) {
  const [zoomed, setZoomed] = useState(false);

  if (!receipt) {
    return (
      <div className="rounded-xl border border-[#E2E6EE] bg-white p-6 text-center">
        <p className="text-sm font-medium text-[#141923]">Receipt inspector</p>
        <p className="mt-1 text-xs text-[#5A6475]">
          Select any receipt in the ledger to inspect its original image, verify field confidence scores, and edit values inline.
        </p>
      </div>
    );
  }

  const isEdited = (key: string) => receipt.userEditedFields.includes(key);

  const lineSum = receipt.lineItems.reduce(
    (s, item) => s + (typeof item.amount === "number" ? item.amount : 0),
    0
  );

  const handleLineItemChange = (
    idx: number,
    patch: Partial<LineItem>
  ) => {
    const next = receipt.lineItems.map((item, i) =>
      i === idx ? { ...item, ...patch } : item
    );
    onUpdateField(receipt.id, { lineItems: next }, "lineItems", false);
  };

  const handleAddLineItem = () => {
    onUpdateField(
      receipt.id,
      {
        lineItems: [
          ...receipt.lineItems,
          { description: "New item", quantity: 1, amount: 0 },
        ],
      },
      "lineItems",
      false
    );
  };

  const handleRemoveLineItem = (idx: number) => {
    onUpdateField(
      receipt.id,
      { lineItems: receipt.lineItems.filter((_, i) => i !== idx) },
      "lineItems",
      false
    );
  };

  const fieldLabel = (
    label: string,
    key: keyof FieldConfidence,
    isMissing: boolean
  ) => (
    <div className="mb-1 flex items-center justify-between">
      <label className="text-[11px] font-medium text-[#5A6475]">{label}</label>
      <ConfidenceBadge
        score={receipt.confidence[key]}
        isEdited={isEdited(key)}
        isMissing={isMissing}
      />
    </div>
  );

  return (
    <div className="rounded-xl border border-[#E2E6EE] bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E2E6EE] px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[#1E4FD8]">
              {receipt.id}
            </span>
            <span className="truncate max-w-[200px] text-xs font-semibold text-[#141923]">
              {receipt.merchant || receipt.fileName}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#5A6475]">
            Extracted via{" "}
            <span className="font-mono text-[10px]">
              {receipt.extractionModel}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setZoomed((z) => !z)}
          className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EE] px-2 py-1 text-[11px] text-[#5A6475] hover:bg-[#F7F8FA] hover:text-[#141923]"
        >
          {zoomed ? (
            <>
              <Minimize2 className="h-3 w-3" /> Fit
            </>
          ) : (
            <>
              <Maximize2 className="h-3 w-3" /> Zoom
            </>
          )}
        </button>
      </div>

      {/* Receipt Preview */}
      <div className="border-b border-[#E2E6EE] bg-[#F2F4F8] p-3">
        <div
          className={`overflow-auto rounded-lg border border-[#DCE1EC] bg-white ${
            zoomed ? "max-h-[440px]" : "max-h-[210px]"
          }`}
        >
          {receipt.previewDataUrl ? (
            <img
              src={receipt.previewDataUrl}
              alt={receipt.fileName}
              className={`mx-auto ${zoomed ? "w-full" : "max-h-[205px] object-contain"}`}
            />
          ) : (
            <div className="p-8 text-center text-xs text-[#8A94A6]">
              No preview available
            </div>
          )}
        </div>
      </div>

      {/* Audit & Policy Flags */}
      {receipt.flags.length > 0 && (
        <div className="space-y-2 border-b border-[#E2E6EE] bg-[#FFFBEB] px-4 py-3">
          {receipt.flags.map((flag) => (
            <div
              key={flag.id}
              className={`rounded-lg border p-2.5 text-xs ${
                flag.severity === "error"
                  ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                  : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]"
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {flag.code.replace(/_/g, " ")}
                  </div>
                  <p className="mt-0.5 leading-snug">{flag.message}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {flag.relatedReceiptId && (
                      <button
                        type="button"
                        onClick={() => onJumpToReceipt(flag.relatedReceiptId!)}
                        className="rounded border border-current/25 bg-white/80 px-2 py-0.5 text-[11px] font-medium hover:bg-white"
                      >
                        View {flag.relatedReceiptId}
                      </button>
                    )}
                    {(flag.code === "EXACT_DUPLICATE" ||
                      flag.code === "LIKELY_DUPLICATE") &&
                      !receipt.excluded && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateField(receipt.id, { excluded: true })
                          }
                          className="rounded bg-[#991B1B] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#7F1D1D]"
                        >
                          Exclude duplicate
                        </button>
                      )}
                    {flag.code === "TOTAL_MISMATCH" && lineSum > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const fixedTotal =
                            receipt.tax !== null
                              ? Math.round((lineSum + receipt.tax) * 100) / 100
                              : Math.round(lineSum * 100) / 100;
                          onUpdateField(
                            receipt.id,
                            { total: fixedTotal },
                            "total",
                            true
                          );
                        }}
                        className="rounded bg-[#141923] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#2A3241]"
                      >
                        Set total to{" "}
                        {formatMoney(
                          receipt.tax !== null ? lineSum + receipt.tax : lineSum,
                          receipt.currency
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Editable Fields */}
      <div className="space-y-3 p-4 text-xs">
        <div>
          {fieldLabel("Merchant", "merchant", !receipt.merchant)}
          <input
            type="text"
            value={receipt.merchant ?? ""}
            placeholder="Enter merchant name"
            onChange={(e) =>
              onUpdateField(
                receipt.id,
                { merchant: e.target.value || null, isReadable: true },
                "merchant",
                false
              )
            }
            className="w-full rounded-md border border-[#D4DAE5] px-2.5 py-1.5 text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            {fieldLabel("Receipt date", "date", !receipt.date)}
            <input
              type="date"
              value={receipt.date ?? ""}
              onChange={(e) =>
                onUpdateField(
                  receipt.id,
                  { date: e.target.value || null },
                  "date",
                  true
                )
              }
              className="w-full rounded-md border border-[#D4DAE5] px-2 py-1.5 font-mono text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>

          <div>
            {fieldLabel("Category", "category", !receipt.category)}
            <select
              value={receipt.category ?? ""}
              onChange={(e) =>
                onUpdateField(
                  receipt.id,
                  {
                    category: (e.target.value || null) as ExpenseCategory | null,
                  },
                  "category",
                  false
                )
              }
              className="w-full rounded-md border border-[#D4DAE5] bg-white px-2 py-1.5 text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            >
              <option value="">Select category…</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            {fieldLabel("Total", "total", receipt.total === null)}
            <input
              type="number"
              step="any"
              value={receipt.total ?? ""}
              placeholder="0.00"
              onChange={(e) => {
                const v = e.target.value === "" ? null : Number(e.target.value);
                onUpdateField(
                  receipt.id,
                  {
                    total: v !== null && Number.isFinite(v) ? v : null,
                    isReadable: true,
                  },
                  "total",
                  true
                );
              }}
              className="w-full rounded-md border border-[#D4DAE5] px-2 py-1.5 font-mono text-xs tabular-nums text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>

          <div>
            {fieldLabel("Currency", "currency", !receipt.currency)}
            <input
              type="text"
              maxLength={3}
              value={receipt.currency ?? ""}
              placeholder="USD"
              onChange={(e) =>
                onUpdateField(
                  receipt.id,
                  { currency: e.target.value.toUpperCase() || null },
                  "currency",
                  true
                )
              }
              className="w-full rounded-md border border-[#D4DAE5] px-2 py-1.5 font-mono text-xs uppercase text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>

          <div>
            {fieldLabel("Tax", "tax", false)}
            <input
              type="number"
              step="any"
              value={receipt.tax ?? ""}
              placeholder="None"
              onChange={(e) => {
                const v = e.target.value === "" ? null : Number(e.target.value);
                onUpdateField(
                  receipt.id,
                  { tax: v !== null && Number.isFinite(v) ? v : null },
                  "tax",
                  true
                );
              }}
              className="w-full rounded-md border border-[#D4DAE5] px-2 py-1.5 font-mono text-xs tabular-nums text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            />
          </div>
        </div>

        {/* FX Conversion Proof Box */}
        <div className="rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#5A6475]">
              Historical conversion ({targetCurrency})
            </span>
            {isUpdatingFx && (
              <RefreshCw className="h-3 w-3 animate-spin text-[#1E4FD8]" />
            )}
          </div>
          {receipt.fx ? (
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono text-base font-semibold tabular-nums text-[#141923]">
                {formatMoney(receipt.fx.convertedTotal, targetCurrency)}
              </span>
              <span className="font-mono text-[10px] text-[#5A6475]">
                1 {receipt.fx.from} = {receipt.fx.rate.toFixed(5)} {receipt.fx.to} ({receipt.fx.rateDate}, {receipt.fx.source})
              </span>
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-[#8A94A6]">
              {receipt.fxError || "Enter total and 3-letter currency code to compute historical rate."}
            </p>
          )}
        </div>

        {/* Payer for Split Costs */}
        {members.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#5A6475]">
              Paid by (for cost split)
            </label>
            <select
              value={receipt.paidBy}
              onChange={(e) =>
                onUpdateField(receipt.id, { paidBy: e.target.value })
              }
              className="w-full rounded-md border border-[#D4DAE5] bg-white px-2.5 py-1.5 text-xs text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
            >
              {members.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Line Items */}
        <div className="border-t border-[#E2E6EE] pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#141923]">
              Line items ({receipt.lineItems.length})
            </span>
            <button
              type="button"
              onClick={handleAddLineItem}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E4FD8] hover:underline"
            >
              <Plus className="h-3 w-3" /> Add line
            </button>
          </div>
          {receipt.lineItems.length === 0 ? (
            <p className="text-[11px] text-[#8A94A6]">
              No individual line items extracted.
            </p>
          ) : (
            <div className="space-y-1.5">
              {receipt.lineItems.map((item, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) =>
                      handleLineItemChange(idx, { description: e.target.value })
                    }
                    className="min-w-0 flex-1 rounded border border-[#E2E6EE] px-2 py-1 text-[11px] text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    value={item.amount ?? ""}
                    onChange={(e) =>
                      handleLineItemChange(idx, {
                        amount:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    className="w-20 rounded border border-[#E2E6EE] px-2 py-1 text-right font-mono text-[11px] tabular-nums text-[#141923] focus:border-[#1E4FD8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveLineItem(idx)}
                    className="rounded p-1 text-[#8A94A6] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between pt-1 text-[11px] text-[#5A6475]">
                <span>Sum of line items</span>
                <span className="font-mono font-medium tabular-nums text-[#141923]">
                  {formatMoney(lineSum, receipt.currency)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
