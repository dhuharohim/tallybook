"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquareText,
  Receipt,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Users,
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
  type QaMessage,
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
  const [members, setMembers] = useState<string[]>(["Alex", "Sam", "Jordan"]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [qaMessages, setQaMessages] = useState<QaMessage[]>([]);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [byokKey, setByokKey] = useState("");
  const [isRefreshingFx, setIsRefreshingFx] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const counterRef = useRef(1);
  const fxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore saved workspace from localStorage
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
      if (saved.targetCurrency) setTargetCurrency(saved.targetCurrency);
      if (saved.policy) setPolicy(saved.policy);
      if (saved.members && saved.members.length > 0) setMembers(saved.members);
      if (saved.receipts && saved.receipts.length > 0) {
        const audited = auditAllReceipts(
          saved.receipts,
          saved.policy || DEFAULT_POLICY,
          saved.targetCurrency || "USD"
        );
        setReceipts(audited);
        setSelectedId(audited[0].id);
        counterRef.current = audited.length + 1;
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  // Persist workspace to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ receipts, targetCurrency, policy, members })
      );
    } catch {
      // Ignore quota errors on large previews
    }
  }, [receipts, targetCurrency, policy, members]);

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
    await refreshFxForItems(receipts, nextCurrency);
  };

  const processBatch = useCallback(
    async (
      files: Array<{ file: File; defaultPayer?: string }>
    ) => {
      if (files.length === 0) return;
      setBanner(null);

      const newJobs: ProcessingJob[] = files.map((item, idx) => ({
        id: `job-${Date.now()}-${idx}`,
        fileName: item.file.name,
        stage: "preparing",
      }));
      setJobs(newJobs);

      const updateJob = (
        jobId: string,
        patch: Partial<ProcessingJob>
      ) => {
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
            // Plan for when remote vision AI fails: browser Tesseract.js fallback
            updateJob(jobId, {
              stage: "extracting",
              detail: "OCR fallback…",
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

      // Concurrency of 2 keeps OpenRouter free-tier rate limits happy while staying fast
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
        setJobs((prev) =>
          prev.filter((j) => j.stage !== "done")
        );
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

  const handleTestDuplicate = async () => {
    if (receipts.length === 0) return;
    const first = receipts[0];
    // Clone with exact same fileHash so both exact-duplicate detection and UX flow trigger immediately
    const dupId = `R-${String(counterRef.current++).padStart(2, "0")}`;
    const dupRecord: ReceiptRecord = {
      ...first,
      id: dupId,
      excluded: false,
      userEditedFields: [],
      createdAt: new Date().toISOString(),
    };
    setReceipts((prev) => [...prev, dupRecord]);
    setSelectedId(dupId);
    setActiveTab("ledger");
    setBanner(
      `Re-uploaded ${first.fileName} as ${dupId} — duplicate warning triggered automatically.`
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

  const handleExportCsv = () => {
    const csv = generateCsvReport(auditedReceipts, summary);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tallybook-expense-report-${targetCurrency.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    await downloadPdfReport(auditedReceipts, summary, split);
  };

  const handleClearAll = () => {
    setReceipts([]);
    setSelectedId(null);
    setQaMessages([]);
    setBanner(null);
    counterRef.current = 1;
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      {/* Top Workbench Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E6EE] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#141923] text-white">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-[#141923]">
                Tallybook
              </h1>
              <p className="text-[11px] text-[#5A6475]">
                Multilingual receipt audit &amp; expense reports
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DAE5] bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#5A6475]">
              <span>Report currency</span>
              <select
                value={targetCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="bg-transparent font-mono font-semibold text-[#141923] focus:outline-none"
              >
                {SUPPORTED_TARGET_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              {isRefreshingFx && (
                <RefreshCw className="h-3 w-3 animate-spin text-[#1E4FD8]" />
              )}
            </label>

            <button
              type="button"
              onClick={() => setPolicyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DAE5] bg-white px-3 py-1.5 text-xs font-medium text-[#141923] transition hover:bg-[#F7F8FA]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#5A6475]" />
              Policy
              {policy.enabled && summary.policyViolationCount > 0 && (
                <span className="rounded-full bg-[#FEF3C7] px-1.5 py-0.2 font-mono text-[10px] text-[#B45309]">
                  {summary.policyViolationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DAE5] bg-white px-3 py-1.5 text-xs font-medium text-[#141923] transition hover:bg-[#F7F8FA] disabled:opacity-45"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
              Export CSV
            </button>

            <button
              type="button"
              disabled={auditedReceipts.length === 0}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141923] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#2A3241] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </button>

            {auditedReceipts.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                title="Clear current workspace"
                className="rounded-lg p-1.5 text-[#8A94A6] transition hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-4 px-4 py-5 sm:px-6">
        {banner && (
          <div className="flex items-center justify-between rounded-lg border border-[#1E4FD8]/25 bg-[#1E4FD8]/[0.06] px-4 py-2.5 text-xs text-[#141923]">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="ml-4 font-medium text-[#1E4FD8] hover:underline"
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

        {/* Hairline Ledger Summary Strip */}
        <div className="grid grid-cols-2 divide-y divide-[#E2E6EE] rounded-xl border border-[#E2E6EE] bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3">
            <div className="text-[11px] text-[#5A6475]">
              Report total ({targetCurrency})
            </div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141923]">
              {formatMoney(summary.totalConverted, targetCurrency)}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] text-[#5A6475]">
              Tax captured ({targetCurrency})
            </div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141923]">
              {formatMoney(summary.totalTaxConverted, targetCurrency)}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] text-[#5A6475]">Receipts</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141923]">
              {summary.includedCount}
              {summary.excludedCount > 0 && (
                <span className="ml-1.5 text-xs font-normal text-[#8A94A6]">
                  ({summary.excludedCount} excluded)
                </span>
              )}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] text-[#5A6475]">Audit flags</div>
            <div className="mt-0.5 flex items-baseline gap-2 font-mono text-lg font-semibold tabular-nums">
              <span
                className={
                  summary.errorFlagCount > 0
                    ? "text-[#B91C1C]"
                    : "text-[#15803D]"
                }
              >
                {summary.errorFlagCount} errors
              </span>
              <span className="text-xs font-normal text-[#B45309]">
                {summary.warningFlagCount} warn
              </span>
            </div>
          </div>

          <div className="col-span-2 px-4 py-3 sm:col-span-1">
            <div className="text-[11px] text-[#5A6475]">Policy alerts</div>
            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141923]">
              <span
                className={
                  summary.policyViolationCount > 0
                    ? "text-[#B45309]"
                    : "text-[#15803D]"
                }
              >
                {summary.policyViolationCount}
              </span>
            </div>
          </div>
        </div>

        {/* Main 2-Column Split Workbench */}
        <div className="grid items-start gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E2E6EE] bg-white p-1">
              {(
                [
                  { id: "ledger", label: "Expense ledger", icon: FileText },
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
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "bg-[#141923] text-white"
                        : "text-[#5A6475] hover:bg-[#F7F8FA] hover:text-[#141923]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === "ledger" && (
              <LedgerTable
                receipts={auditedReceipts}
                targetCurrency={targetCurrency}
                selectedId={selectedId}
                onSelect={(id) => setSelectedId(id)}
                onToggleExclude={(id) =>
                  setReceipts((prev) =>
                    prev.map((r) =>
                      r.id === id ? { ...r, excluded: !r.excluded } : r
                    )
                  )
                }
                onDelete={(id) => {
                  setReceipts((prev) => prev.filter((r) => r.id !== id));
                  if (selectedId === id) setSelectedId(null);
                }}
              />
            )}

            {activeTab === "qa" && (
              <SpendingQaPanel
                receipts={auditedReceipts}
                targetCurrency={targetCurrency}
                members={members}
                messages={qaMessages}
                onAddMessage={(msg) =>
                  setQaMessages((prev) => [...prev, msg])
                }
                onSelectReceipt={(id) => setSelectedId(id)}
                byokKey={byokKey}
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

          {/* Sticky Receipt Inspector */}
          <div className="lg:sticky lg:top-20 lg:col-span-4">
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
          </div>
        </div>
      </main>

      <PolicyModal
        open={policyOpen}
        targetCurrency={targetCurrency}
        policy={policy}
        byokKey={byokKey}
        onChangePolicy={setPolicy}
        onChangeByokKey={setByokKey}
        onClose={() => setPolicyOpen(false)}
      />
    </div>
  );
}
