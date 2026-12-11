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
import {
  makeCompactThumbnail,
  prepareReceiptFile,
  runTesseractFallback,
} from "@/lib/client-files";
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

type ActiveTab = "ledger" | "charts" | "split";

interface SampleManifestEntry {
  fileName: string;
  url: string;
  mimeType: string;
  defaultPayer?: string;
}

const STORAGE_KEY = "tallybook_state_v1";
const MAX_BATCH_FILES = 20;

function computeNextReceiptNumber(list: ReceiptRecord[]): number {
  let maxNum = 0;
  for (const r of list) {
    const n = Number(r.id.replace(/\D/g, ""));
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return maxNum + 1;
}

export function TallybookApp() {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [targetCurrency, setTargetCurrency] = useState<string>("USD");
  const [policy, setPolicy] = useState<SpendingPolicy>(DEFAULT_POLICY);
  const [policyCustomized, setPolicyCustomized] = useState(false);
  const [members, setMembers] = useState<string[]>(["Alex", "Sam", "Jordan"]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [qaOpen, setQaOpen] = useState(false);
  const [qaStreaming, setQaStreaming] = useState(false);
  const [chatResetKey, setChatResetKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [byokKey, setByokKey] = useState("");
  const [isRefreshingFx, setIsRefreshingFx] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const counterRef = useRef(1);
  const hasHydratedRef = useRef(false);
  const receiptsRef = useRef<ReceiptRecord[]>([]);
  const targetCurrencyRef = useRef<string>("USD");
  const fxTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const fxSeqRef = useRef(0);
  const fxAbortRef = useRef<AbortController | null>(null);
  const thumbnailsRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    receiptsRef.current = receipts;
  }, [receipts]);

  useEffect(() => {
    targetCurrencyRef.current = targetCurrency;
  }, [targetCurrency]);

  // Clean up pending FX timers / AbortController on unmount
  useEffect(() => {
    const timers = fxTimersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      fxAbortRef.current?.abort();
    };
  }, []);

  // Hydrate saved workspace from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          receipts?: ReceiptRecord[];
          targetCurrency?: string;
          policy?: SpendingPolicy;
          policyCustomized?: boolean;
          members?: string[];
        };
        const restoredCurrency = saved.targetCurrency || "USD";
        const isCustom = Boolean(saved.policyCustomized);
        let restoredPolicy =
          saved.policy || defaultPolicyForCurrency(restoredCurrency);
        if (
          !isCustom &&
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
        setTargetCurrency(restoredCurrency);
        targetCurrencyRef.current = restoredCurrency;
        setPolicy(restoredPolicy);
        setPolicyCustomized(isCustom);
        if (saved.members && saved.members.length > 0) setMembers(saved.members);
        if (saved.receipts && saved.receipts.length > 0) {
          setReceipts(saved.receipts);
          receiptsRef.current = saved.receipts;
          setSelectedId(saved.receipts[0].id);
          counterRef.current = computeNextReceiptNumber(saved.receipts);
        }
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      hasHydratedRef.current = true;
    }
  }, []);

  // Persist lean workspace (compact thumbnails only) so localStorage stays well under 5MB
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    let cancelled = false;

    const persist = async () => {
      const leanReceipts = await Promise.all(
        receipts.map(async (r) => {
          let thumb = thumbnailsRef.current.get(r.fileHash);
          if (thumb === undefined) {
            thumb = await makeCompactThumbnail(r.previewDataUrl);
            if (r.fileHash) thumbnailsRef.current.set(r.fileHash, thumb);
          }
          return { ...r, previewDataUrl: thumb };
        })
      );
      if (cancelled) return;
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            receipts: leanReceipts,
            targetCurrency,
            policy,
            policyCustomized,
            members,
          })
        );
      } catch {
        // Fallback: persist structured ledger without thumbnails if storage is tight
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              receipts: leanReceipts.map((r) => ({ ...r, previewDataUrl: "" })),
              targetCurrency,
              policy,
              policyCustomized,
              members,
            })
          );
        } catch {
          // Ignore quota errors
        }
      }
    };

    const timer = setTimeout(persist, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [receipts, targetCurrency, policy, policyCustomized, members]);

  // Centralized body scroll lock for mobile overlays & modal
  useEffect(() => {
    const anyOverlay = mobileInspectorOpen || policyOpen || qaOpen;
    if (!anyOverlay) return;
    const prev = document.body.style.overflow;
    if (
      policyOpen ||
      mobileInspectorOpen ||
      (qaOpen && typeof window !== "undefined" && window.innerWidth < 1024)
    ) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileInspectorOpen, policyOpen, qaOpen]);

  // Close Q&A drawer on Escape key
  useEffect(() => {
    if (!qaOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !policyOpen && !mobileInspectorOpen) {
        setQaOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qaOpen, policyOpen, mobileInspectorOpen]);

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
    async (
      items: ReceiptRecord[],
      nextCurrency: string,
      isFullCurrencySwitch = false
    ) => {
      if (items.length === 0) return;

      const reqId = ++fxSeqRef.current;
      if (isFullCurrencySwitch) {
        fxAbortRef.current?.abort();
      }
      const controller = new AbortController();
      if (isFullCurrencySwitch) {
        fxAbortRef.current = controller;
      }

      setIsRefreshingFx(true);
      try {
        const validItems = items.map((r) => ({
          id: r.id,
          total: r.total,
          tax: r.tax,
          from:
            r.currency && /^[A-Za-z]{3}$/.test(r.currency) ? r.currency : null,
          date: r.date,
        }));

        const res = await fetch("/api/fx", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            targetCurrency: nextCurrency,
            items: validItems,
          }),
        });

        // Ignore stale responses if a newer currency switch happened
        if (isFullCurrencySwitch && reqId !== fxSeqRef.current) return;

        if (!res.ok) {
          const itemIds = new Set(items.map((r) => r.id));
          setReceipts((prev) =>
            prev.map((r) =>
              itemIds.has(r.id)
                ? {
                    ...r,
                    fx: null,
                    fxError: `Could not refresh ${nextCurrency} exchange rate`,
                  }
                : r
            )
          );
          setBanner(
            `Exchange rate service returned HTTP ${res.status}. Stale conversions were cleared.`
          );
          return;
        }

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
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        const itemIds = new Set(items.map((r) => r.id));
        setReceipts((prev) =>
          prev.map((r) =>
            itemIds.has(r.id)
              ? { ...r, fx: null, fxError: "Network error fetching FX rate" }
              : r
          )
        );
      } finally {
        if (!isFullCurrencySwitch || reqId === fxSeqRef.current) {
          setIsRefreshingFx(false);
        }
      }
    },
    []
  );

  const handleCurrencyChange = async (nextCurrency: string) => {
    setTargetCurrency(nextCurrency);
    targetCurrencyRef.current = nextCurrency;
    if (!policyCustomized) {
      const scaled = defaultPolicyForCurrency(nextCurrency);
      setPolicy((prev) => ({
        ...prev,
        maxMealAmount: scaled.maxMealAmount,
        maxReceiptAmount: scaled.maxReceiptAmount,
      }));
    }
    await refreshFxForItems(receiptsRef.current, nextCurrency, true);
  };

  const processBatch = useCallback(
    async (files: Array<{ file: File; defaultPayer?: string }>) => {
      if (files.length === 0) return;
      if (files.length > MAX_BATCH_FILES) {
        setBanner(
          `Batch limited to ${MAX_BATCH_FILES} files at a time (${files.length} selected). Upload the remaining files in another batch.`
        );
      } else {
        setBanner(null);
      }
      const batch = files.slice(0, MAX_BATCH_FILES);

      const newJobs: ProcessingJob[] = batch.map((item, idx) => ({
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
          thumbnailsRef.current.set(prepared.fileHash, prepared.thumbnailDataUrl);

          const activeCurrency = targetCurrencyRef.current;

          updateJob(jobId, { stage: "extracting" });
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (byokKey.trim()) headers["x-openrouter-key"] = byokKey.trim();

          let extraction;
          let fx: ReceiptRecord["fx"] = null;
          let fxError: string | null = null;
          let modelUsed = "";

          const res = await fetch("/api/extract", {
            method: "POST",
            headers,
            body: JSON.stringify({
              imageDataUrl: prepared.imageDataUrl,
              fileName: prepared.fileName,
              targetCurrency: activeCurrency,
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
            extraction = await runTesseractFallback(
              prepared.imageDataUrl,
              prepared.textHint
            );
            modelUsed = prepared.textHint
              ? "pdf-text (local fallback)"
              : "tesseract.js (browser fallback)";

            if (extraction.total !== null && extraction.currency) {
              updateJob(jobId, { stage: "converting" });
              const fxRes = await fetch("/api/fx", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  targetCurrency: targetCurrencyRef.current,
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

          // If user switched report currency while this receipt was extracting, refresh FX immediately
          if (
            record.total !== null &&
            record.currency &&
            record.fx &&
            record.fx.to.toUpperCase() !==
              targetCurrencyRef.current.toUpperCase()
          ) {
            refreshFxForItems([record], targetCurrencyRef.current, false);
          }

          updateJob(jobId, {
            stage: "done",
            detail: extraction.isReadable
              ? extraction.merchant || receiptId
              : "Flagged unreadable",
          });
        } catch (err) {
          updateJob(jobId, {
            stage: "error",
            detail: err instanceof Error ? err.message.slice(0, 42) : "Error",
          });
        }
      };

      const concurrency = 2;
      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(concurrency, batch.length) },
        async () => {
          while (cursor < batch.length) {
            const i = cursor++;
            await processSingle(
              batch[i].file,
              newJobs[i].id,
              batch[i].defaultPayer
            );
          }
        }
      );
      await Promise.all(workers);

      setTimeout(() => {
        setJobs((prev) => prev.filter((j) => j.stage !== "done"));
      }, 4500);
    },
    [byokKey, members, refreshFxForItems]
  );

  const handleLoadSamples = async () => {
    try {
      const res = await fetch("/samples/manifest.json");
      if (!res.ok) throw new Error("Could not load sample manifest");
      const manifest = (await res.json()) as SampleManifestEntry[];
      const loadedFiles = await Promise.all(
        manifest.map(async (entry) => {
          const fileRes = await fetch(entry.url);
          if (!fileRes.ok) {
            throw new Error(`Failed to fetch sample ${entry.fileName}`);
          }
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
    setReceipts((prev) =>
      prev.map((r) => {
        if (r.id !== receiptId) return r;
        const nextEdited = editedField
          ? Array.from(new Set([...r.userEditedFields, editedField]))
          : r.userEditedFields;
        return {
          ...r,
          ...patch,
          userEditedFields: nextEdited,
        };
      })
    );

    if (needsFxRefresh) {
      const existing = fxTimersRef.current.get(receiptId);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        fxTimersRef.current.delete(receiptId);
        const latest = receiptsRef.current.find((r) => r.id === receiptId);
        if (latest) {
          refreshFxForItems([latest], targetCurrencyRef.current, false);
        }
      }, 350);
      fxTimersRef.current.set(receiptId, timer);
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
    try {
      await downloadPdfReport(auditedReceipts, summary, split);
      setMobileMenuOpen(false);
    } catch {
      setBanner("Could not generate PDF report. Please try Export CSV instead.");
    }
  };

  const handleClearAll = () => {
    for (const timer of fxTimersRef.current.values()) clearTimeout(timer);
    fxTimersRef.current.clear();
    fxAbortRef.current?.abort();
    fxSeqRef.current += 1;
    setIsRefreshingFx(false);
    setJobs([]);
    setReceipts([]);
    setSelectedId(null);
    setMobileInspectorOpen(false);
    setMobileMenuOpen(false);
    setBanner(null);
    setChatResetKey((k) => k + 1);
    counterRef.current = 1;
    thumbnailsRef.current.clear();
    localStorage.removeItem(STORAGE_KEY);
  };

  const hideFab = qaOpen || mobileInspectorOpen || policyOpen;

  return (
    <div className="min-h-screen bg-[#F6F5F2]">
      {/* Quiet 60px Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgba(23,22,20,0.09)] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-[60px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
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
              Policy &amp; Key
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
                Policy &amp; Key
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

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-5 pb-24 sm:px-6 sm:pt-6">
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

        {/* Balanced 4-Stat Ledger Strip */}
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
              {summary.unconvertedIncludedCount > 0
                ? `${summary.unconvertedIncludedCount} missing FX`
                : summary.excludedCount > 0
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
            {/* Clean 3-Tab Navigation Bar (AI Chat lives in Floating Drawer accessible from every view!) */}
            <nav
              aria-label="Report views"
              className="no-scrollbar flex items-center justify-between gap-2 overflow-x-auto rounded-xl border border-[rgba(23,22,20,0.09)] bg-white p-1.5 shadow-[0_1px_2px_rgba(23,22,20,0.04)]"
            >
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "ledger", label: "Ledger", icon: FileText },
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
              </div>

              <button
                type="button"
                onClick={() => setQaOpen(true)}
                className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-[#1B49C8] transition-colors duration-150 hover:bg-[#1B49C8]/[0.06] sm:inline-flex"
              >
                <MessageSquareText className="h-4 w-4" strokeWidth={1.5} />
                Ask AI
              </button>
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
                    prev.map((r) => {
                      const nextSplit = r.splitAmong.filter((m) => m !== name);
                      return {
                        ...r,
                        paidBy: r.paidBy === name ? nextMembers[0] : r.paidBy,
                        splitAmong:
                          nextSplit.length > 0 ? nextSplit : [...nextMembers],
                      };
                    })
                  );
                }}
                onUpdateReceiptSplit={(receiptId, patch) =>
                  handleUpdateField(receiptId, patch)
                }
              />
            )}
          </div>

          {/* Desktop Sticky Receipt Inspector (remains visible beside Left-anchored Q&A Drawer!) */}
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

      {/* Floating AI Analyst Button (z-30, hidden while any drawer/modal is open) */}
      {!hideFab && (
        <button
          type="button"
          onClick={() => setQaOpen(true)}
          aria-label="Open Spending Analyst AI chat"
          className="fixed right-4 bottom-5 z-30 inline-flex h-12 items-center gap-2.5 rounded-full bg-[#171614] px-4 text-[13px] font-medium text-white shadow-[0_8px_24px_rgba(23,22,20,0.22)] transition-[background-color,transform] duration-150 hover:bg-[#1B49C8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] active:scale-[0.97] sm:right-6 sm:bottom-6"
        >
          <MessageSquareText className="h-4 w-4" strokeWidth={1.5} />
          <span>Ask AI</span>
          {qaStreaming && (
            <span className="h-2 w-2 rounded-full bg-[#60A5FA]" />
          )}
        </button>
      )}

      {/* Always-Mounted Slide-Over AI Analyst Drawer (z-40)
          Desktop: Left-anchored so right-hand ReceiptInspector stays visible side-by-side when clicking citations!
          Mobile: Bottom sheet cleanly layered below Mobile ReceiptInspector (z-50). */}
      <div
        aria-hidden={!qaOpen}
        className={`fixed inset-0 z-40 transition-opacity duration-200 ${
          qaOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
      >
        {/* Subtle scrim (click outside to close; on desktop, pointer-events-none over right inspector? Keep simple scrim on mobile, light click-to-close on desktop) */}
        <div
          onClick={() => setQaOpen(false)}
          className="absolute inset-0 bg-[#171614]/30 lg:bg-[#171614]/12"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-label="Spending analyst chat"
          className={`absolute bottom-0 left-0 right-0 flex h-[90dvh] flex-col overflow-hidden rounded-t-2xl border border-[rgba(23,22,20,0.12)] bg-white shadow-[0_12px_36px_rgba(23,22,20,0.18)] transition-transform duration-200 ease-out lg:inset-y-0 lg:right-auto lg:h-full lg:w-[440px] lg:rounded-none lg:border-r ${
            qaOpen
              ? "translate-y-0 lg:translate-x-0"
              : "translate-y-full lg:translate-y-0 lg:-translate-x-full"
          }`}
        >
          <SpendingQaPanel
            receipts={auditedReceipts}
            targetCurrency={targetCurrency}
            members={members}
            onSelectReceipt={(id) => {
              openReceipt(id);
            }}
            byokKey={byokKey}
            isActive={qaOpen}
            resetKey={chatResetKey}
            onClose={() => setQaOpen(false)}
            onStreamingChange={setQaStreaming}
          />
        </div>
      </div>

      {/* Mobile / Tablet Slide-Over Receipt Inspector Sheet (z-50, layers cleanly ABOVE Q&A drawer!) */}
      {mobileInspectorOpen && selectedReceipt && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-[#171614]/40 lg:hidden"
          onClick={() => setMobileInspectorOpen(false)}
        >
          <div
            className="animate-sheet-in max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-[#F6F5F2] p-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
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

      {/* Policy & Key Modal (z-60) */}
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
