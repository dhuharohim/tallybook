"use client";

import { useEffect, useId, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import { CurrencyPicker } from "@/components/ui/CurrencyPicker";
import {
  Badge,
  Button,
  Input,
  TallyCard,
} from "@/components/ui/primitives";
import { matchCustomKeyword } from "@/lib/audit";
import {
  formatFxRate,
  formatMoney,
  invertFxRate,
  resolveForwardFxRate,
  roundCurrency,
} from "@/lib/fx";
import { type ReceiptRecord, type SpendingPolicy } from "@/lib/types";

export interface ActiveFxPair {
  pairKey: string;
  from: string;
  to: string;
  dailyRate: number;
  agreedRate: number | null;
  rateDate: string;
  hasMultipleDates?: boolean;
  source: string;
  count: number;
}

interface SettingsPageProps {
  targetCurrency: string;
  isRefreshingFx: boolean;
  fxPairs: ActiveFxPair[];
  agreedRates: Record<string, number>;
  policy: SpendingPolicy;
  receipts: ReceiptRecord[];
  onChangeCurrency: (currency: string) => void;
  onSetAgreedRate: (pairKey: string, rate: number | null) => void;
  onChangePolicy: (next: SpendingPolicy) => void;
}

const PRESET_KEYWORDS = [
  "minibar",
  "spa",
  "gift card",
  "casino",
  "tobacco",
  "first class",
  "lounge",
  "entertainment",
];

function parseNonNegative(raw: string): number | null {
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function getPreviewSampleAmount(forwardRate: number): number {
  if (forwardRate < 0.001) return 100_000;
  if (forwardRate < 0.05) return 10_000;
  if (forwardRate < 0.5) return 1_000;
  return 100;
}

function formatHighPrecisionDraft(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "";
  return Number(val.toPrecision(10)).toString();
}

export function SettingsPage({
  targetCurrency,
  isRefreshingFx,
  fxPairs,
  agreedRates,
  policy,
  receipts,
  onChangeCurrency,
  onSetAgreedRate,
  onChangePolicy,
}: SettingsPageProps) {
  const [editingPair, setEditingPair] = useState<string | null>(null);
  const [pairDraft, setPairDraft] = useState("");
  const [pairReversed, setPairReversed] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [newPairFrom, setNewPairFrom] = useState(() =>
    targetCurrency.toUpperCase() === "EUR" ? "USD" : "EUR"
  );
  const [newPairRate, setNewPairRate] = useState("");
  const [newPairReversed, setNewPairReversed] = useState(false);

  const [newKeyword, setNewKeyword] = useState("");

  const maxMealId = useId();
  const maxReceiptId = useId();
  const requireTaxId = useId();
  const newRateId = useId();

  // Keep source currency distinct from targetCurrency & close stale inline editors on currency switch
  useEffect(() => {
    setEditingPair(null);
    setPairError(null);
    if (newPairFrom.toUpperCase() === targetCurrency.toUpperCase()) {
      setNewPairFrom(targetCurrency.toUpperCase() === "EUR" ? "USD" : "EUR");
      setNewPairRate("");
    }
  }, [targetCurrency, newPairFrom]);

  const customKeywords = policy.customFlagKeywords ?? [];

  const handleAddKeyword = (raw: string) => {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned) return;
    if (customKeywords.some((k) => k.toLowerCase() === cleaned)) {
      setNewKeyword("");
      return;
    }
    onChangePolicy({
      ...policy,
      customFlagKeywords: [...customKeywords, cleaned],
    });
    setNewKeyword("");
  };

  const handleRemoveKeyword = (kw: string) => {
    onChangePolicy({
      ...policy,
      customFlagKeywords: customKeywords.filter((k) => k !== kw),
    });
  };

  const handleAddCustomPair = (e: React.FormEvent) => {
    e.preventDefault();
    const from = newPairFrom.trim().toUpperCase();
    const to = targetCurrency.toUpperCase();
    const entered = Number(newPairRate);
    const forwardRate = resolveForwardFxRate(entered, newPairReversed);
    if (!from || from === to || forwardRate === null) return;
    onSetAgreedRate(`${from}->${to}`, forwardRate);
    setNewPairRate("");
  };

  const newPairEnteredNum = Number(newPairRate);
  const newPairPreviewForward = resolveForwardFxRate(
    newPairEnteredNum,
    newPairReversed
  );

  // Merge active ledger pairs + any pre-configured agreed rates targeting current currency
  const mergedPairs = (() => {
    const map = new Map<string, ActiveFxPair>();
    for (const p of fxPairs) map.set(p.pairKey, p);
    for (const [key, val] of Object.entries(agreedRates)) {
      const [from, to] = key.split("->");
      if (to === targetCurrency.toUpperCase() && !map.has(key)) {
        map.set(key, {
          pairKey: key,
          from,
          to,
          dailyRate: 0,
          agreedRate: val,
          rateDate: "Custom",
          source: "agreed-rate",
          count: 0,
        });
      }
    }
    return Array.from(map.values());
  })();

  const countKeywordMatches = (kw: string) => {
    if (!policy.enabled) return 0;
    return receipts.filter(
      (r) => !r.excluded && r.isReadable && Boolean(matchCustomKeyword(r, kw))
    ).length;
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Currency & FX Rates (Daily ECB vs Agreed Contract Rate) */}
      <TallyCard variant="default" pattern="ledger-grid" className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-[rgba(20,19,17,0.08)] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]">
              <ArrowLeftRight className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#141311]">
                Report currency &amp; FX rates
              </h2>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Compare historical daily ECB/Frankfurter rates against optional corporate agreed rates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isRefreshingFx && (
              <Badge variant="brand">
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                Converting...
              </Badge>
            )}
            <div className="w-52">
              <CurrencyPicker
                value={targetCurrency}
                onChange={onChangeCurrency}
                loading={isRefreshingFx}
                align="right"
                ariaLabel="Base report currency"
              />
            </div>
          </div>
        </div>

        {/* Active Currency Pairs Table/Cards */}
        <div className="mt-4">
          {isRefreshingFx ? (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#0D5C46]/25 bg-[#FAF8F4] px-4 py-6 font-mono text-[13px] text-[#0D5C46]">
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
              Converting ledger receipts &amp; fetching daily historical FX rates for{" "}
              {targetCurrency}...
            </div>
          ) : mergedPairs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[rgba(20,19,17,0.14)] bg-[#FAF8F4] p-5 text-center text-[13px] text-[#524E48]">
              No foreign-currency receipts loaded yet. Upload receipts or preset an agreed rate below.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {mergedPairs.map((p) => {
                const isEditing = editingPair === p.pairKey;
                const hasAgreed = p.agreedRate !== null;
                const dailyInverse = invertFxRate(p.dailyRate);
                const agreedInverse =
                  p.agreedRate !== null ? invertFxRate(p.agreedRate) : null;
                const draftForward = isEditing
                  ? resolveForwardFxRate(Number(pairDraft), pairReversed)
                  : null;
                const draftSample =
                  draftForward !== null
                    ? getPreviewSampleAmount(draftForward)
                    : 100;

                return (
                  <div
                    key={p.pairKey}
                    className="rounded-xl border border-[rgba(20,19,17,0.09)] bg-white p-3.5 shadow-[0_1px_2px_rgba(20,19,17,0.03)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[13px] font-semibold text-[#141311]">
                        {p.from} → {p.to}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {p.count > 0 && (
                          <Badge variant="mono">{p.count} rec</Badge>
                        )}
                        <Badge variant={hasAgreed ? "warning" : "brand"}>
                          {hasAgreed ? "Agreed" : "Daily"}
                        </Badge>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1.5 font-mono text-[12px] tabular-nums">
                      <div className="flex items-start justify-between gap-2 text-[#524E48]">
                        <span className="text-[11px] text-[#7C766E]">
                          {p.hasMultipleDates
                            ? `Daily (varies · ${p.rateDate})`
                            : `Daily (${p.rateDate})`}
                        </span>
                        <div className="text-right">
                          <div className="font-medium text-[#141311]">
                            {p.dailyRate > 0 ? (
                              <>
                                1 {p.from} = {formatFxRate(p.dailyRate)} {p.to}
                              </>
                            ) : (
                              "—"
                            )}
                          </div>
                          {dailyInverse !== null && (
                            <div className="text-[10px] text-[#7C766E]">
                              1 {p.to} = {formatFxRate(dailyInverse)} {p.from}
                            </div>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!pairDraft.trim()) {
                              onSetAgreedRate(p.pairKey, null);
                              setPairError(null);
                              setEditingPair(null);
                              return;
                            }
                            const resolved = resolveForwardFxRate(
                              Number(pairDraft),
                              pairReversed
                            );
                            if (resolved === null) {
                              setPairError("Enter a positive number");
                              return;
                            }
                            onSetAgreedRate(p.pairKey, resolved);
                            setPairError(null);
                            setEditingPair(null);
                          }}
                          className="mt-2 space-y-2 rounded-lg border border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[11px] font-medium text-[#141311]">
                              {pairReversed
                                ? `1 ${p.to} = ? ${p.from}`
                                : `1 ${p.from} = ? ${p.to}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const currentNum = Number(pairDraft);
                                const nextReversed = !pairReversed;
                                setPairReversed(nextReversed);
                                setPairError(null);
                                if (Number.isFinite(currentNum) && currentNum > 0) {
                                  setPairDraft(formatHighPrecisionDraft(1 / currentNum));
                                }
                              }}
                              title="Flip input direction"
                              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-[rgba(20,19,17,0.12)] bg-white px-2 font-sans text-[10.5px] font-medium text-[#0D5C46] transition-colors hover:border-[#0D5C46]/35 hover:bg-[#EBF6F2]"
                            >
                              <ArrowLeftRight className="h-2.5 w-2.5" strokeWidth={2} />
                              Reverse
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              step="any"
                              min="0"
                              mono
                              autoFocus
                              invalid={Boolean(pairError)}
                              value={pairDraft}
                              onChange={(e) => {
                                setPairDraft(e.target.value);
                                if (pairError) setPairError(null);
                              }}
                              placeholder={
                                pairReversed
                                  ? `Rate in ${p.from}`
                                  : `Rate in ${p.to}`
                              }
                              className="h-8 px-2 text-[12px]"
                            />
                            <Button
                              type="submit"
                              variant="brand"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                              aria-label="Save agreed rate"
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setPairError(null);
                                setEditingPair(null);
                              }}
                              className="h-8 w-8 shrink-0"
                              aria-label="Cancel edit"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </Button>
                          </div>

                          {pairError && (
                            <div className="font-sans text-[11px] font-medium text-[#C82829]">
                              {pairError}
                            </div>
                          )}

                          {draftForward !== null && (
                            <div className="rounded-md bg-white px-2 py-1 font-mono text-[10.5px] text-[#524E48]">
                              {formatMoney(draftSample, p.from)} →{" "}
                              <strong className="text-[#0D5C46]">
                                {formatMoney(
                                  roundCurrency(draftSample * draftForward, p.to),
                                  p.to
                                )}
                              </strong>
                            </div>
                          )}
                        </form>
                      ) : (
                        <div className="flex items-start justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-[#7C766E]">
                            Agreed rate
                          </span>
                          <div className="flex items-start gap-1.5">
                            <div className="text-right">
                              <div
                                className={
                                  hasAgreed
                                    ? "font-semibold text-[#B67B2A]"
                                    : "text-[#7C766E]"
                                }
                              >
                                {hasAgreed
                                  ? `1 ${p.from} = ${formatFxRate(p.agreedRate!)} ${p.to}`
                                  : "Using daily"}
                              </div>
                              {hasAgreed && agreedInverse !== null && (
                                <div className="text-[10px] text-[#7C766E]">
                                  1 {p.to} = {formatFxRate(agreedInverse)} {p.from}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const baseRate =
                                  p.agreedRate ?? (p.dailyRate > 0 ? p.dailyRate : 0);
                                const preferReverse = baseRate > 0 && baseRate < 0.05;
                                setEditingPair(p.pairKey);
                                setPairReversed(preferReverse);
                                setPairError(null);
                                if (baseRate > 0) {
                                  const initial = preferReverse
                                    ? 1 / baseRate
                                    : baseRate;
                                  setPairDraft(formatHighPrecisionDraft(initial));
                                } else {
                                  setPairDraft("");
                                }
                              }}
                              aria-label={`Edit agreed rate for ${p.from} to ${p.to}`}
                              title="Edit agreed rate"
                              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#0D5C46] hover:bg-[#EBF6F2]"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                            {hasAgreed && (
                              <button
                                type="button"
                                onClick={() => onSetAgreedRate(p.pairKey, null)}
                                aria-label={`Reset ${p.from} to ${p.to} to daily rate`}
                                title="Reset to daily rate"
                                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#7C766E] hover:bg-[#FEF2F2] hover:text-[#C82829]"
                              >
                                <X className="h-3 w-3" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add Preset Agreed Rate Form (Direct or Reverse Direction) */}
          <form
            onSubmit={handleAddCustomPair}
            className="mt-4 space-y-2.5 rounded-xl border border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] p-3.5"
          >
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="w-full sm:w-44">
                <label className="mb-1 block text-[11px] font-medium text-[#524E48]">
                  Source currency
                </label>
                <CurrencyPicker
                  value={newPairFrom}
                  onChange={setNewPairFrom}
                  excludeCodes={[targetCurrency]}
                  ariaLabel="Source currency"
                />
              </div>

              <div className="min-w-[200px] flex-1">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor={newRateId}
                    className="text-[11px] font-medium text-[#524E48]"
                  >
                    {newPairReversed
                      ? `Reverse rate (1 ${targetCurrency} = ? ${newPairFrom})`
                      : `Agreed rate (1 ${newPairFrom} = ? ${targetCurrency})`}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextRev = !newPairReversed;
                      setNewPairReversed(nextRev);
                      const cur = Number(newPairRate);
                      if (Number.isFinite(cur) && cur > 0) {
                        setNewPairRate(formatHighPrecisionDraft(1 / cur));
                      }
                    }}
                    className="inline-flex h-5 cursor-pointer items-center gap-1 rounded-md border border-[rgba(20,19,17,0.12)] bg-white px-2 text-[10.5px] font-medium text-[#0D5C46] transition-colors hover:border-[#0D5C46]/35 hover:bg-[#EBF6F2]"
                  >
                    <ArrowLeftRight className="h-2.5 w-2.5" strokeWidth={2} />
                    {newPairReversed
                      ? `Switch to ${newPairFrom}→${targetCurrency}`
                      : `Reverse (${targetCurrency}→${newPairFrom})`}
                  </button>
                </div>
                <Input
                  id={newRateId}
                  type="number"
                  step="any"
                  min="0"
                  mono
                  value={newPairRate}
                  onChange={(e) => setNewPairRate(e.target.value)}
                  placeholder={
                    newPairReversed
                      ? `e.g. 16500 (${newPairFrom} per 1 ${targetCurrency})`
                      : `Enter rate in ${targetCurrency}`
                  }
                />
              </div>

              <Button type="submit" variant="brand" size="md">
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                Set agreed rate
              </Button>
            </div>

            {newPairPreviewForward !== null && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(20,19,17,0.07)] bg-white px-3 py-1.5 font-mono text-[11px] tabular-nums text-[#524E48]">
                <span>
                  Exact preview:{" "}
                  <strong className="text-[#141311]">
                    {formatMoney(
                      getPreviewSampleAmount(newPairPreviewForward),
                      newPairFrom
                    )}
                  </strong>{" "}
                  →{" "}
                  <strong className="text-[#0D5C46]">
                    {formatMoney(
                      roundCurrency(
                        getPreviewSampleAmount(newPairPreviewForward) *
                          newPairPreviewForward,
                        targetCurrency
                      ),
                      targetCurrency
                    )}
                  </strong>
                </span>
                <span className="text-[#7C766E]">
                  1 {newPairFrom} = {formatFxRate(newPairPreviewForward)}{" "}
                  {targetCurrency} · 1 {targetCurrency} ={" "}
                  {formatFxRate(1 / newPairPreviewForward)} {newPairFrom}
                </span>
              </div>
            )}
          </form>
        </div>
      </TallyCard>

      {/* Section 2: Spending Policy & Custom Flag Keywords */}
      <TallyCard variant="default" pattern="concentric" className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(20,19,17,0.08)] pb-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#141311]">
                Spending policy &amp; custom flag keywords
              </h2>
              <p className="mt-0.5 text-[12px] text-[#524E48]">
                Configure numeric caps, alcohol checks, and your own custom restricted keywords
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] px-3 py-1.5 text-[12px] font-medium text-[#141311]">
            <input
              type="checkbox"
              checked={policy.enabled}
              onChange={(e) =>
                onChangePolicy({ ...policy, enabled: e.target.checked })
              }
              className="h-4 w-4 rounded accent-[#0D5C46]"
            />
            Policy checks active
          </label>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor={maxMealId}
              className="mb-1.5 block text-[12px] font-medium text-[#524E48]"
            >
              Max per meal
            </label>
            <Input
              id={maxMealId}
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
            <label
              htmlFor={maxReceiptId}
              className="mb-1.5 block text-[12px] font-medium text-[#524E48]"
            >
              Max per receipt
            </label>
            <Input
              id={maxReceiptId}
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

          <div>
            <label
              htmlFor={requireTaxId}
              className="mb-1.5 block text-[12px] font-medium text-[#524E48]"
            >
              Require tax line above
            </label>
            <Input
              id={requireTaxId}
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
        </div>

        {/* Built-in Multilingual Alcohol Filter */}
        <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-4 py-3 text-[13px]">
          <div>
            <div className="font-medium text-[#141311]">
              Built-in alcohol dictionary (EN / JP / DE / ID / FR)
            </div>
            <div className="text-[12px] text-[#524E48]">
              Flags beer, wine, cocktails, sake, etc. while excluding non-alcoholic drinks like ginger ale and root beer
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

        {/* Custom Flagged Keywords Manager */}
        <div className="mt-5 border-t border-[rgba(20,19,17,0.08)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-[#0D5C46]" strokeWidth={1.75} />
              <h3 className="text-[14px] font-semibold text-[#141311]">
                Custom restricted keywords
              </h3>
              <Badge variant="mono">{customKeywords.length}</Badge>
            </div>
            <span className="text-[12px] text-[#7C766E]">
              Matches line items and merchant names case-insensitively
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddKeyword(newKeyword);
            }}
            className="mt-3 flex gap-2"
          >
            <Input
              type="text"
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder='Add custom keyword or phrase (e.g. "minibar", "spa", "gift card", "first class")'
            />
            <Button type="submit" variant="primary" size="md">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add rule
            </Button>
          </form>

          {/* Active Custom Keyword Chips */}
          <div className="mt-3 flex flex-wrap gap-2">
            {customKeywords.length === 0 ? (
              <p className="text-[12px] text-[#7C766E]">
                No custom keywords yet. Add one above or pick from quick presets below.
              </p>
            ) : (
              customKeywords.map((kw) => {
                const matches = countKeywordMatches(kw);
                return (
                  <span
                    key={kw}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[rgba(20,19,17,0.12)] bg-white px-2.5 text-[12px] font-medium text-[#141311] shadow-[0_1px_1px_rgba(20,19,17,0.03)]"
                  >
                    <span>{kw}</span>
                    {matches > 0 && (
                      <Badge
                        variant="warning"
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {matches}
                      </Badge>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveKeyword(kw)}
                      aria-label={`Remove keyword ${kw}`}
                      className="cursor-pointer text-[#7C766E] transition-colors hover:text-[#C82829]"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </span>
                );
              })
            )}
          </div>

          {/* Quick-Add Presets */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#7C766E]">Quick add:</span>
            {PRESET_KEYWORDS.filter(
              (p) => !customKeywords.some((k) => k.toLowerCase() === p)
            ).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleAddKeyword(preset)}
                className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border border-dashed border-[rgba(20,19,17,0.18)] bg-[#FAF8F4] px-2.5 text-[11px] text-[#524E48] transition-colors hover:border-[#0D5C46] hover:bg-[#EBF6F2] hover:text-[#0D5C46]"
              >
                <Plus className="h-2.5 w-2.5" strokeWidth={2} />
                {preset}
              </button>
            ))}
          </div>
        </div>
      </TallyCard>
    </div>
  );
}
