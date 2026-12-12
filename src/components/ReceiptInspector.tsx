"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock,
  EyeOff,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { CurrencyPicker } from "@/components/ui/CurrencyPicker";
import {
  Badge,
  Button,
  Input,
  Select,
} from "@/components/ui/primitives";
import { computeExpectedLineTotal } from "@/lib/audit";
import { formatAuditTimestamp } from "@/lib/changelog";
import { formatFxRate, formatMoney } from "@/lib/fx";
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
  onSaveReceipt: (
    receiptId: string,
    patch: Partial<ReceiptRecord>,
    editedFields: string[],
    needsFxRefresh: boolean
  ) => void;
  onJumpToReceipt: (id: string) => void;
  onToggleExclude?: (id: string) => void;
  onDelete?: (id: string) => void;
  onClose?: () => void;
}

interface ReceiptDraft {
  merchant: string;
  date: string;
  category: string;
  total: string;
  currency: string;
  tax: string;
  paidBy: string;
  lineItems: LineItem[];
}

function buildDraft(r: ReceiptRecord): ReceiptDraft {
  return {
    merchant: r.merchant ?? "",
    date: r.date ?? "",
    category: r.category ?? "",
    total: r.total !== null ? String(r.total) : "",
    currency: r.currency ?? "",
    tax: r.tax !== null ? String(r.tax) : "",
    paidBy: r.paidBy,
    lineItems: r.lineItems.map((li) => ({ ...li })),
  };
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
  onSaveReceipt,
  onJumpToReceipt,
  onToggleExclude,
  onDelete,
  onClose,
}: ReceiptInspectorProps) {
  const [zoomed, setZoomed] = useState(false);
  const [draft, setDraft] = useState<ReceiptDraft | null>(
    receipt ? buildDraft(receipt) : null
  );
  const [savedFlash, setSavedFlash] = useState(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formId = useId();

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Sync draft when switching to a different receipt
  useEffect(() => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    if (receipt) {
      setDraft(buildDraft(receipt));
      setSavedFlash(false);
    } else {
      setDraft(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt?.id]);

  const isDirty = useMemo(() => {
    if (!receipt || !draft) return false;
    const orig = buildDraft(receipt);
    return (
      draft.merchant !== orig.merchant ||
      draft.date !== orig.date ||
      draft.category !== orig.category ||
      draft.total !== orig.total ||
      draft.currency !== orig.currency ||
      draft.tax !== orig.tax ||
      draft.paidBy !== orig.paidBy ||
      JSON.stringify(draft.lineItems) !== JSON.stringify(orig.lineItems)
    );
  }, [receipt, draft]);

  if (!receipt || !draft) return null;

  const isEdited = (key: string) => receipt.userEditedFields.includes(key);
  // Compute expected line sum from LIVE draft values so "Use line sum" reflects unsaved line-item edits
  const draftTotalNum =
    draft.total.trim() === ""
      ? null
      : Number.isFinite(Number(draft.total))
        ? Number(draft.total)
        : null;
  const draftTaxNum =
    draft.tax.trim() === ""
      ? null
      : Number.isFinite(Number(draft.tax))
        ? Number(draft.tax)
        : null;
  const lineMath = computeExpectedLineTotal({
    ...receipt,
    total: draftTotalNum,
    tax: draftTaxNum,
    currency: draft.currency.trim().toUpperCase() || receipt.currency,
    lineItems: draft.lineItems,
  });
  const lineSum = draft.lineItems.reduce(
    (s, item) => s + (typeof item.amount === "number" ? item.amount : 0),
    0
  );

  const handleLineItemChange = (idx: number, patch: Partial<LineItem>) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            lineItems: prev.lineItems.map((item, i) =>
              i === idx ? { ...item, ...patch } : item
            ),
          }
        : prev
    );
  };

  const handleAddLineItem = () => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            lineItems: [
              ...prev.lineItems,
              { description: "New item", quantity: 1, amount: 0 },
            ],
          }
        : prev
    );
  };

  const handleRemoveLineItem = (idx: number) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            lineItems: prev.lineItems.filter((_, i) => i !== idx),
          }
        : prev
    );
  };

  const handleSave = () => {
    const orig = buildDraft(receipt);
    const editedFields: string[] = [];

    const nextMerchant = draft.merchant.trim() || null;
    const nextDate = draft.date.trim() || null;
    const nextCategory = (draft.category || null) as ExpenseCategory | null;
    const parsedTotal = draft.total.trim() === "" ? null : Number(draft.total);
    const nextTotal =
      parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : null;
    const nextCurrency = draft.currency.trim().toUpperCase() || null;
    const parsedTax = draft.tax.trim() === "" ? null : Number(draft.tax);
    const nextTax =
      parsedTax !== null && Number.isFinite(parsedTax) ? parsedTax : null;

    if (draft.merchant !== orig.merchant) editedFields.push("merchant");
    if (draft.date !== orig.date) editedFields.push("date");
    if (draft.category !== orig.category) editedFields.push("category");
    if (draft.total !== orig.total) editedFields.push("total");
    if (draft.currency !== orig.currency) editedFields.push("currency");
    if (draft.tax !== orig.tax) editedFields.push("tax");
    if (JSON.stringify(draft.lineItems) !== JSON.stringify(orig.lineItems)) {
      editedFields.push("lineItems");
    }

    const needsFxRefresh =
      draft.date !== orig.date ||
      draft.total !== orig.total ||
      draft.currency !== orig.currency ||
      draft.tax !== orig.tax;

    onSaveReceipt(
      receipt.id,
      {
        merchant: nextMerchant,
        date: nextDate,
        category: nextCategory,
        total: nextTotal,
        currency: nextCurrency,
        tax: nextTax,
        paidBy: draft.paidBy,
        lineItems: draft.lineItems,
        isReadable:
          nextMerchant !== null && nextTotal !== null ? true : receipt.isReadable,
      },
      editedFields,
      needsFxRefresh
    );

    // Normalize draft to match persisted values so isDirty clears immediately after save
    setDraft({
      merchant: nextMerchant ?? "",
      date: nextDate ?? "",
      category: nextCategory ?? "",
      total: nextTotal !== null ? String(nextTotal) : "",
      currency: nextCurrency ?? "",
      tax: nextTax !== null ? String(nextTax) : "",
      paidBy: draft.paidBy,
      lineItems: draft.lineItems.map((li) => ({ ...li })),
    });

    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setSavedFlash(true);
    flashTimerRef.current = setTimeout(() => setSavedFlash(false), 1800);
  };

  const handleDiscard = () => {
    setDraft(buildDraft(receipt));
  };

  const fieldLabel = (
    label: string,
    key: keyof FieldConfidence,
    isMissing: boolean,
    htmlFor?: string
  ) => (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <label
        htmlFor={htmlFor}
        className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[#524E48]"
      >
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
    <div className="flex max-h-[90dvh] flex-col overflow-hidden rounded-t-2xl border border-[rgba(20,19,17,0.14)] bg-white shadow-[0_24px_60px_rgba(20,19,17,0.24)] lg:max-h-[86dvh] lg:rounded-2xl">
      {/* Tallybook signature serrated receipt-paper top edge */}
      <div className="receipt-perforation w-full shrink-0 bg-white" />

      {/* Modal / Drawer Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[rgba(20,19,17,0.08)] bg-gradient-to-r from-[#FAF8F3] to-[#F3EFE5] px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand" className="font-mono font-semibold">
              {receipt.id}
            </Badge>
            <span className="truncate text-[15px] font-semibold text-[#141311]">
              {draft.merchant || receipt.fileName}
            </span>
            {receipt.excluded && <Badge variant="neutral">Excluded</Badge>}
            {isDirty && (
              <Badge variant="warning" dot>
                Unsaved changes
              </Badge>
            )}
            {savedFlash && !isDirty && (
              <Badge variant="success" dot>
                Saved
              </Badge>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-[10px] text-[#7C766E]">
            {receipt.fileName} · {receipt.extractionModel}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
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

          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close receipt details"
              className="h-8 w-8"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </Button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-12 lg:divide-x lg:divide-[rgba(20,19,17,0.08)]">
        {/* Left Pane: Physical Receipt Scan + FX Slip + Flags */}
        <div className="flex flex-col bg-[#FAF8F4]/70 lg:col-span-5 lg:overflow-y-auto">
          <div className="border-b border-[rgba(20,19,17,0.08)] bg-[#EAE7DF] p-3.5">
            <div
              className={`overflow-auto rounded-lg border border-[rgba(20,19,17,0.12)] bg-white shadow-[0_2px_10px_rgba(20,19,17,0.07)] ${
                zoomed ? "max-h-[460px]" : "max-h-[240px] lg:max-h-[300px]"
              }`}
            >
              {receipt.previewDataUrl ? (
                <img
                  src={receipt.previewDataUrl}
                  alt={receipt.fileName}
                  className={`mx-auto ${
                    zoomed
                      ? "w-full"
                      : "max-h-[232px] object-contain lg:max-h-[292px]"
                  }`}
                />
              ) : (
                <div className="p-8 text-center text-[12px] text-[#7C766E]">
                  No preview available
                </div>
              )}
            </div>
          </div>

          {/* Settlement FX Slip */}
          <div className="border-b border-[rgba(20,19,17,0.08)] p-4">
            <div className="rounded-xl border border-[rgba(20,19,17,0.09)] border-l-[3px] border-l-[#0D5C46] bg-white p-3.5 shadow-[0_1px_2px_rgba(20,19,17,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#524E48]">
                  Settlement ({targetCurrency})
                </span>
                {validFx && validFx.source !== "same-currency" && (
                  <Badge
                    variant={
                      validFx.rateMode === "agreed" ? "warning" : "brand"
                    }
                  >
                    {validFx.rateMode === "agreed"
                      ? "Agreed rate"
                      : "Daily rate"}
                  </Badge>
                )}
              </div>

              {isUpdatingFx ? (
                <div className="mt-2 flex items-center gap-2 font-mono text-[14px] font-medium text-[#0D5C46]">
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  <span>Converting to {targetCurrency}...</span>
                </div>
              ) : validFx ? (
                <div className="mt-1.5 space-y-2">
                  <div className="font-mono text-[22px] font-semibold leading-none tabular-nums text-[#141311]">
                    {formatMoney(validFx.convertedTotal, targetCurrency)}
                  </div>
                  {validFx.source !== "same-currency" && (
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#FAF8F4] p-2 font-mono text-[11px] tabular-nums">
                      <div>
                        <div className="text-[10px] text-[#7C766E]">
                          Daily ({validFx.rateDate})
                        </div>
                        <div className="font-semibold text-[#141311]">
                          1 {validFx.from} ={" "}
                          {formatFxRate(validFx.dailyRate ?? validFx.rate)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#7C766E]">
                          Agreed rate
                        </div>
                        <div className="font-semibold text-[#0D5C46]">
                          {validFx.agreedRate
                            ? `1 ${validFx.from} = ${formatFxRate(validFx.agreedRate)}`
                            : "Using daily"}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-[12px] text-[#7C766E]">
                  {receipt.fxError ||
                    "Set total and currency, then click Save changes to fetch FX rate"}
                </p>
              )}
            </div>
          </div>

          {/* Audit & Policy Flags */}
          {receipt.flags.length > 0 && (
            <div className="space-y-2 p-4">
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
                        !receipt.excluded &&
                        onToggleExclude && (
                          <Button
                            type="button"
                            variant="primary"
                            size="xs"
                            onClick={() => onToggleExclude(receipt.id)}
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
                              setDraft((prev) =>
                                prev
                                  ? { ...prev, total: String(lineMath.expected) }
                                  : prev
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
        </div>

        {/* Right Pane: Draft Form (Explicit Save / Discard!) */}
        <div className="space-y-4 p-4 sm:p-5 lg:col-span-7 lg:overflow-y-auto">
          <div>
            {fieldLabel("Merchant", "merchant", !draft.merchant.trim(), `${formId}-merchant`)}
            <Input
              id={`${formId}-merchant`}
              type="text"
              value={draft.merchant}
              placeholder="Merchant name"
              invalid={!draft.merchant.trim()}
              onChange={(e) =>
                setDraft((p) => (p ? { ...p, merchant: e.target.value } : p))
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              {fieldLabel("Date", "date", !draft.date, `${formId}-date`)}
              <Input
                id={`${formId}-date`}
                type="date"
                mono
                value={draft.date}
                invalid={!draft.date}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, date: e.target.value } : p))
                }
              />
            </div>

            <div>
              {fieldLabel("Category", "category", !draft.category, `${formId}-category`)}
              <Select
                id={`${formId}-category`}
                value={draft.category}
                invalid={!draft.category}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, category: e.target.value } : p))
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

          <div className="grid grid-cols-3 gap-3">
            <div>
              {fieldLabel("Total", "total", draft.total.trim() === "", `${formId}-total`)}
              <Input
                id={`${formId}-total`}
                type="number"
                step="any"
                mono
                value={draft.total}
                placeholder="0.00"
                invalid={draft.total.trim() === ""}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, total: e.target.value } : p))
                }
              />
            </div>

            <div>
              {fieldLabel("Currency", "currency", !draft.currency)}
              <CurrencyPicker
                value={draft.currency || null}
                onChange={(code) =>
                  setDraft((p) => (p ? { ...p, currency: code } : p))
                }
                compact
                align="right"
                placeholder="Currency"
                invalid={!draft.currency}
                ariaLabel="Receipt currency"
              />
            </div>

            <div>
              {fieldLabel("Tax", "tax", false, `${formId}-tax`)}
              <Input
                id={`${formId}-tax`}
                type="number"
                step="any"
                mono
                value={draft.tax}
                placeholder="None"
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, tax: e.target.value } : p))
                }
              />
            </div>
          </div>

          {members.length > 0 && (
            <div>
              <label
                htmlFor={`${formId}-paidBy`}
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.03em] text-[#524E48]"
              >
                Paid by
              </label>
              <Select
                id={`${formId}-paidBy`}
                value={draft.paidBy}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, paidBy: e.target.value } : p))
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
          <div className="border-t border-[rgba(20,19,17,0.08)] pt-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#141311]">
                Line items
                <Badge variant="mono">{draft.lineItems.length}</Badge>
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

            {draft.lineItems.length === 0 ? (
              <p className="text-[12px] text-[#7C766E]">
                No individual line items extracted
              </p>
            ) : (
              <div className="space-y-2">
                {draft.lineItems.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <Input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        handleLineItemChange(idx, {
                          description: e.target.value,
                        })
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
                    {formatMoney(lineSum, draft.currency || receipt.currency)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Per-Document Change History (Timestamp + By User + Field Diffs) */}
          <div className="border-t border-[rgba(20,19,17,0.08)] pt-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#141311]">
                <History className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.7} />
                Document change log
                <Badge variant="mono">{receipt.changeLog?.length ?? 0}</Badge>
              </span>
              <span className="font-mono text-[10.5px] text-[#7C766E]">
                Audit trail
              </span>
            </div>

            {!receipt.changeLog || receipt.changeLog.length === 0 ? (
              <p className="text-[12px] text-[#7C766E]">
                Extracted{" "}
                {receipt.createdAt
                  ? formatAuditTimestamp(receipt.createdAt)
                  : "earlier"}{" "}
                · no manual edits yet
              </p>
            ) : (
              <div className="space-y-2">
                {[...receipt.changeLog].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-3 py-2 text-[11.5px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[#141311]">
                          {entry.byUser}
                        </span>
                        <span className="text-[#7C766E]">·</span>
                        <span className="text-[#524E48]">{entry.summary}</span>
                      </div>
                      <span
                        title={entry.timestamp}
                        className="inline-flex items-center gap-1 font-mono text-[10.5px] tabular-nums text-[#7C766E]"
                      >
                        <Clock className="h-2.5 w-2.5" strokeWidth={1.7} />
                        {formatAuditTimestamp(entry.timestamp)}
                      </span>
                    </div>
                    {entry.changes && entry.changes.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {entry.changes.map((d, idx) => (
                          <span
                            key={`${entry.id}-${idx}`}
                            className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-[#141311]"
                          >
                            <span className="font-sans text-[#524E48]">
                              {d.field}:
                            </span>
                            <span className="text-[#7C766E] line-through">
                              {d.before}
                            </span>
                            <ArrowRight className="h-2.5 w-2.5 text-[#0D5C46]" />
                            <span className="font-semibold text-[#0D5C46]">
                              {d.after}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Save / Discard / Delete Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="flex items-center gap-2">
          {onToggleExclude && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onToggleExclude(receipt.id)}
            >
              <EyeOff className="h-3.5 w-3.5" strokeWidth={1.65} />
              {receipt.excluded ? "Include" : "Exclude"}
            </Button>
          )}
          {onDelete && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => onDelete(receipt.id)}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
              Delete
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isDirty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleDiscard}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.65} />
              Discard
            </Button>
          ) : (
            onClose && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onClose}
              >
                Close
              </Button>
            )
          )}

          <Button
            type="button"
            variant="brand"
            size="sm"
            disabled={!isDirty}
            onClick={handleSave}
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
            Save changes
          </Button>
        </div>
      </div>
    </div>
  );
}
