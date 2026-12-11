"use client";

import { useState } from "react";
import {
  Check,
  EyeOff,
  FileSearch,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, Input, Select, TallyCard } from "@/components/ui/primitives";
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
      <Badge variant="brand" className="px-1.5 py-0 text-[10px]">
        <Check className="h-2.5 w-2.5" strokeWidth={2.2} />
        Edited
      </Badge>
    );
  }
  if (isMissing) {
    return (
      <Badge variant="danger" dot className="px-1.5 py-0 text-[10px]">
        Missing
      </Badge>
    );
  }
  const pct = Math.round(score * 100);
  const dot =
    score >= 0.85
      ? "bg-[#117A4B]"
      : score >= 0.65
        ? "bg-[#D97706]"
        : "bg-[#C82829]";
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-[#7C766E]">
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
      <TallyCard className="overflow-hidden">
        <div className="receipt-perforation w-full bg-white" />
        <div className="p-7 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] text-[#7C766E]">
            <FileSearch className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <p className="text-[14px] font-semibold text-[#141311]">
            Receipt proof sheet
          </p>
          <p className="mt-1 text-[12px] leading-5 text-[#524E48]">
            Select any receipt in the ledger to verify the original scan against extracted fields, line items, and historical FX.
          </p>
        </div>
      </TallyCard>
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
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <label className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[#524E48]">
        {label}
      </label>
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
    <TallyCard className="overflow-hidden">
      {/* Tallybook signature serrated receipt-paper top edge */}
      <div className="receipt-perforation w-full bg-white" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[rgba(20,19,17,0.08)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge variant="brand" className="font-mono font-semibold">
              {receipt.id}
            </Badge>
            <span className="truncate text-[14px] font-semibold text-[#141311]">
              {receipt.merchant || receipt.fileName}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-[10px] text-[#7C766E]">
            {receipt.extractionModel}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => setZoomed((z) => !z)}
          >
            {zoomed ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                Fit
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                Zoom
              </>
            )}
          </Button>

          {onCloseMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onCloseMobile}
              aria-label="Close inspector"
              className="h-7 w-7"
            >
              <X className="h-4 w-4" strokeWidth={1.65} />
            </Button>
          )}
        </div>
      </div>

      {/* Physical Receipt Scan Stage */}
      <div className="border-b border-[rgba(20,19,17,0.08)] bg-[#EAE7DF] p-3">
        <div
          className={`overflow-auto rounded-lg border border-[rgba(20,19,17,0.12)] bg-white shadow-[0_2px_8px_rgba(20,19,17,0.06)] ${
            zoomed ? "max-h-[420px]" : "max-h-[210px]"
          }`}
        >
          {receipt.previewDataUrl ? (
            <img
              src={receipt.previewDataUrl}
              alt={receipt.fileName}
              className={`mx-auto ${
                zoomed ? "w-full" : "max-h-[204px] object-contain"
              }`}
            />
          ) : (
            <div className="p-8 text-center text-[12px] text-[#7C766E]">
              No preview available
            </div>
          )}
        </div>
      </div>

      {/* Audit & Policy Flags */}
      {receipt.flags.length > 0 && (
        <div className="space-y-2 border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] p-3.5">
          {receipt.flags.map((flag) => {
            const isError = flag.severity === "error";
            return (
              <div
                key={flag.id}
                className={`rounded-lg border p-3 text-[12px] ${
                  isError
                    ? "border-[#C82829]/25 bg-[#FEF2F2] text-[#991B1B]"
                    : "border-[#B45309]/25 bg-[#FFFBEB] text-[#9A3412]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isError ? "bg-[#C82829]" : "bg-[#D97706]"
                    }`}
                  />
                  <span>{formatFlagLabel(flag.code)}</span>
                </div>
                <p className="mt-1 leading-5 opacity-95">{flag.message}</p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {flag.relatedReceiptId && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => onJumpToReceipt(flag.relatedReceiptId!)}
                    >
                      Open {flag.relatedReceiptId}
                    </Button>
                  )}
                  {(flag.code === "EXACT_DUPLICATE" ||
                    flag.code === "LIKELY_DUPLICATE") &&
                    !receipt.excluded && (
                      <Button
                        type="button"
                        variant="primary"
                        size="xs"
                        onClick={() =>
                          onUpdateField(receipt.id, { excluded: true })
                        }
                      >
                        Exclude duplicate
                      </Button>
                    )}
                  {flag.code === "TOTAL_MISMATCH" &&
                    lineMath &&
                    lineMath.expected > 0 && (
                      <Button
                        type="button"
                        variant="brand"
                        size="xs"
                        onClick={() =>
                          onUpdateField(
                            receipt.id,
                            { total: lineMath.expected },
                            "total",
                            true
                          )
                        }
                      >
                        Use line sum{" "}
                        {formatMoney(lineMath.expected, receipt.currency)}
                      </Button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Origin UI Inspired Form Fields */}
      <div className="space-y-3.5 p-4">
        <div>
          {fieldLabel("Merchant", "merchant", !receipt.merchant)}
          <Input
            type="text"
            value={receipt.merchant ?? ""}
            placeholder="Merchant name"
            invalid={!receipt.merchant}
            onChange={(e) =>
              onUpdateField(
                receipt.id,
                { merchant: e.target.value || null, isReadable: true },
                "merchant",
                false
              )
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            {fieldLabel("Date", "date", !receipt.date)}
            <Input
              type="date"
              mono
              value={receipt.date ?? ""}
              invalid={!receipt.date}
              onChange={(e) =>
                onUpdateField(
                  receipt.id,
                  { date: e.target.value || null },
                  "date",
                  true
                )
              }
            />
          </div>

          <div>
            {fieldLabel("Category", "category", !receipt.category)}
            <Select
              value={receipt.category ?? ""}
              invalid={!receipt.category}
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
            >
              <option value="">Select</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            {fieldLabel("Total", "total", receipt.total === null)}
            <Input
              type="number"
              step="any"
              mono
              value={receipt.total ?? ""}
              placeholder="0.00"
              invalid={receipt.total === null}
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
            />
          </div>

          <div>
            {fieldLabel("Currency", "currency", !receipt.currency)}
            <Input
              type="text"
              maxLength={3}
              mono
              value={receipt.currency ?? ""}
              placeholder="USD"
              invalid={!receipt.currency}
              className="uppercase"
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
            />
          </div>

          <div>
            {fieldLabel("Tax", "tax", false)}
            <Input
              type="number"
              step="any"
              mono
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
            />
          </div>
        </div>

        {/* Settlement FX Slip */}
        <div className="rounded-lg border border-[rgba(20,19,17,0.09)] border-l-[3px] border-l-[#0D5C46] bg-[#FAF8F4] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#524E48]">
              Settlement ({targetCurrency})
            </span>
            {isUpdatingFx && (
              <RefreshCw
                className="h-3.5 w-3.5 animate-spin text-[#0D5C46]"
                strokeWidth={1.75}
              />
            )}
          </div>
          {validFx ? (
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1.5">
              <span className="font-mono text-[18px] font-semibold tabular-nums text-[#141311]">
                {formatMoney(validFx.convertedTotal, targetCurrency)}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[#7C766E]">
                1 {validFx.from} = {validFx.rate.toFixed(4)} {validFx.to} ·{" "}
                {validFx.rateDate}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-[12px] text-[#7C766E]">
              {receipt.fxError ||
                "Enter total and 3-letter currency to fetch historical rate"}
            </p>
          )}
        </div>

        {/* Payer */}
        {members.length > 0 && (
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.03em] text-[#524E48]">
              Paid by
            </label>
            <Select
              value={receipt.paidBy}
              onChange={(e) =>
                onUpdateField(receipt.id, { paidBy: e.target.value })
              }
            >
              {members.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
        )}

        {/* Line Items */}
        <div className="border-t border-[rgba(20,19,17,0.08)] pt-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#141311]">
              Line items
              <Badge variant="mono">{receipt.lineItems.length}</Badge>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleAddLineItem}
              className="text-[#0D5C46] hover:bg-[#EBF6F2] hover:text-[#084736]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add line
            </Button>
          </div>

          {receipt.lineItems.length === 0 ? (
            <p className="text-[12px] text-[#7C766E]">
              No individual line items extracted
            </p>
          ) : (
            <div className="space-y-2">
              {receipt.lineItems.map((item, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    value={item.description}
                    onChange={(e) =>
                      handleLineItemChange(idx, { description: e.target.value })
                    }
                    className="h-8 text-[12px]"
                  />
                  <Input
                    type="number"
                    step="any"
                    mono
                    value={item.amount ?? ""}
                    onChange={(e) => {
                      const num =
                        e.target.value === "" ? null : Number(e.target.value);
                      handleLineItemChange(idx, {
                        amount:
                          num !== null && Number.isFinite(num) ? num : null,
                      });
                    }}
                    className="h-8 w-24 text-right text-[12px]"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveLineItem(idx)}
                    aria-label="Remove line item"
                    className="h-8 w-8 shrink-0 text-[#7C766E] hover:bg-[#FEF2F2] hover:text-[#C82829]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-dashed border-[rgba(20,19,17,0.12)] pt-2 text-[12px] text-[#524E48]">
                <span>Line items sum</span>
                <span className="font-mono font-semibold tabular-nums text-[#141311]">
                  {formatMoney(lineSum, receipt.currency)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Mobile quick actions */}
        {(onToggleExclude || onDelete) && (
          <div className="flex items-center gap-2 border-t border-[rgba(20,19,17,0.08)] pt-4 lg:hidden">
            {onToggleExclude && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => onToggleExclude(receipt.id)}
                className="flex-1"
              >
                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.65} />
                {receipt.excluded ? "Include in totals" : "Exclude receipt"}
              </Button>
            )}
            {onDelete && (
              <Button
                type="button"
                variant="danger"
                size="md"
                onClick={() => {
                  onDelete(receipt.id);
                  onCloseMobile?.();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                Delete
              </Button>
            )}
          </div>
        )}
      </div>
    </TallyCard>
  );
}
