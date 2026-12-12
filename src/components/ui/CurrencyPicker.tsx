"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown, Loader2, Search, X } from "lucide-react";
import { getCurrencyMeta, WORLD_CURRENCIES } from "@/lib/currencies";
import { cn } from "./primitives";

interface CurrencyPickerProps {
  value: string | null;
  onChange: (code: string) => void;
  excludeCodes?: string[];
  loading?: boolean;
  compact?: boolean;
  surface?: "light" | "dark";
  align?: "left" | "right";
  direction?: "up" | "down";
  placeholder?: string;
  invalid?: boolean;
  ariaLabel?: string;
  className?: string;
}

const POPOVER_WIDTH = 290;
const EMPTY_CODES: string[] = [];

export function CurrencyPicker({
  value,
  onChange,
  excludeCodes = EMPTY_CODES,
  loading = false,
  compact = false,
  surface = "light",
  align = "left",
  direction = "down",
  placeholder = "Select currency",
  invalid = false,
  ariaLabel = "Select currency",
  className,
}: CurrencyPickerProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    listMaxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selected = getCurrencyMeta(value);
  const excludedSet = useMemo(
    () => new Set(excludeCodes.map((c) => c.toUpperCase())),
    [excludeCodes]
  );

  const available = useMemo(
    () => WORLD_CURRENCIES.filter((c) => !excludedSet.has(c.code)),
    [excludedSet]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return available;
    return available.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q)
    );
  }, [available, query]);

  const popularList = useMemo(
    () => (query.trim() ? [] : filtered.filter((c) => c.popular)),
    [filtered, query]
  );
  const otherList = useMemo(
    () => (query.trim() ? filtered : filtered.filter((c) => !c.popular)),
    [filtered, query]
  );

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_WIDTH, vw - 16);

    const spaceBelow = vh - rect.bottom - 14;
    const spaceAbove = rect.top - 14;

    let placement: "up" | "down" = direction;
    if (direction === "down" && spaceBelow < 220 && spaceAbove > spaceBelow) {
      placement = "up";
    } else if (direction === "up" && spaceAbove < 220 && spaceBelow > spaceAbove) {
      placement = "down";
    }

    let left = align === "right" ? rect.right - width : rect.left;
    left = Math.max(8, Math.min(left, vw - width - 8));

    const availHeight = placement === "up" ? spaceAbove : spaceBelow;
    const listMaxHeight = Math.max(120, Math.min(264, Math.floor(availHeight - 54)));

    const next =
      placement === "up"
        ? { bottom: Math.max(8, vh - rect.top + 6), left, width, listMaxHeight }
        : { top: Math.max(8, rect.bottom + 6), left, width, listMaxHeight };

    setCoords((prev) => {
      if (
        prev &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.listMaxHeight === next.listMaxHeight
      ) {
        return prev;
      }
      return next;
    });
  }, [align, direction]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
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
      if (e.key === "Escape") {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      // Ignore scrolling inside the popover's own listbox to prevent 60fps reflows
      if (popoverRef.current?.contains(e.target as Node)) return;
      updatePosition();
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, updatePosition]);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery("");
  };

  const popoverNode =
    mounted && open && coords
      ? createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: coords.top !== undefined ? `${coords.top}px` : undefined,
              bottom:
                coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="animate-sheet-in z-[90] overflow-hidden rounded-xl border border-[rgba(20,19,17,0.16)] bg-white shadow-[0_20px_48px_rgba(20,19,17,0.22)]"
          >
            <div className="flex items-center gap-2 border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-3 py-2">
              <Search
                className="h-3.5 w-3.5 shrink-0 text-[#7C766E]"
                strokeWidth={1.75}
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered.length > 0) {
                    e.preventDefault();
                    handleSelect(filtered[0].code);
                  }
                }}
                placeholder="Search 150+ currencies (USD, Rupiah...)"
                className="h-7 w-full bg-transparent text-[13px] text-[#141311] placeholder:text-[#7C766E] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="cursor-pointer text-[#7C766E] hover:text-[#141311]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div
              role="listbox"
              style={{ maxHeight: `${coords.listMaxHeight}px` }}
              className="overflow-y-auto p-1.5 text-[12px]"
            >
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[#7C766E]">
                  No currency matching &ldquo;{query}&rdquo;
                </div>
              ) : (
                <>
                  {popularList.length > 0 && (
                    <div className="mb-1.5">
                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#7C766E]">
                        Popular
                      </div>
                      {popularList.map((c) => {
                        const isSelected = c.code === value?.toUpperCase();
                        return (
                          <button
                            key={c.code}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelect(c.code)}
                            className={cn(
                              "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                              isSelected
                                ? "bg-[#EBF6F2] text-[#0D5C46]"
                                : "text-[#141311] hover:bg-[#FAF8F4]"
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="text-[15px] leading-none">
                                {c.flag}
                              </span>
                              <span className="font-mono font-semibold">
                                {c.code}
                              </span>
                              <span className="truncate text-[#524E48]">
                                {c.name}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span className="font-mono text-[11px] text-[#7C766E]">
                                {c.symbol}
                              </span>
                              {isSelected && (
                                <Check
                                  className="h-3.5 w-3.5 text-[#0D5C46]"
                                  strokeWidth={2}
                                />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div>
                    {popularList.length > 0 && (
                      <div className="border-t border-[rgba(20,19,17,0.06)] px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#7C766E]">
                        All world currencies ({otherList.length})
                      </div>
                    )}
                    {otherList.map((c) => {
                      const isSelected = c.code === value?.toUpperCase();
                      return (
                        <button
                          key={c.code}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(c.code)}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                            isSelected
                              ? "bg-[#EBF6F2] text-[#0D5C46]"
                              : "text-[#141311] hover:bg-[#FAF8F4]"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="text-[15px] leading-none">
                              {c.flag}
                            </span>
                            <span className="font-mono font-semibold">
                              {c.code}
                            </span>
                            <span className="truncate text-[#524E48]">
                              {c.name}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-[11px] text-[#7C766E]">
                              {c.symbol}
                            </span>
                            {isSelected && (
                              <Check
                                className="h-3.5 w-3.5 text-[#0D5C46]"
                                strokeWidth={2}
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border text-left transition-[border-color,box-shadow,background-color] duration-150 focus-visible:outline-none",
          compact ? "h-9 px-2.5 text-[12px]" : "h-10 px-3 text-[13px] sm:h-9",
          surface === "dark"
            ? open
              ? "border-[#E9C77B]/60 bg-white/[0.12] text-[#F7F5EF] ring-[3px] ring-[#E9C77B]/15"
              : "border-white/14 bg-white/[0.07] text-[#F7F5EF] hover:border-white/24 hover:bg-white/[0.11]"
            : invalid
              ? "border-[#C82829]/45 bg-[#FEF2F2]/40 shadow-[0_1px_2px_rgba(20,19,17,0.03)] focus-visible:border-[#C82829] focus-visible:ring-[3px] focus-visible:ring-[#C82829]/12"
              : open
                ? "border-[#0D5C46] bg-white shadow-[0_1px_2px_rgba(20,19,17,0.03)] ring-[3px] ring-[#0D5C46]/12"
                : "border-[rgba(20,19,17,0.14)] bg-white shadow-[0_1px_2px_rgba(20,19,17,0.03)] hover:border-[rgba(20,19,17,0.24)] hover:bg-[#FAF8F4]"
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {loading ? (
            <Loader2
              className={cn(
                "h-3.5 w-3.5 shrink-0 animate-spin",
                surface === "dark" ? "text-[#E9C77B]" : "text-[#0D5C46]"
              )}
              strokeWidth={2}
            />
          ) : selected ? (
            <span className="shrink-0 text-[15px] leading-none">
              {selected.flag}
            </span>
          ) : null}
          {selected ? (
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span
                className={cn(
                  "font-mono font-semibold",
                  surface === "dark" ? "text-[#F7F5EF]" : "text-[#141311]"
                )}
              >
                {selected.code}
              </span>
              {!compact && (
                <span
                  className={cn(
                    "truncate text-[12px]",
                    surface === "dark" ? "text-white/60" : "text-[#7C766E]"
                  )}
                >
                  {selected.name}
                </span>
              )}
            </span>
          ) : value ? (
            <span
              className={cn(
                "font-mono font-semibold",
                surface === "dark" ? "text-[#F7F5EF]" : "text-[#141311]"
              )}
            >
              {value.toUpperCase()}
            </span>
          ) : (
            <span
              className={cn(
                "truncate",
                surface === "dark" ? "text-white/55" : "text-[#7C766E]"
              )}
            >
              {placeholder}
            </span>
          )}
        </span>

        <ChevronsUpDown
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            surface === "dark" ? "text-white/55" : "text-[#7C766E]"
          )}
          strokeWidth={1.75}
        />
      </button>

      {popoverNode}
    </div>
  );
}
