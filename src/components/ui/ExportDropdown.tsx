"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
} from "lucide-react";
import { cn } from "./primitives";

interface ExportDropdownProps {
  disabled?: boolean;
  onExportCsv: () => void;
  onExportPdf: () => Promise<boolean | void> | boolean | void;
  align?: "left" | "right";
  direction?: "up" | "down";
  size?: "sm" | "md";
  surface?: "light" | "dark";
  fullWidth?: boolean;
  className?: string;
}

const MENU_WIDTH = 224;
const MENU_HEIGHT = 114;

export function ExportDropdown({
  disabled = false,
  onExportCsv,
  onExportPdf,
  align = "right",
  direction = "down",
  size = "sm",
  surface = "light",
  fullWidth = false,
  className,
}: ExportDropdownProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [justDone, setJustDone] = useState<"csv" | "pdf" | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let placement = direction;
    if (direction === "down" && vh - rect.bottom < MENU_HEIGHT + 16) {
      placement = "up";
    } else if (direction === "up" && rect.top < MENU_HEIGHT + 16) {
      placement = "down";
    }

    let left = align === "right" ? rect.right - MENU_WIDTH : rect.left;
    left = Math.max(8, Math.min(left, vw - MENU_WIDTH - 8));
    const rawTop =
      placement === "down" ? rect.bottom + 6 : rect.top - MENU_HEIGHT - 6;
    const top = Math.max(8, Math.min(rawTop, vh - MENU_HEIGHT - 8));

    setCoords((prev) =>
      prev && prev.top === top && prev.left === left ? prev : { top, left }
    );
  }, [align, direction]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) {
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
      if (menuRef.current?.contains(e.target as Node)) return;
      updatePosition();
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, updatePosition]);

  const flashDone = (kind: "csv" | "pdf") => {
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    setJustDone(kind);
    doneTimerRef.current = setTimeout(() => setJustDone(null), 1800);
  };

  const runCsv = async () => {
    setOpen(false);
    setExporting("csv");
    try {
      await new Promise((r) => setTimeout(r, 220));
      onExportCsv();
      flashDone("csv");
    } finally {
      setExporting(null);
    }
  };

  const runPdf = async () => {
    setOpen(false);
    setExporting("pdf");
    try {
      await new Promise((r) => setTimeout(r, 180));
      const res = await onExportPdf();
      if (res !== false) {
        flashDone("pdf");
      }
    } finally {
      setExporting(null);
    }
  };

  const isBusy = exporting !== null;

  const menuNode =
    mounted && open && coords
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${MENU_WIDTH}px`,
            }}
            className="animate-sheet-in z-[90] overflow-hidden rounded-xl border border-[rgba(20,19,17,0.16)] bg-white p-1.5 shadow-[0_18px_40px_rgba(20,19,17,0.22)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={runPdf}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#EBF6F2] hover:text-[#0D5C46]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#0D5C46]">
                <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-[#141311]">
                  Export PDF
                </div>
                <div className="text-[10px] text-[#7C766E]">
                  Formatted audit &amp; split summary
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={runCsv}
              className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#EBF6F2] hover:text-[#0D5C46]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] text-[#0D5C46]">
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-[#141311]">
                  Export CSV
                </div>
                <div className="text-[10px] text-[#7C766E]">
                  Excel-safe UTF-8 with TOTAL row
                </div>
              </div>
            </button>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      className={cn("relative inline-block", fullWidth && "w-full", className)}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || isBusy}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex cursor-pointer items-center justify-between gap-2 rounded-lg border font-medium whitespace-nowrap transition-[background-color,border-color,transform,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45",
          fullWidth && "w-full",
          size === "sm" ? "h-8 px-3 text-[12px]" : "h-9 px-3.5 text-[13px]",
          justDone
            ? "border-[#0D5C46] bg-[#0D5C46] text-white shadow-[0_2px_8px_rgba(13,92,70,0.28)]"
            : surface === "dark"
              ? "border-[#E9C77B]/40 bg-[#F3EAD6] text-[#0B3328] shadow-[0_1px_0_rgba(255,255,255,0.6)_inset,0_2px_6px_rgba(0,0,0,0.22)] hover:bg-[#FAF4E8]"
              : "border-[#141311] bg-[#141311] text-white shadow-[0_1px_0_rgba(255,255,255,0.16)_inset,0_1px_2px_rgba(20,19,17,0.16)] hover:bg-[#272522]"
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          {isBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
          ) : justDone ? (
            <Check
              className="h-3.5 w-3.5 animate-[sheet-in_180ms_ease-out]"
              strokeWidth={2.3}
            />
          ) : (
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          <span>
            {exporting === "pdf"
              ? "Building PDF..."
              : exporting === "csv"
                ? "Building CSV..."
                : justDone === "pdf"
                  ? "PDF exported!"
                  : justDone === "csv"
                    ? "CSV exported!"
                    : "Export report"}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 opacity-80 transition-transform duration-200",
            open && "rotate-180"
          )}
          strokeWidth={1.85}
        />
      </button>

      {menuNode}
    </div>
  );
}
