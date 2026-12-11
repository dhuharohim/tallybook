"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export interface DateFilterValue {
  mode: "all" | "missing" | "range";
  from: string; // YYYY-MM-DD or ""
  to: string;   // YYYY-MM-DD or ""
}

export const EMPTY_DATE_FILTER: DateFilterValue = {
  mode: "all",
  from: "",
  to: "",
};

interface DateRangePickerProps {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  availableMonths?: string[]; // ["2025-03", "2025-02", ...]
  align?: "left" | "right";
}

interface PopoverPos {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatShortIso(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${MONTH_SHORT[m - 1]} ${d}, ${y}`;
}

function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const m = Number(mStr);
  if (!yStr || !m || m < 1 || m > 12) return ym;
  return `${MONTH_SHORT[m - 1]} ${yStr}`;
}

function getMonthBounds(ym: string): { from: string; to: string } {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${yStr}-${mStr}-01`,
    to: `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

function shiftDaysIso(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function formatTriggerLabel(val: DateFilterValue): string {
  if (val.mode === "all") return "Date range";
  if (val.mode === "missing") return "Missing date";
  if (val.from && val.to) {
    if (val.from === val.to) return formatShortIso(val.from);
    const sameYear = val.from.slice(0, 4) === val.to.slice(0, 4);
    if (sameYear) {
      const fromParts = val.from.split("-");
      const fM = Number(fromParts[1]);
      const fD = Number(fromParts[2]);
      return `${MONTH_SHORT[fM - 1]} ${fD} - ${formatShortIso(val.to)}`;
    }
    return `${formatShortIso(val.from)} - ${formatShortIso(val.to)}`;
  }
  if (val.from) return `From ${formatShortIso(val.from)}`;
  if (val.to) return `Until ${formatShortIso(val.to)}`;
  return "Date range";
}

export function DateRangePicker({
  value,
  onChange,
  availableMonths = [],
  align = "left",
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(value.from);
  const [draftTo, setDraftTo] = useState(value.to);
  const [pos, setPos] = useState<PopoverPos | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isActive =
    value.mode === "missing" ||
    (value.mode === "range" && Boolean(value.from || value.to));

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(340, vw - 16);
    const estHeight = 320;

    let left = align === "right" ? rect.right - popWidth : rect.left;
    if (left + popWidth > vw - 8) left = vw - popWidth - 8;
    if (left < 8) left = 8;

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < estHeight && spaceAbove > spaceBelow;

    if (openUp) {
      setPos({ bottom: vh - rect.top + 6, left, width: popWidth });
    } else {
      setPos({ top: rect.bottom + 6, left, width: popWidth });
    }
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onReposition = () => updatePosition();

    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePosition]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setDraftFrom(value.from);
        setDraftTo(value.to);
      }
      return next;
    });
  };

  const applyCustomRange = (from: string, to: string) => {
    let f = from;
    let t = to;
    if (f && t && f > t) {
      [f, t] = [t, f];
    }
    if (!f && !t) {
      onChange(EMPTY_DATE_FILTER);
    } else {
      onChange({ mode: "range", from: f, to: t });
    }
    setOpen(false);
  };

  const popoverNode =
    open && pos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Filter by date range"
            style={{
              position: "fixed",
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: pos.width,
            }}
            className="z-[90] overflow-hidden rounded-xl border border-[rgba(20,19,17,0.14)] bg-white shadow-[0_18px_48px_rgba(20,19,17,0.2)]"
          >
            <div className="flex items-center justify-between border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-3.5 py-2.5">
              <span className="text-[12px] font-semibold text-[#141311]">
                Filter by receipt date
              </span>
              {isActive && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(EMPTY_DATE_FILTER);
                    setDraftFrom("");
                    setDraftTo("");
                    setOpen(false);
                  }}
                  className="cursor-pointer text-[11px] font-medium text-[#0D5C46] hover:underline"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="space-y-3.5 p-3.5">
              {/* Quick Presets */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#7C766E]">
                  Quick presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(EMPTY_DATE_FILTER);
                      setDraftFrom("");
                      setDraftTo("");
                      setOpen(false);
                    }}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      value.mode === "all"
                        ? "border-[#0D5C46]/30 bg-[#EBF6F2] text-[#0D5C46]"
                        : "border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#524E48] hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                    }`}
                  >
                    All dates
                  </button>

                  {availableMonths.slice(0, 4).map((ym) => {
                    const bounds = getMonthBounds(ym);
                    const activeMonth =
                      value.mode === "range" &&
                      value.from === bounds.from &&
                      value.to === bounds.to;
                    return (
                      <button
                        key={ym}
                        type="button"
                        onClick={() => {
                          setDraftFrom(bounds.from);
                          setDraftTo(bounds.to);
                          onChange({
                            mode: "range",
                            from: bounds.from,
                            to: bounds.to,
                          });
                          setOpen(false);
                        }}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                          activeMonth
                            ? "border-[#0D5C46]/30 bg-[#EBF6F2] text-[#0D5C46]"
                            : "border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#524E48] hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                        }`}
                      >
                        {formatMonthLabel(ym)}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      const from = shiftDaysIso(-7);
                      const to = shiftDaysIso(0);
                      setDraftFrom(from);
                      setDraftTo(to);
                      onChange({ mode: "range", from, to });
                      setOpen(false);
                    }}
                    className="cursor-pointer rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-medium text-[#524E48] transition-colors hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                  >
                    Last 7d
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const from = shiftDaysIso(-30);
                      const to = shiftDaysIso(0);
                      setDraftFrom(from);
                      setDraftTo(to);
                      onChange({ mode: "range", from, to });
                      setOpen(false);
                    }}
                    className="cursor-pointer rounded-lg border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-medium text-[#524E48] transition-colors hover:border-[rgba(20,19,17,0.2)] hover:text-[#141311]"
                  >
                    Last 30d
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onChange({ mode: "missing", from: "", to: "" });
                      setDraftFrom("");
                      setDraftTo("");
                      setOpen(false);
                    }}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      value.mode === "missing"
                        ? "border-[#B45309]/30 bg-[#FEF6E7] text-[#B45309]"
                        : "border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#524E48] hover:border-[#B45309]/30 hover:text-[#B45309]"
                    }`}
                  >
                    Missing date
                  </button>
                </div>
              </div>

              {/* Custom Start & End Date Inputs */}
              <div className="border-t border-[rgba(20,19,17,0.08)] pt-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#7C766E]">
                  Custom date range
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#524E48]">
                      From
                    </label>
                    <input
                      type="date"
                      value={draftFrom}
                      max={draftTo || undefined}
                      onChange={(e) => setDraftFrom(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[rgba(20,19,17,0.14)] bg-white px-2.5 font-mono text-[12px] text-[#141311] focus:border-[#0D5C46] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/15"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#524E48]">
                      To
                    </label>
                    <input
                      type="date"
                      value={draftTo}
                      min={draftFrom || undefined}
                      onChange={(e) => setDraftTo(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[rgba(20,19,17,0.14)] bg-white px-2.5 font-mono text-[12px] text-[#141311] focus:border-[#0D5C46] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/15"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-3.5 py-2.5">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="brand"
                size="xs"
                onClick={() => applyCustomRange(draftFrom, draftTo)}
              >
                Apply range
              </Button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/25 ${
          isActive
            ? "border-[#0D5C46]/35 bg-[#EBF6F2]/55 font-medium text-[#0D5C46]"
            : "border-[rgba(20,19,17,0.14)] bg-white text-[#141311] hover:border-[rgba(20,19,17,0.24)]"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Calendar
            className={`h-3.5 w-3.5 shrink-0 ${
              isActive ? "text-[#0D5C46]" : "text-[#7C766E]"
            }`}
            strokeWidth={1.75}
          />
          <span
            className={`truncate ${
              value.mode === "range" ? "font-mono text-[12px]" : ""
            }`}
          >
            {formatTriggerLabel(value)}
          </span>
        </span>
        {isActive ? (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date filter"
            onClick={(e) => {
              e.stopPropagation();
              onChange(EMPTY_DATE_FILTER);
              setDraftFrom("");
              setDraftTo("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onChange(EMPTY_DATE_FILTER);
                setDraftFrom("");
                setDraftTo("");
              }
            }}
            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#0D5C46] hover:bg-[#0D5C46]/15"
          >
            <X className="h-3 w-3" strokeWidth={2.2} />
          </span>
        ) : (
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-[#7C766E] transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
            strokeWidth={1.75}
          />
        )}
      </button>

      {popoverNode}
    </div>
  );
}
