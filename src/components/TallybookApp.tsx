"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  Menu,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { computeReportSummary } from "@/lib/analytics";
import { auditAllReceipts } from "@/lib/audit";
import { prepareReceiptFile, runTesseractFallback } from "@/lib/client-files";
import { downloadPdfReport, generateCsvReport } from "@/lib/export";
import { formatMoney } from "@/lib/fx";
import { computeSplitSettlement } from "@/lib/split";
import {
  DEFAULT_POLICY,
  SUPPORTED_TARGET_CURRENCIES,
  defaultPolicyForCurrency,
  type ReceiptRecord,
  type SpendingPolicy,
} from "@/lib/types";
import { LedgerTable } from "./LedgerTable";
import { PolicyModal } from "./PolicyModal";
import { ReceiptDropzone, type ProcessingJob } from "./ReceiptDropzone";
import { ReceiptInspector } from "./ReceiptInspector";
import { SpendingCharts } from "./SpendingCharts";
import { SpendingQaPanel } from "./SpendingQaPanel";
import { SplitCostsPanel } from "./SplitCostsPanel";

type ActiveTab = "ledger" | "qa" | "charts" | "split";

interface SampleManifestEntry {
  fileName: string;
  url: string;
  mimeType: string;
  label: string;
  defaultPayer?: string;
}

const STORAGE_KEY = "tallybook_state_v1";

export function TallybookApp() {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [targetCurrency, setTargetCurrency] = useState<string>("USD");
  const [policy, setPolicy] = useState<SpendingPolicy>(DEFAULT_POLICY);
  const [policyCustomized, setPolicyCustomized] = useState(false);
  const [members, setMembers] = useState<string[]>(["Alex", "Sam", "Jordan"]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [byokKey, setByokKey] = useState("");
  const [isRefreshingFx, setIsRefreshingFx] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const counterRef = useRef(1);
  const fxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        receipts?: ReceiptRecord[];
        targetCurrency?: string;
        policy?: SpendingPolicy;
        members?: string[];
      };
      const restoredCurrency = saved.targetCurrency || "USD";
      let restoredPolicy = saved.policy || defaultPolicyForCurrency(restoredCurrency);
      if (
        restoredCurrency !== "USD" &&
        restoredPolicy.maxMealAmount === DEFAULT_POLICY.maxMealAmount &&
        restoredPolicy.maxReceiptAmount === DEFAULT_POLICY.maxReceiptAmount
      ) {
        const scaled = defaultPolicyForCurrency(restoredCurrency);
        restoredPolicy = {
          ...restoredPolicy,
          maxMealAmount: scaled.maxMealAmount,
          maxReceiptAmount: scaled.maxReceiptAmount,
        };
      }
      if (saved.targetCurrency) setTargetCurrency(saved.targetCurrency);
      setPolicy(restoredPolicy);
      if (saved.members && saved.members.length > 0) setMembers(saved.members);
      if (saved.receipts && saved.receipts.length > 0) {
        const audited = auditAllReceipts(
          saved.receipts,
          restoredPolicy,
          restoredCurrency
        );
        setReceipts(audited);
        setSelectedId(audited[0].id);
        counterRef.current = audited.length + 1;
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ receipts, targetCurrency, policy, members })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [receipts, targetCurrency, policy, members]);

  // Lock background scroll when mobile inspector sheet is open
  useEffect(() => {
    if (!mobileInspectorOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileInspectorOpen]);

  const auditedReceipts = useMemo(
    () => auditAllReceipts(receipts, policy, targetCurrency),
    [receipts, policy, targetCurrency]
  );

  const summary = useMemo(
    () => computeReportSummary(auditedReceipts, targetCurrency),
    [auditedReceipts, targetCurrency]
  );

  const split = useMemo(
    () => computeSplitSettlement(auditedReceipts, members, targetCurrency),
    [auditedReceipts, members, targetCurrency]
  );

  const selectedReceipt = useMemo(
    () => auditedReceipts.find((r) => r.id === selectedId) ?? null,
    [auditedReceipts, selectedId]
  );

  const isBusy = jobs.some(
    (j) =>
      j.stage === "preparing" ||
      j.stage === "extracting" ||
      j.stage === "converting"
  );

  const openReceipt = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileInspectorOpen(true);
    }
  };

  const refreshFxForItems = useCallback(
    async (items: ReceiptRecord[], nextCurrency: string) => {
      if (items.length === 0) return;
      setIsRefreshingFx(true);
      try {
        const res = await fetch("/api/fx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetCurrency: nextCurrency,
            items: items.map((r) => ({
              id: r.id,
              total: r.total,
              tax: r.tax,
              from: r.currency,
              date: r.date,
            })),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          results: Record<
            string,
            { fx: ReceiptRecord["fx"]; fxError: string | null }
          >;
        };
        setReceipts((prev) =>
          prev.map((r) => {
            const updated = data.results[r.id];
            if (!updated) return r;
            return { ...r, fx: updated.fx, fxError: updated.fxError };
          })
        );
      } finally {
        setIsRefreshingFx(false);
      }
    },
    []
  );

  const handleCurrencyChange = async (nextCurrency: string) => {
    setTargetCurrency(nextCurrency);
    if (!policyCustomized) {
      const scaled = defaultPolicyForCurrency(nextCurrency);
      setPolicy((prev) => ({
        ...prev,
        maxMealAmount: scaled.maxMealAmount,
        maxReceiptAmount: scaled.maxReceiptAmount,
      }));
    }
    await refreshFxForItems(receipts, nextCurrency);
  };

  const processBatch = useCallback(
    async (files: Array<{ file: File; defaultPayer?: string }>) => {
      if (files.length === 0) return;
      setBanner(null);

      const newJobs: ProcessingJob[] = files.map((item, idx) => ({
        id: `job-${Date.now()}-${idx}`,
        fileName: item.file.name,
        stage: "preparing",
      }));
      setJobs(newJobs);

      const updateJob = (jobId: string, patch: Partial<ProcessingJob>) => {
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j))
        );
      };

      const processSingle = async (
        file: File,
        jobId: string,
        defaultPayer?: string
      ) => {
        try {
          updateJob(jobId, { stage: "preparing" });
          const prepared = await prepareReceiptFile(file);

          updateJob(jobId, { stage: "extracting" });
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (byokKey.trim()) headers["x-openrouter-key"] = byokKey.trim();

          let extraction;
          let fx = null;
          let fxError: string | null = null;
          let modelUsed = "";
          let method: ReceiptRecord["extractionMethod"] = "openrouter-vision";

          const res = await fetch("/api/extract", {
            method: "POST",
            headers,
            body: JSON.stringify({
              imageDataUrl: prepared.imageDataUrl,
              fileName: prepared.fileName,
              targetCurrency,
              ocrTextHint: prepared.textHint,
            }),
          });

          if (res.ok) {
            const data = await res.json();
            extraction = data.extraction;
            fx = data.fx;
            fxError = data.fxError;
            modelUsed = data.modelUsed;
          } else {
            updateJob(jobId, {
              stage: "extracting",
              detail: "OCR fallback",
            });
            extraction = await runTesseractFallback(prepared.imageDataUrl);
            modelUsed = "tesseract.js (browser fallback)";
            method = "tesseract-fallback";

            if (extraction.total !== null && extraction.currency) {
              updateJob(jobId, { stage: "converting" });
              const fxRes = await fetch("/api/fx", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  targetCurrency,
                  items: [
                    {
                      id: "single",
                      total: extraction.total,
                      tax: extraction.tax,
                      from: extraction.currency,
                      date: extraction.date,
                    },
                  ],
                }),
              });
              if (fxRes.ok) {
                const fxData = await fxRes.json();
                fx = fxData.results?.single?.fx ?? null;
                fxError = fxData.results?.single?.fxError ?? null;
              }
            }
          }

          const receiptId = `R-${String(counterRef.current++).padStart(2, "0")}`;
          const payer =
            defaultPayer && members.includes(defaultPayer)
              ? defaultPayer
              : members[0] || "Alex";

          const record: ReceiptRecord = {
            id: receiptId,
            fileName: prepared.fileName,
            fileType: prepared.fileType,
            fileHash: prepared.fileHash,
            previewDataUrl: prepared.imageDataUrl,
            sourceLanguage: extraction.sourceLanguage ?? null,
            extractionModel: modelUsed,
            extractionMethod: method,
            isReadable: extraction.isReadable,
            readabilityScore: extraction.readabilityScore,
            readabilityNote: extraction.readabilityNote ?? null,
            merchant: extraction.merchant ?? null,
            date: extraction.date ?? null,
            total: extraction.total ?? null,
            subtotal: extraction.subtotal ?? null,
            tax: extraction.tax ?? null,
            currency: extraction.currency ?? null,
            category: extraction.category ?? null,
            lineItems: extraction.lineItems ?? [],
            confidence: extraction.confidence,
            userEditedFields: [],
            excluded: false,
            fx,
            fxError,
            flags: [],
            paidBy: payer,
            splitAmong: [...members],
            createdAt: new Date().toISOString(),
          };

          setReceipts((prev) => [...prev, record]);
          setSelectedId((prev) => prev ?? receiptId);
          updateJob(jobId, {
            stage: "done",
            detail: extraction.isReadable
              ? extraction.merchant || receiptId
              : "Flagged unreadable",
          });
        } catch (err) {
          updateJob(jobId, {
            stage: "error",
            detail: err instanceof Error ? err.message.slice(0, 40) : "Error",
          });
        }
      };

      const concurrency = 2;
      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(concurrency, files.length) },
        async () => {
          while (cursor < files.length) {
            const i = cursor++;
            await processSingle(
              files[i].file,
              newJobs[i].id,
              files[i].defaultPayer
            );
          }
        }
      );
      await Promise.all(workers);

      setTimeout(() => {
        setJobs((prev) => prev.filter((j) => j.stage !== "done"));
      }, 4500);
    },
    [byokKey, members, targetCurrency]
  );

  const handleLoadSamples = async () => {
    try {
      const res = await fetch("/samples/manifest.json");
      if (!res.ok) throw new Error("Could not load sample manifest");
      const manifest = (await res.json()) as SampleManifestEntry[];
      const loadedFiles = await Promise.all(
        manifest.map(async (entry) => {
          const fileRes = await fetch(entry.url);
          const blob = await fileRes.blob();
          return {
            file: new File([blob], entry.fileName, { type: entry.mimeType }),
            defaultPayer: entry.defaultPayer,
          };
        })
      );
      await processBatch(loadedFiles);
    } catch (err) {
      setBanner(
        err instanceof Error ? err.message : "Failed to load sample receipts"
      );
    }
  };

  const handleTestDuplicate = () => {
    if (receipts.length === 0) return;
    const first = receipts[0];
    const dupId = `R-${String(counterRef.current++).padStart(2, "0")}`;
    const dupRecord: ReceiptRecord = {
      ...first,
      id: dupId,
      excluded: false,
      userEditedFields: [],
      createdAt: new Date().toISOString(),
    };
    setReceipts((prev) => [...prev, dupRecord]);
    setActiveTab("ledger");
    openReceipt(dupId);
    setBanner(
      `Re-uploaded ${first.fileName} as ${dupId}. Duplicate warning triggered`
    );
  };

  const handleUpdateField = (
    receiptId: string,
    patch: Partial<ReceiptRecord>,
    editedField?: string,
    needsFxRefresh?: boolean
  ) => {
    let updatedTarget: ReceiptRecord | null = null;
    setReceipts((prev) =>
      prev.map((r) => {
        if (r.id !== receiptId) return r;
        const nextEdited = editedField
          ? Array.from(new Set([...r.userEditedFields, editedField]))
          : r.userEditedFields;
        const next: ReceiptRecord = {
          ...r,
          ...patch,
          userEditedFields: nextEdited,
        };
        updatedTarget = next;
        return next;
      })
    );

    if (needsFxRefresh) {
      if (fxTimerRef.current) clearTimeout(fxTimerRef.current);
      fxTimerRef.current = setTimeout(() => {
        if (updatedTarget) {
          refreshFxForItems([updatedTarget], targetCurrency);
        }
      }, 350);
    }
  };

  const handleToggleExclude = (id: string) => {
    setReceipts((prev) =>
      prev.map((r) => (r.id === id ? { ...r, excluded: !r.excluded } : r))
    );
  };

  const handleDeleteReceipt = (id: string) => {
    setReceipts((prev) => prev.filter((r) => r.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      setMobileInspectorOpen(false);
    }
  };

  const handleExportCsv = () => {
    const csv = generateCsvReport(auditedReceipts, summary);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tallybook-expense-report-${targetCurrency.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMobileMenuOpen(false);
  };

  const handleExportPdf = async () => {
    await downloadPdfReport(auditedReceipts, summary, split);
    setMobileMenuOpen(false);
  };

  const handleClearAll = () => {
    setReceipts([]);
    setSelectedId(null);
    setMobileInspectorOpen(false);
    setMobileMenuOpen(false);
    setBanner(null);
    counterRef.current = 1;
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <div className="min-h-screen bg-[#F6F5F2]">
      {/* Quiet 60px Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgba(23,22,20,0.09)] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-[60px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Flat wordmark + simple mark */}
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-[#171614] font-mono text-[13px] font-medium text-white"
            >
              T
            </span>
            <h1 className="text-[16px] font-semibold leading-none text-[#171614]">
              Tallybook
            </h1>
          </div>

          {/* Desktop Controls */}
          <div className="hidden items-center gap-2 md:flex">
            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-[rgba(23,22,20,0.12)] bg-[#F6F5F2] px-3 text-[13px] text-[#57534E]">
              <span>Currency</span>
              <select
                value={targetCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="bg-transparent font-mono font-medium text-[#171614] focus:outline-none"
              >
                {SUPPORTED_TARGET_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              {isRefreshingFx && (
                <RefreshCw
                  className="h-4 w-4 animate-spin text-[#1B49C8]"
                  strokeWidth={1.5}
                />
              )}
            </label>

            <button
              type="button"
              onClick={() => setPolicyOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[rgba(23,22,20,0.12)] bg-white px-3 text-[13px] font-medium text-[#171614] transition-colors duration-150 hover:bg-[#F6F5F2]"
            >
              <SlidersHorizontal
                className="h-4 w-4 text-[#57534E]"
                strokeWidth={1.5}
              />
              Policy
              {policy.enabled && summary.policyViolationCount > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[#B45309]">
                  {summary.policyViolationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[rgba(23,22,20,0.12)] bg-white px-3 text-[13px] font-medium text-[#171614] transition-colors duration-150 hover:bg-[#F6F5F2] disabled:opacity-45"
            >
              <FileSpreadsheet
                className="h-4 w-4 text-[#57534E]"
                strokeWidth={1.5}
              />
              Export CSV
            </button>

            <button
              type="button"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportPdf}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#171614] px-3.5 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#2E2C28] active:scale-[0.98] disabled:opacity-45"
            >
              <Download className="h-4 w-4" strokeWidth={1.5} />
              Export PDF
            </button>

            {auditedReceipts.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                title="Clear workspace"
                aria-label="Clear workspace"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#78716C] transition-colors duration-150 hover:bg-[#FEF2F2] hover:text-[#DC2626]"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
              </button>
            )}
          </div>

          {/* Mobile Compact Header Actions */}
          <div className="flex items-center gap-2 md:hidden">
            <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(23,22,20,0.12)] bg-[#F6F5F2] px-2.5 text-[12px] text-[#57534E]">
              <select
                aria-label="Report currency"
                value={targetCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="bg-transparent font-mono font-medium text-[#171614] focus:outline-none"
              >
                {SUPPORTED_TARGET_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              {isRefreshingFx && (
                <RefreshCw
                  className="h-3.5 w-3.5 animate-spin text-[#1B49C8]"
                  strokeWidth={1.5}
                />
              )}
            </label>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle actions menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(23,22,20,0.12)] bg-white text-[#171614]"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Collapsed Actions Bar */}
        {mobileMenuOpen && (
          <div className="border-t border-[rgba(23,22,20,0.08)] bg-white px-4 py-3 md:hidden">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPolicyOpen(true);
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[rgba(23,22,20,0.12)] bg-[#F6F5F2] text-[13px] font-medium text-[#171614]"
              >
                <SlidersHorizontal
                  className="h-4 w-4 text-[#57534E]"
                  strokeWidth={1.5}
                />
                Policy
                {policy.enabled && summary.policyViolationCount > 0 && (
                  <span className="font-mono text-[12px] text-[#B45309]">
                    {summary.policyViolationCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={auditedReceipts.length === 0}
                onClick={handleExportCsv}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[rgba(23,22,20,0.12)] bg-white text-[13px] font-medium text-[#171614] disabled:opacity-45"
              >
                <FileSpreadsheet
                  className="h-4 w-4 text-[#57534E]"
                  strokeWidth={1.5}
                />
                Export CSV
              </button>

              <button
                type="button"
                disabled={auditedReceipts.length === 0}
                onClick={handleExportPdf}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#171614] text-[13px] font-medium text-white disabled:opacity-45"
              >
                <Download className="h-4 w-4" strokeWidth={1.5} />
                Export PDF
              </button>

              <button
                type="button"
                disabled={auditedReceipts.length === 0}
                onClick={handleClearAll}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] text-[13px] font-medium text-[#DC2626] disabled:opacity-45"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                Clear all
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6 sm:py-6">
        {banner && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#1B49C8]/25 bg-white px-4 py-3 text-[13px] text-[#171614]">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="shrink-0 font-medium text-[#1B49C8] hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Batch Upload Dropzone */}
        <ReceiptDropzone
          onFilesSelected={(files) =>
            processBatch(files.map((file) => ({ file })))
          }
          onLoadSamples={handleLoadSamples}
          onTestDuplicate={handleTestDuplicate}
          hasReceipts={auditedReceipts.length > 0}
          isBusy={isBusy}
          jobs={jobs}
        />

        {/* Balanced 4-Stat Ledger Strip (2x2 on mobile, 4-across on desktop, numbers only) */}
        <section
          aria-label="Report summary"
          className="grid grid-cols-2 divide-y divide-[rgba(23,22,20,0.08)] rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <div className="border-r border-[rgba(23,22,20,0.08)] p-4 sm:p-5 lg:border-r-0">
            <div className="text-[12px] text-[#57534E]">
              Report total ({targetCurrency})
            </div>
            <div className="mt-1.5 font-mono text-[22px] font-medium leading-none tabular-nums text-[#171614] sm:text-[26px]">
              {formatMoney(summary.totalConverted, targetCurrency)}
            </div>
            <div className="mt-1.5 font-mono text-[12px] tabular-nums text-[#78716C]">
              Tax {formatMoney(summary.totalTaxConverted, targetCurrency)}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-[12px] text-[#57534E]">Included receipts</div>
            <div className="mt-1.5 font-mono text-[22px] font-medium leading-none tabular-nums text-[#171614] sm:text-[26px]">
              {summary.includedCount}
            </div>
            <div className="mt-1.5 text-[12px] text-[#78716C]">
              {summary.excludedCount > 0
                ? `${summary.excludedCount} excluded from totals`
                : `${summary.totalCount} uploaded`}
            </div>
          </div>

          <div className="border-r border-[rgba(23,22,20,0.08)] p-4 sm:p-5 lg:border-r-0">
            <div className="text-[12px] text-[#57534E]">Audit issues</div>
            <div
              className={`mt-1.5 font-mono text-[22px] font-medium leading-none tabular-nums sm:text-[26px] ${
                summary.errorFlagCount > 0 ? "text-[#DC2626]" : "text-[#15803D]"
              }`}
            >
              {summary.errorFlagCount}
            </div>
            <div className="mt-1.5 text-[12px] text-[#78716C]">
              {summary.warningFlagCount} warnings to review
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-[12px] text-[#57534E]">Policy alerts</div>
            <div
              className={`mt-1.5 font-mono text-[22px] font-medium leading-none tabular-nums sm:text-[26px] ${
                summary.policyViolationCount > 0
                  ? "text-[#B45309]"
                  : "text-[#171614]"
              }`}
            >
              {summary.policyViolationCount}
            </div>
            <div className="mt-1.5 text-[12px] text-[#78716C]">
              {policy.enabled ? "Active rules checked" : "Policy paused"}
            </div>
          </div>
        </section>

        {/* Main 2-Column Responsive Split Workbench */}
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-8">
            {/* Segmented Tab Bar (scrollable cleanly on small phones) */}
            <nav
              aria-label="Report views"
              className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-1.5 shadow-[0_1px_2px_rgba(23,22,20,0.04)]"
            >
              {(
                [
                  { id: "ledger", label: "Ledger", icon: FileText },
                  { id: "qa", label: "Spending Q&A", icon: MessageSquareText },
                  { id: "charts", label: "Summary charts", icon: BarChart3 },
                  { id: "split", label: "Split costs", icon: Users },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] ${
                      active
                        ? "bg-[#171614] text-white"
                        : "text-[#57534E] hover:bg-[#F6F5F2] hover:text-[#171614]"
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {activeTab === "ledger" && (
              <LedgerTable
                receipts={auditedReceipts}
                targetCurrency={targetCurrency}
                selectedId={selectedId}
                onSelect={openReceipt}
                onToggleExclude={handleToggleExclude}
                onDelete={handleDeleteReceipt}
              />
            )}

            <div className={activeTab === "qa" ? "block" : "hidden"}>
              <SpendingQaPanel
                receipts={auditedReceipts}
                targetCurrency={targetCurrency}
                members={members}
                onSelectReceipt={openReceipt}
                byokKey={byokKey}
                isActive={activeTab === "qa"}
              />
            </div>

            {activeTab === "charts" && <SpendingCharts summary={summary} />}

            {activeTab === "split" && (
              <SplitCostsPanel
                receipts={auditedReceipts}
                members={members}
                split={split}
                onAddMember={(name) => {
                  if (members.includes(name)) return;
                  setMembers((prev) => [...prev, name]);
                }}
                onRemoveMember={(name) => {
                  if (members.length <= 1) return;
                  const nextMembers = members.filter((m) => m !== name);
                  setMembers(nextMembers);
                  setReceipts((prev) =>
                    prev.map((r) => ({
                      ...r,
                      paidBy: r.paidBy === name ? nextMembers[0] : r.paidBy,
                      splitAmong: r.splitAmong.filter((m) => m !== name),
                    }))
                  );
                }}
                onUpdateReceiptSplit={(receiptId, patch) =>
                  handleUpdateField(receiptId, patch)
                }
              />
            )}
          </div>

          {/* Desktop Sticky Receipt Inspector */}
          <aside className="hidden lg:sticky lg:top-20 lg:col-span-4 lg:block">
            <ReceiptInspector
              receipt={selectedReceipt}
              targetCurrency={targetCurrency}
              members={members}
              isUpdatingFx={isRefreshingFx}
              onUpdateField={handleUpdateField}
              onJumpToReceipt={(id) => {
                setSelectedId(id);
                setActiveTab("ledger");
              }}
            />
          </aside>
        </div>
      </main>

      {/* Mobile / Tablet Slide-Over Receipt Inspector Sheet (< lg) */}
      {mobileInspectorOpen && selectedReceipt && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-[#171614]/40 lg:hidden"
          onClick={() => setMobileInspectorOpen(false)}
        >
          <div
            className="animate-sheet-in max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-[#F6F5F2] p-3 pb-6"
            onClick={(e) => e.stopPropagation()}
          >
            <ReceiptInspector
              receipt={selectedReceipt}
              targetCurrency={targetCurrency}
              members={members}
              isUpdatingFx={isRefreshingFx}
              onUpdateField={handleUpdateField}
              onJumpToReceipt={(id) => {
                setSelectedId(id);
                setActiveTab("ledger");
              }}
              onToggleExclude={handleToggleExclude}
              onDelete={handleDeleteReceipt}
              onCloseMobile={() => setMobileInspectorOpen(false)}
            />
          </div>
        </div>
      )}

      <PolicyModal
        open={policyOpen}
        targetCurrency={targetCurrency}
        policy={policy}
        byokKey={byokKey}
        onChangePolicy={(next) => {
          setPolicyCustomized(true);
          setPolicy(next);
        }}
        onChangeByokKey={setByokKey}
        onClose={() => setPolicyOpen(false)}
      />
    </div>
  );
}
