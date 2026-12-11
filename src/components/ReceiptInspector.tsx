"use client";

import { useState } from "react";
import {
  Check,
  EyeOff,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { computeExpectedLineTotal } from "@/lib/audit";
import { formatMoney } from "@/lib/fx";
import { formatFlagLabel } from "@/lib/labels";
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
  onToggleExclude?: (id: string) => void;
  onDelete?: (id: string) => void;
  onCloseMobile?: () => void;
}

function ConfidenceMeta({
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
      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1B49C8]">
        <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
        Edited
      </span>
    );
  }
  if (isMissing) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#DC2626]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
        Missing
      </span>
    );
  }
  const pct = Math.round(score * 100);
  const dot =
    score >= 0.85
      ? "bg-[#15803D]"
      : score >= 0.65
        ? "bg-[#B45309]"
        : "bg-[#DC2626]";
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums text-[#78716C]">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {pct}%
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
  onToggleExclude,
  onDelete,
  onCloseMobile,
}: ReceiptInspectorProps) {
  const [zoomed, setZoomed] = useState(false);

  if (!receipt) {
    return (
      <div className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-6 text-center shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
        <p className="text-[14px] font-medium text-[#171614]">
          Receipt inspector
        </p>
        <p className="mt-1 text-[13px] leading-5 text-[#57534E]">
          Select any receipt in the ledger to compare the scanned image against extracted figures and historical exchange rates
        </p>
      </div>
    );
  }

  const isEdited = (key: string) => receipt.userEditedFields.includes(key);
  const lineMath = computeExpectedLineTotal(receipt);
  const lineSum = receipt.lineItems.reduce(
    (s, item) => s + (typeof item.amount === "number" ? item.amount : 0),
    0
  );

  const handleLineItemChange = (idx: number, patch: Partial<LineItem>) => {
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
    <div className="mb-1.5 flex items-center justify-between">
      <label className="text-[12px] font-medium text-[#57534E]">{label}</label>
      <ConfidenceMeta
        score={receipt.confidence[key]}
        isEdited={isEdited(key)}
        isMissing={isMissing}
      />
    </div>
  );

  const validFx =
    receipt.fx &&
    receipt.fx.to.toUpperCase() === targetCurrency.toUpperCase()
      ? receipt.fx
      : null;

  return (
    <div className="overflow-hidden rounded-xl border border-[rgba(23,22,20,0.1)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.05)]">
      {/* Signature subtle perforated receipt edge */}
      <div className="receipt-edge h-1.5 w-full bg-white" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[rgba(23,22,20,0.08)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[#171614]">
              {receipt.id}
            </span>
            <span className="truncate text-[14px] font-medium text-[#171614]">
              {receipt.merchant || receipt.fileName}
            </span>
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] text-[#78716C]">
            {receipt.extractionModel}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[rgba(23,22,20,0.1)] px-2.5 text-[12px] font-medium text-[#57534E] transition-colors duration-150 hover:bg-[#F6F5F2] hover:text-[#171614]"
          >
            {zoomed ? (
              <>
                <Minimize2 className="h-4 w-4" strokeWidth={1.5} />
                Fit
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" strokeWidth={1.5} />
                Zoom
              </>
            )}
          </button>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close inspector"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[rgba(23,22,20,0.1)] text-[#57534E] hover:bg-[#F6F5F2] hover:text-[#171614]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Physical Receipt Preview */}
      <div className="border-b border-[rgba(23,22,20,0.08)] bg-[#EFECE6] p-3">
        <div
          className={`overflow-auto rounded-lg border border-[rgba(23,22,20,0.1)] bg-white ${
            zoomed ? "max-h-[420px]" : "max-h-[220px]"
          }`}
        >
          {receipt.previewDataUrl ? (
            <img
              src={receipt.previewDataUrl}
              alt={receipt.fileName}
              className={`mx-auto ${
                zoomed ? "w-full" : "max-h-[212px] object-contain"
              }`}
            />
          ) : (
            <div className="p-8 text-center text-[13px] text-[#78716C]">
              No preview available
            </div>
          )}
        </div>
      </div>

      {/* Audit & Policy Flags */}
      {receipt.flags.length > 0 && (
        <div className="space-y-2 border-b border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] p-4">
          {receipt.flags.map((flag) => {
            const isError = flag.severity === "error";
            return (
              <div
                key={flag.id}
                className={`rounded-lg border p-3 text-[12px] ${
                  isError
                    ? "border-[#DC2626]/20 bg-[#FEF2F2] text-[#991B1B]"
                    : "border-[#B45309]/20 bg-[#FFFBEB] text-[#92400E]"
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isError ? "bg-[#DC2626]" : "bg-[#B45309]"
                    }`}
                  />
                  <span>{formatFlagLabel(flag.code)}</span>
                </div>
                <p className="mt-1 leading-5">{flag.message}</p>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {flag.relatedReceiptId && (
                    <button
                      type="button"
                      onClick={() => onJumpToReceipt(flag.relatedReceiptId!)}
                      className="h-7 rounded-md border border-current/25 bg-white px-2.5 text-[12px] font-medium transition-colors duration-150 hover:bg-white/80"
                    >
                      Open {flag.relatedReceiptId}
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
                        className="h-7 rounded-md bg-[#171614] px-2.5 text-[12px] font-medium text-white transition-colors duration-150 hover:bg-[#2E2C28]"
                      >
                        Exclude duplicate
                      </button>
                    )}
                  {flag.code === "TOTAL_MISMATCH" && lineMath && lineMath.expected > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateField(
                          receipt.id,
                          { total: lineMath.expected },
                          "total",
                          true
                        )
                      }
                      className="h-7 rounded-md bg-[#171614] px-2.5 text-[12px] font-medium text-white transition-colors duration-150 hover:bg-[#2E2C28]"
                    >
                      Use line sum {formatMoney(lineMath.expected, receipt.currency)}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Editable Fields */}
      <div className="space-y-4 p-4">
        <div>
          {fieldLabel("Merchant", "merchant", !receipt.merchant)}
          <input
            type="text"
            value={receipt.merchant ?? ""}
            placeholder="Merchant name"
            onChange={(e) =>
              onUpdateField(
                receipt.id,
                { merchant: e.target.value || null, isReadable: true },
                "merchant",
                false
              )
            }
            className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-3 text-[16px] text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9 sm:text-[13px]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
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
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 font-mono text-[13px] text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9"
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
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 text-[13px] text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9"
            >
              <option value="">Select category</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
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
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 font-mono text-[13px] tabular-nums text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9"
            />
          </div>

          <div>
            {fieldLabel("Currency", "currency", !receipt.currency)}
            <input
              type="text"
              maxLength={3}
              value={receipt.currency ?? ""}
              placeholder="USD"
              onChange={(e) => {
                const code = e.target.value
                  .replace(/[^A-Za-z]/g, "")
                  .toUpperCase();
                onUpdateField(
                  receipt.id,
                  { currency: code || null },
                  "currency",
                  code.length === 3
                );
              }}
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 font-mono text-[13px] uppercase text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9"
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
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-2.5 font-mono text-[13px] tabular-nums text-[#171614] transition-colors duration-150 focus:border-[#1B49C8] focus:outline-none sm:h-9"
            />
          </div>
        </div>

        {/* Historical FX Conversion Box */}
        <div className="rounded-lg border border-[rgba(23,22,20,0.08)] bg-[#F6F5F2] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-[#57534E]">
              Converted ({targetCurrency})
            </span>
            {isUpdatingFx && (
              <RefreshCw
                className="h-4 w-4 animate-spin text-[#1B49C8]"
                strokeWidth={1.5}
              />
            )}
          </div>
          {validFx ? (
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-[18px] font-medium tabular-nums text-[#171614]">
                {formatMoney(validFx.convertedTotal, targetCurrency)}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#78716C]">
                1 {validFx.from} = {validFx.rate.toFixed(5)} {validFx.to} (
                {validFx.rateDate}, {validFx.source})
              </span>
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-[#78716C]">
              {receipt.fxError ||
                "Enter total and 3-letter currency to fetch historical rate"}
            </p>
          )}
        </div>

        {/* Payer */}
        {members.length > 0 && (
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#57534E]">
              Paid by
            </label>
            <select
              value={receipt.paidBy}
              onChange={(e) =>
                onUpdateField(receipt.id, { paidBy: e.target.value })
              }
              className="h-10 w-full rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-3 text-[13px] text-[#171614] focus:border-[#1B49C8] focus:outline-none sm:h-9"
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
        <div className="border-t border-[rgba(23,22,20,0.08)] pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#171614]">
              Line items{" "}
              <span className="font-mono text-[12px] text-[#78716C]">
                {receipt.lineItems.length}
              </span>
            </span>
            <button
              type="button"
              onClick={handleAddLineItem}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1B49C8] hover:underline"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Add line
            </button>
          </div>

          {receipt.lineItems.length === 0 ? (
            <p className="text-[12px] text-[#78716C]">
              No individual line items extracted
            </p>
          ) : (
            <div className="space-y-2">
              {receipt.lineItems.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) =>
                      handleLineItemChange(idx, { description: e.target.value })
                    }
                    className="h-9 min-w-0 flex-1 rounded-lg border border-[rgba(23,22,20,0.12)] px-2.5 text-[12px] text-[#171614] focus:border-[#1B49C8] focus:outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    value={item.amount ?? ""}
                    onChange={(e) => {
                      const num =
                        e.target.value === "" ? null : Number(e.target.value);
                      handleLineItemChange(idx, {
                        amount:
                          num !== null && Number.isFinite(num) ? num : null,
                      });
                    }}
                    className="h-9 w-24 rounded-lg border border-[rgba(23,22,20,0.12)] px-2.5 text-right font-mono text-[12px] tabular-nums text-[#171614] focus:border-[#1B49C8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveLineItem(idx)}
                    aria-label="Remove line item"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2 text-[12px] text-[#57534E]">
                <span>Line items sum</span>
                <span className="font-mono font-medium tabular-nums text-[#171614]">
                  {formatMoney(lineSum, receipt.currency)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Mobile quick actions inside drawer */}
        {(onToggleExclude || onDelete) && (
          <div className="flex items-center gap-2 border-t border-[rgba(23,22,20,0.08)] pt-4 lg:hidden">
            {onToggleExclude && (
              <button
                type="button"
                onClick={() => onToggleExclude(receipt.id)}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-[rgba(23,22,20,0.14)] bg-[#F6F5F2] text-[13px] font-medium text-[#171614]"
              >
                <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                {receipt.excluded ? "Include in totals" : "Exclude receipt"}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(receipt.id);
                  onCloseMobile?.();
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] px-4 text-[13px] font-medium text-[#DC2626]"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
