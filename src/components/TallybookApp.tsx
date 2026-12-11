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
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import {
  AnimatedCurrencyValue,
  Badge,
  Button,
  Select,
  SlidingTabs,
  TallyCard,
  TallyMark,
} from "@/components/ui/primitives";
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

  const CATEGORY_SWATCHES = [
    "#0D5C46",
    "#B67B2A",
    "#2F5D8C",
    "#A84A32",
    "#6B655D",
    "#4B6B5C",
  ];

  const viewMeta: Record<ActiveTab, { title: string; subtitle: string }> = {
    ledger: {
      title: "Expense ledger",
      subtitle: "Verified line items, historical FX rates, and audit flags",
    },
    charts: {
      title: "Spending analytics",
      subtitle: "Weekly cashflow trends and category allocation",
    },
    split: {
      title: "Team split costs",
      subtitle: "Minimum transfers to settle shared expenses",
    },
  };

  return (
    <div className="bg-ledger-canvas min-h-screen text-[#141311] lg:flex">
      {/* Desktop Left Workspace Rail (Ramp / Mercury architecture) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[236px] lg:shrink-0 lg:flex-col lg:border-r lg:border-[rgba(20,19,17,0.09)] lg:bg-white">
        {/* Brand Header */}
        <div className="flex h-15 items-center justify-between border-b border-[rgba(20,19,17,0.08)] px-4">
          <div className="flex items-center gap-2.5">
            <TallyMark className="h-7 w-7" />
            <div>
              <div className="text-[15px] font-semibold leading-none tracking-[-0.02em] text-[#141311]">
                Tallybook
              </div>
              <div className="mt-0.5 font-mono text-[10px] tracking-[0.04em] text-[#7C766E]">
                EXPENSE LEDGER
              </div>
            </div>
          </div>
          <Badge variant="mono">{targetCurrency}</Badge>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div>
            <div className="mb-1.5 px-2.5 text-[11px] font-medium text-[#7C766E]">
              Workspace
            </div>
            <nav aria-label="Primary navigation" className="space-y-0.5">
              {(
                [
                  {
                    id: "ledger",
                    label: "Ledger",
                    icon: FileText,
                    count: auditedReceipts.length,
                  },
                  {
                    id: "charts",
                    label: "Summary charts",
                    icon: BarChart3,
                    count: 0,
                  },
                  {
                    id: "split",
                    label: "Split costs",
                    icon: Users,
                    count: split.transfers.length,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex h-9 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-[#EBF6F2] text-[#0D5C46]"
                        : "text-[#524E48] hover:bg-[#FAF8F4] hover:text-[#141311]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-[#0D5C46]" : "text-[#7C766E]"
                        }`}
                        strokeWidth={1.65}
                      />
                      {item.label}
                    </span>
                    {item.count > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${
                          active
                            ? "bg-white text-[#0D5C46] shadow-[0_1px_1px_rgba(13,92,70,0.08)]"
                            : "bg-[#F4F2EC] text-[#7C766E]"
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-[rgba(20,19,17,0.08)] pt-4">
            <div className="mb-1.5 px-2.5 text-[11px] font-medium text-[#7C766E]">
              Analyst
            </div>
            <button
              type="button"
              onClick={() => setQaOpen(true)}
              className="flex h-9 w-full cursor-pointer items-center justify-between rounded-lg border border-[#0D5C46]/20 bg-[#FAF8F4] px-2.5 text-[13px] font-medium text-[#141311] transition-colors duration-150 hover:border-[#0D5C46]/40 hover:bg-[#EBF6F2]/70"
            >
              <span className="inline-flex items-center gap-2.5">
                <MessageSquareText
                  className="h-4 w-4 text-[#0D5C46]"
                  strokeWidth={1.65}
                />
                Ask Tally AI
              </span>
              {qaStreaming ? (
                <span className="h-2 w-2 rounded-full bg-[#0D5C46]" />
              ) : (
                <span className="font-mono text-[10px] text-[#0D5C46]">
                  Live
                </span>
              )}
            </button>
          </div>

          <div className="space-y-3 border-t border-[rgba(20,19,17,0.08)] pt-4">
            <div className="px-2.5 text-[11px] font-medium text-[#7C766E]">
              Report controls
            </div>

            <div className="px-1">
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#524E48]">
                <span>Target currency</span>
                {isRefreshingFx && (
                  <RefreshCw
                    className="h-3 w-3 animate-spin text-[#0D5C46]"
                    strokeWidth={1.75}
                  />
                )}
              </div>
              <Select
                aria-label="Report currency"
                mono
                value={targetCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
              >
                {SUPPORTED_TARGET_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </div>

            <div className="px-1">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setPolicyOpen(true)}
                className="w-full justify-between"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal
                    className="h-3.5 w-3.5 text-[#524E48]"
                    strokeWidth={1.65}
                  />
                  Policy &amp; Key
                </span>
                {policy.enabled && summary.policyViolationCount > 0 ? (
                  <Badge variant="warning">{summary.policyViolationCount}</Badge>
                ) : (
                  <Badge variant={policy.enabled ? "success" : "neutral"}>
                    {policy.enabled ? "On" : "Off"}
                  </Badge>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Bottom Export & Reset Rail Footer */}
        <div className="space-y-2 border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] p-3">
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportCsv}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#524E48]" strokeWidth={1.65} />
              CSV
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportPdf}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
              PDF
            </Button>
          </div>

          {auditedReceipts.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleClearAll}
              className="w-full text-[#7C766E] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.65} />
              Clear workspace
            </Button>
          )}

          <div className="pt-1 text-center font-mono text-[10px] text-[#7C766E]">
            Historical FX · ECB / Frankfurter
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & Tablet Top Header (<lg) */}
        <header className="sticky top-0 z-30 border-b border-[rgba(20,19,17,0.09)] bg-white/95 backdrop-blur-sm lg:hidden">
          <div className="flex h-14 items-center justify-between gap-2 px-4">
            <div className="flex items-center gap-2.5">
              <TallyMark className="h-7 w-7" />
              <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[#141311]">
                Tallybook
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-[86px]">
                <Select
                  aria-label="Report currency"
                  mono
                  value={targetCurrency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="h-9"
                >
                  {SUPPORTED_TARGET_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle actions menu"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" strokeWidth={1.65} />
                ) : (
                  <Menu className="h-4 w-4" strokeWidth={1.65} />
                )}
              </Button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-4 py-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setPolicyOpen(true);
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#524E48]" strokeWidth={1.65} />
                  Policy &amp; Key
                  {policy.enabled && summary.policyViolationCount > 0 && (
                    <Badge variant="warning">
                      {summary.policyViolationCount}
                    </Badge>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={auditedReceipts.length === 0}
                  onClick={handleExportCsv}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#524E48]" strokeWidth={1.65} />
                  Export CSV
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={auditedReceipts.length === 0}
                  onClick={handleExportPdf}
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
                  Export PDF
                </Button>

                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  disabled={auditedReceipts.length === 0}
                  onClick={handleClearAll}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.65} />
                  Clear all
                </Button>
              </div>
            </div>
          )}
        </header>

        {/* Desktop Context Top Bar */}
        <div className="sticky top-0 z-20 hidden h-15 items-center justify-between border-b border-[rgba(20,19,17,0.08)] bg-white/85 px-6 backdrop-blur-sm lg:flex">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-[#141311]">
              {viewMeta[activeTab].title}
            </h1>
            <span className="text-[12px] text-[#7C766E]">
              {viewMeta[activeTab].subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isRefreshingFx && (
              <Badge variant="brand">
                <RefreshCw className="h-3 w-3 animate-spin" strokeWidth={1.75} />
                Updating {targetCurrency} FX
              </Badge>
            )}
            <Badge variant="neutral" dot>
              {summary.includedCount} included · {targetCurrency}
            </Badge>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1320px] flex-1 space-y-5 px-4 pt-4 pb-24 sm:px-6 sm:pt-5">
          {banner && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0D5C46]/25 bg-[#EBF6F2] px-4 py-3 text-[13px] text-[#141311]">
              <span>{banner}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="shrink-0 cursor-pointer text-[12px] font-semibold text-[#0D5C46] hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Asymmetric Financial Hero KPI Strip (Ramp + Tremor + Magic UI) */}
          <section
            aria-label="Report summary"
            className="grid gap-3.5 lg:grid-cols-12"
          >
            {/* Primary Hero Total Spend Card */}
            <TallyCard spotlight className="p-4 sm:p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#524E48]">
                  Total reportable spend
                </span>
                <Badge variant="brand">{targetCurrency}</Badge>
              </div>

              <div className="mt-2 flex items-baseline gap-2.5">
                <AnimatedCurrencyValue
                  value={summary.totalConverted}
                  formatter={(n) => formatMoney(n, targetCurrency)}
                  className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-[#141311] sm:text-[30px]"
                />
              </div>

              {/* Category Composition Micro-Bar */}
              <div className="mt-3.5">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  {summary.categories.length > 0 ? (
                    summary.categories.map((c, idx) => (
                      <div
                        key={c.category}
                        title={`${c.category}: ${c.sharePct}%`}
                        style={{
                          width: `${Math.max(3, c.sharePct)}%`,
                          backgroundColor:
                            CATEGORY_SWATCHES[idx % CATEGORY_SWATCHES.length],
                        }}
                        className="h-full border-r border-white/70 last:border-r-0 transition-all duration-300"
                      />
                    ))
                  ) : (
                    <div className="h-full w-full bg-[#EAE7DF]" />
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7C766E]">
                  <span className="font-mono tabular-nums">
                    Tax {formatMoney(summary.totalTaxConverted, targetCurrency)}
                  </span>
                  {summary.categories.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {summary.categories.slice(0, 3).map((c, idx) => (
                        <span
                          key={c.category}
                          className="inline-flex items-center gap-1 text-[#524E48]"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                CATEGORY_SWATCHES[
                                  idx % CATEGORY_SWATCHES.length
                                ],
                            }}
                          />
                          {c.category} {c.sharePct}%
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </TallyCard>

            {/* 3 Supporting Audit & Verification Tiles */}
            <div className="grid grid-cols-3 gap-3 lg:col-span-7">
              <TallyCard spotlight className="flex flex-col justify-between p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-medium text-[#524E48]">
                    Receipts
                  </span>
                  <FileText
                    className="hidden h-3.5 w-3.5 text-[#7C766E] sm:block"
                    strokeWidth={1.65}
                  />
                </div>
                <div className="my-2 font-mono text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#141311] sm:text-[26px]">
                  {summary.includedCount}
                  <span className="ml-1 text-[13px] font-normal text-[#7C766E]">
                    /{summary.totalCount}
                  </span>
                </div>
                <div className="text-[11px] leading-4 text-[#7C766E]">
                  {summary.unconvertedIncludedCount > 0 ? (
                    <span className="font-medium text-[#B45309]">
                      {summary.unconvertedIncludedCount} missing FX
                    </span>
                  ) : summary.excludedCount > 0 ? (
                    `${summary.excludedCount} excluded`
                  ) : (
                    "All included"
                  )}
                </div>
              </TallyCard>

              <TallyCard spotlight className="flex flex-col justify-between p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-medium text-[#524E48]">
                    Audit issues
                  </span>
                  <ShieldAlert
                    className={`hidden h-3.5 w-3.5 sm:block ${
                      summary.errorFlagCount > 0
                        ? "text-[#C82829]"
                        : "text-[#117A4B]"
                    }`}
                    strokeWidth={1.65}
                  />
                </div>
                <div
                  className={`my-2 font-mono text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[26px] ${
                    summary.errorFlagCount > 0
                      ? "text-[#C82829]"
                      : "text-[#117A4B]"
                  }`}
                >
                  {summary.errorFlagCount}
                </div>
                <div className="text-[11px] leading-4 text-[#7C766E]">
                  {summary.warningFlagCount} warning
                  {summary.warningFlagCount === 1 ? "" : "s"}
                </div>
              </TallyCard>

              <TallyCard spotlight className="flex flex-col justify-between p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-medium text-[#524E48]">
                    Policy
                  </span>
                  <ShieldCheck
                    className={`hidden h-3.5 w-3.5 sm:block ${
                      summary.policyViolationCount > 0
                        ? "text-[#B45309]"
                        : "text-[#0D5C46]"
                    }`}
                    strokeWidth={1.65}
                  />
                </div>
                <div
                  className={`my-2 font-mono text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[26px] ${
                    summary.policyViolationCount > 0
                      ? "text-[#B45309]"
                      : "text-[#141311]"
                  }`}
                >
                  {summary.policyViolationCount}
                </div>
                <div className="text-[11px] leading-4 text-[#7C766E]">
                  {!policy.enabled
                    ? "Rules paused"
                    : summary.policyViolationCount === 0
                      ? "All compliant"
                      : "Needs review"}
                </div>
              </TallyCard>
            </div>
          </section>

          {/* Batch Upload Dropzone with Magic UI Border Beam when busy */}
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

          {/* Main 2-Column Responsive Split Workbench */}
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-8">
              {/* Motion Primitives Sliding Pill Tabs */}
              <div className="flex items-center justify-between gap-2">
                <SlidingTabs
                  value={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      id: "ledger",
                      label: "Ledger",
                      icon: <FileText className="h-3.5 w-3.5" strokeWidth={1.65} />,
                      badge: auditedReceipts.length,
                    },
                    {
                      id: "charts",
                      label: "Charts",
                      icon: <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.65} />,
                    },
                    {
                      id: "split",
                      label: "Split costs",
                      icon: <Users className="h-3.5 w-3.5" strokeWidth={1.65} />,
                      badge: split.transfers.length,
                    },
                  ]}
                />

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setQaOpen(true)}
                  className="hidden text-[#0D5C46] hover:bg-[#EBF6F2] hover:text-[#084736] sm:inline-flex"
                >
                  <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Ask Tally AI
                </Button>
              </div>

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

            {/* Desktop Sticky Receipt Proof Sheet Inspector */}
            <aside className="hidden lg:sticky lg:top-[76px] lg:col-span-4 lg:block">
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
      </div>

      {/* Floating Tally AI Button (z-30, border beam when streaming) */}
      {!hideFab && (
        <button
          type="button"
          onClick={() => setQaOpen(true)}
          aria-label="Open Spending Analyst AI chat"
          className={`fixed right-4 bottom-5 z-30 inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-full border border-[#084736]/30 bg-[#141311] pl-2.5 pr-4 text-[13px] font-medium text-white shadow-[0_10px_28px_rgba(20,19,17,0.24),0_1px_0_rgba(255,255,255,0.14)_inset] transition-[background-color,transform] duration-150 hover:bg-[#0D5C46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46] focus-visible:ring-offset-2 active:scale-[0.97] sm:right-6 sm:bottom-6 ${
            qaStreaming ? "tb-border-beam" : ""
          }`}
        >
          <TallyMark className="h-7 w-7 rounded-full" inverted />
          <span>Ask Tally AI</span>
          {qaStreaming && (
            <span className="h-2 w-2 rounded-full bg-[#F4D799]" />
          )}
        </button>
      )}

      {/* Always-Mounted Slide-Over AI Analyst Drawer (z-40) */}
      <div
        aria-hidden={!qaOpen}
        className={`fixed inset-0 z-40 transition-opacity duration-200 ${
          qaOpen
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
      >
        <div
          onClick={() => setQaOpen(false)}
          className="absolute inset-0 bg-[#141311]/30 backdrop-blur-[1px] lg:bg-[#141311]/12 lg:backdrop-blur-none"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-label="Spending analyst chat"
          className={`absolute bottom-0 left-0 right-0 flex h-[90dvh] flex-col overflow-hidden rounded-t-2xl border border-[rgba(20,19,17,0.12)] bg-white shadow-[0_16px_44px_rgba(20,19,17,0.22)] transition-transform duration-200 ease-out lg:inset-y-0 lg:right-auto lg:h-full lg:w-[448px] lg:rounded-none lg:border-r ${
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

      {/* Mobile / Tablet Slide-Over Receipt Inspector Sheet (z-50) */}
      {mobileInspectorOpen && selectedReceipt && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-[#141311]/40 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileInspectorOpen(false)}
        >
          <div
            className="animate-sheet-in max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-[#F4F2EC] p-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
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
