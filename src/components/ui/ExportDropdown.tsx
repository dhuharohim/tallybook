"use client";

import { useEffect, useRef, useState } from "react";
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
  onExportPdf: () => Promise<void> | void;
  align?: "left" | "right";
  direction?: "up" | "down";
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
}

export function ExportDropdown({
  disabled = false,
  onExportCsv,
  onExportPdf,
  align = "right",
  direction = "down",
  size = "sm",
  fullWidth = false,
  className,
}: ExportDropdownProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [justDone, setJustDone] = useState<"csv" | "pdf" | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const runCsv = async () => {
    setOpen(false);
    setExporting("csv");
    try {
      await new Promise((r) => setTimeout(r, 220));
      onExportCsv();
      setJustDone("csv");
      setTimeout(() => setJustDone(null), 1800);
    } finally {
      setExporting(null);
    }
  };

  const runPdf = async () => {
    setOpen(false);
    setExporting("pdf");
    try {
      await new Promise((r) => setTimeout(r, 180));
      await onExportPdf();
      setJustDone("pdf");
      setTimeout(() => setJustDone(null), 1800);
    } finally {
      setExporting(null);
    }
  };

  const isBusy = exporting !== null;

  return (
    <div
      ref={containerRef}
      className={cn("relative inline-block", fullWidth && "w-full", className)}
    >
      <button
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

      {/* Animated Dropdown Menu */}
      <div
        role="menu"
        className={cn(
          "absolute z-50 w-52 overflow-hidden rounded-xl border border-[rgba(20,19,17,0.14)] bg-white p-1.5 shadow-[0_14px_34px_rgba(20,19,17,0.18)] transition-[opacity,transform,visibility] duration-160 ease-[cubic-bezier(0.22,1,0.36,1)]",
          align === "right" ? "right-0" : "left-0",
          direction === "up"
            ? "bottom-full mb-1.5 origin-bottom"
            : "top-full mt-1.5 origin-top",
          open
            ? "pointer-events-auto visible translate-y-0 scale-100 opacity-100"
            : direction === "up"
              ? "pointer-events-none invisible translate-y-1.5 scale-[0.97] opacity-0"
              : "pointer-events-none invisible -translate-y-1.5 scale-[0.97] opacity-0"
        )}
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
      </div>
    </div>
  );
}
