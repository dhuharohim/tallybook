"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  FileText,
  History,
  LayoutDashboard,
  Loader2,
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
import { CurrencyPicker } from "@/components/ui/CurrencyPicker";
import { ExportDropdown } from "@/components/ui/ExportDropdown";
import {
  AnimatedCurrencyValue,
  AnimatedOverlay,
  Badge,
  Button,
  ConfirmModal,
  hasActiveOverlay,
  SlidingTabs,
  TallyCard,
  TallyMark,
} from "@/components/ui/primitives";
import { computeReportSummary } from "@/lib/analytics";
import { auditAllReceipts } from "@/lib/audit";
import {
  computeReceiptFieldDiffs,
  createChangeLogEntry,
} from "@/lib/changelog";
import {
  makeCompactThumbnail,
  prepareReceiptFile,
  runTesseractFallback,
} from "@/lib/client-files";
import { downloadPdfReport, generateCsvReport } from "@/lib/export";
import { formatMoney, getMatchingFx, roundCurrency } from "@/lib/fx";
import {
  clearPendingJobs,
  loadPendingJobs,
  removePendingJob,
  savePendingJobs,
  type PersistedPendingJob,
} from "@/lib/job-store";
import { computeSplitSettlement } from "@/lib/split";
import {
  DEFAULT_CUSTOM_FLAG_KEYWORDS,
  DEFAULT_POLICY,
  defaultPolicyForCurrency,
  type DocumentChangeLog,
  type ReceiptRecord,
  type SpendingPolicy,
} from "@/lib/types";
import { AuditLogPanel } from "./AuditLogPanel";
import { LedgerTable } from "./LedgerTable";
import { ReceiptDropzone, type ProcessingJob } from "./ReceiptDropzone";
import { ReceiptInspector } from "./ReceiptInspector";
import { SettingsPage, type ActiveFxPair } from "./SettingsPage";
import { SpendingCharts } from "./SpendingCharts";
import { SpendingQaPanel } from "./SpendingQaPanel";
import { SplitCostsPanel } from "./SplitCostsPanel";

type ActivePage = "dashboard" | "split" | "settings";
type ActiveTab = "ledger" | "charts" | "audit";

interface SampleManifestEntry {
  fileName: string;
  url: string;
  mimeType: string;
  defaultPayer?: string;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
}

const STORAGE_KEY = "tallybook_state_v1";
const MAX_BATCH_FILES = 30;
const FX_CHUNK_SIZE = 40;

function isValidHydratedReceipt(raw: unknown): raw is ReceiptRecord {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Partial<ReceiptRecord>;
  return (
    typeof r.id === "string" &&
    typeof r.fileName === "string" &&
    Array.isArray(r.lineItems) &&
    Array.isArray(r.flags) &&
    Array.isArray(r.userEditedFields) &&
    Array.isArray(r.splitAmong) &&
    Boolean(r.confidence && typeof r.confidence === "object")
  );
}

const CATEGORY_SWATCHES = [
  "#F4D799",
  "#5EEAD4",
  "#93C5FD",
  "#FDA4AF",
  "#D6D3D1",
  "#A7F3D0",
];

function computeNextReceiptNumber(list: ReceiptRecord[]): number {
  let maxNum = 0;
  for (const r of list) {
    const n = Number(r.id.replace(/\D/g, ""));
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return maxNum + 1;
}

export function TallybookApp() {
  const [isHydrating, setIsHydrating] = useState(true);
  const [activePage, setActivePage] = useState<ActivePage>("dashboard");
  const [activeTab, setActiveTab] = useState<ActiveTab>("ledger");
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [targetCurrency, setTargetCurrency] = useState<string>("USD");
  const [agreedRates, setAgreedRates] = useState<Record<string, number>>({});
  const [policy, setPolicy] = useState<SpendingPolicy>(DEFAULT_POLICY);
  const [policyCustomized, setPolicyCustomized] = useState(false);
  const [members, setMembers] = useState<string[]>(["Alex", "Sam", "Jordan"]);
  const [activeUser, setActiveUser] = useState<string>("Alex");
  const [changeLogs, setChangeLogs] = useState<DocumentChangeLog[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [qaOpen, setQaOpen] = useState(false);
  const [qaExpanded, setQaExpanded] = useState(false);
  const [qaStreaming, setQaStreaming] = useState(false);
  const [chatResetKey, setChatResetKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [isRefreshingFx, setIsRefreshingFx] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] =
    useState<ConfirmDialogState | null>(null);

  const counterRef = useRef(1);
  const hasHydratedRef = useRef(false);
  const isUnloadingRef = useRef(false);
  const receiptsRef = useRef<ReceiptRecord[]>([]);
  const targetCurrencyRef = useRef<string>("USD");
  const agreedRatesRef = useRef<Record<string, number>>({});
  const policyRef = useRef<SpendingPolicy>(DEFAULT_POLICY);
  const policyCustomizedRef = useRef(false);
  const membersRef = useRef<string[]>(["Alex", "Sam", "Jordan"]);
  const activeUserRef = useRef<string>("Alex");
  const changeLogsRef = useRef<DocumentChangeLog[]>([]);
  const fullFxSeqRef = useRef(0);
  const receiptFxSeqRef = useRef<Map<string, number>>(new Map());
  const activeFxCountRef = useRef(0);
  const fxControllersRef = useRef<Set<AbortController>>(new Set());
  const workspaceEpochRef = useRef(0);
  const extractAbortRef = useRef<AbortController | null>(null);
  const isLoadingSamplesRef = useRef(false);
  const thumbnailsRef = useRef<Map<string, string>>(new Map());
  const isResumingRef = useRef(false);

  useEffect(() => {
    receiptsRef.current = receipts;
  }, [receipts]);

  useEffect(() => {
    targetCurrencyRef.current = targetCurrency;
  }, [targetCurrency]);

  useEffect(() => {
    agreedRatesRef.current = agreedRates;
  }, [agreedRates]);

  useEffect(() => {
    policyRef.current = policy;
  }, [policy]);

  useEffect(() => {
    policyCustomizedRef.current = policyCustomized;
  }, [policyCustomized]);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    activeUserRef.current = activeUser;
  }, [activeUser]);

  useEffect(() => {
    changeLogsRef.current = changeLogs;
  }, [changeLogs]);

  const appendWorkspaceLog = useCallback((entry: DocumentChangeLog) => {
    setChangeLogs((prev) => {
      const next = [entry, ...prev].slice(0, 500);
      changeLogsRef.current = next;
      return next;
    });
  }, []);

  // Track page unload/refresh so aborted fetches NEVER delete pending IndexedDB jobs
  useEffect(() => {
    const markUnloading = () => {
      isUnloadingRef.current = true;
    };
    window.addEventListener("beforeunload", markUnloading);
    window.addEventListener("pagehide", markUnloading);
    return () => {
      window.removeEventListener("beforeunload", markUnloading);
      window.removeEventListener("pagehide", markUnloading);
    };
  }, []);

  useEffect(() => {
    const controllers = fxControllersRef.current;
    return () => {
      for (const c of controllers) c.abort();
      controllers.clear();
      extractAbortRef.current?.abort();
    };
  }, []);

  const flushWorkspaceSync = useCallback(
    (nextReceipts: ReceiptRecord[]): boolean => {
      const leanReceipts = nextReceipts.map((r) => ({
        ...r,
        previewDataUrl:
          thumbnailsRef.current.get(r.fileHash) ??
          (r.previewDataUrl.length <= 45_000 ? r.previewDataUrl : ""),
      }));
      const payload = {
        receipts: leanReceipts,
        targetCurrency: targetCurrencyRef.current,
        agreedRates: agreedRatesRef.current,
        policy: policyRef.current,
        policyCustomized: policyCustomizedRef.current,
        members: membersRef.current,
        activeUser: activeUserRef.current,
        changeLogs: changeLogsRef.current.slice(0, 500),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        return true;
      } catch {
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              ...payload,
              receipts: leanReceipts.map((r) => ({ ...r, previewDataUrl: "" })),
            })
          );
          return true;
        } catch {
          return false;
        }
      }
    },
    []
  );

  const refreshFxForItems = useCallback(
    async (
      items: ReceiptRecord[],
      nextCurrency: string,
      isFullCurrencySwitch = false
    ) => {
      if (items.length === 0) return;

      const epoch = workspaceEpochRef.current;
      const targetUpper = nextCurrency.toUpperCase();
      let fullSeq = fullFxSeqRef.current;
      if (isFullCurrencySwitch) {
        fullSeq = ++fullFxSeqRef.current;
        for (const c of fxControllersRef.current) c.abort();
        fxControllersRef.current.clear();
      }

      const itemSeqs = new Map<string, number>();
      for (const item of items) {
        const nextSeq = (receiptFxSeqRef.current.get(item.id) ?? 0) + 1;
        receiptFxSeqRef.current.set(item.id, nextSeq);
        itemSeqs.set(item.id, nextSeq);
      }

      const controller = new AbortController();
      fxControllersRef.current.add(controller);
      activeFxCountRef.current += 1;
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

        const mergedResults: Record<
          string,
          { fx: ReceiptRecord["fx"]; fxError: string | null }
        > = {};

        // Chunk into <=40-item batches so ledgers with 50+ receipts never exceed /api/fx limits
        for (let i = 0; i < validItems.length; i += FX_CHUNK_SIZE) {
          const chunk = validItems.slice(i, i + FX_CHUNK_SIZE);
          const res = await fetch("/api/fx", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              targetCurrency: targetUpper,
              items: chunk,
            }),
          });

          if (
            epoch !== workspaceEpochRef.current ||
            targetCurrencyRef.current.toUpperCase() !== targetUpper ||
            (isFullCurrencySwitch && fullSeq !== fullFxSeqRef.current)
          ) {
            return;
          }

          if (!res.ok) {
            const chunkIds = new Set(chunk.map((c) => c.id));
            setReceipts((prev) =>
              prev.map((r) => {
                if (!chunkIds.has(r.id)) return r;
                if (receiptFxSeqRef.current.get(r.id) !== itemSeqs.get(r.id)) {
                  return r;
                }
                return {
                  ...r,
                  fx: null,
                  fxError: `Could not refresh ${targetUpper} exchange rate`,
                };
              })
            );
            setBanner(
              `Exchange rate service returned HTTP ${res.status}. Stale conversions were cleared.`
            );
            continue;
          }

          const data = (await res.json()) as {
            results: Record<
              string,
              { fx: ReceiptRecord["fx"]; fxError: string | null }
            >;
          };
          Object.assign(mergedResults, data.results);
        }

        if (
          epoch !== workspaceEpochRef.current ||
          targetCurrencyRef.current.toUpperCase() !== targetUpper ||
          (isFullCurrencySwitch && fullSeq !== fullFxSeqRef.current)
        ) {
          return;
        }

        if (Object.keys(mergedResults).length > 0) {
          setReceipts((prev) =>
            prev.map((r) => {
              const updated = mergedResults[r.id];
              if (!updated) return r;
              if (receiptFxSeqRef.current.get(r.id) !== itemSeqs.get(r.id)) {
                return r;
              }
              return { ...r, fx: updated.fx, fxError: updated.fxError };
            })
          );
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (
          epoch !== workspaceEpochRef.current ||
          targetCurrencyRef.current.toUpperCase() !== targetUpper
        ) {
          return;
        }
        const itemIds = new Set(items.map((r) => r.id));
        setReceipts((prev) =>
          prev.map((r) => {
            if (!itemIds.has(r.id)) return r;
            if (receiptFxSeqRef.current.get(r.id) !== itemSeqs.get(r.id)) {
              return r;
            }
            return { ...r, fx: null, fxError: "Network error fetching FX rate" };
          })
        );
      } finally {
        fxControllersRef.current.delete(controller);
        activeFxCountRef.current = Math.max(0, activeFxCountRef.current - 1);
        if (activeFxCountRef.current === 0) {
          setIsRefreshingFx(false);
        }
      }
    },
    []
  );

  const runPersistedJobs = useCallback(
    async (pendingJobs: PersistedPendingJob[]) => {
      if (pendingJobs.length === 0) return;

      const batchEpoch = workspaceEpochRef.current;
      const batchAbort = new AbortController();
      extractAbortRef.current = batchAbort;
      const isCancelled = () =>
        isUnloadingRef.current ||
        batchEpoch !== workspaceEpochRef.current ||
        batchAbort.signal.aborted;

      const uiJobs: ProcessingJob[] = pendingJobs.map((j) => ({
        id: j.id,
        fileName: j.fileName,
        stage: j.imageDataUrl ? "extracting" : "preparing",
      }));
      setJobs((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        return [...prev, ...uiJobs.filter((u) => !existingIds.has(u.id))];
      });

      const updateJob = (jobId: string, patch: Partial<ProcessingJob>) => {
        if (isCancelled()) return;
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j))
        );
      };

      const processOne = async (job: PersistedPendingJob) => {
        if (isCancelled()) return;
        try {
          let imageDataUrl = job.imageDataUrl;
          let thumbnailDataUrl = job.thumbnailDataUrl;
          let fileHash = job.fileHash;
          let textHint = job.textHint;
          let fileName = job.fileName;
          let fileType = job.fileType;

          if (!imageDataUrl && job.sampleUrl) {
            updateJob(job.id, { stage: "preparing" });
            const fileRes = await fetch(job.sampleUrl, {
              signal: batchAbort.signal,
            });
            if (isCancelled()) return;
            if (!fileRes.ok) {
              throw new Error(`Failed to fetch sample ${job.fileName}`);
            }
            const blob = await fileRes.blob();
            const file = new File([blob], job.fileName, {
              type: job.fileType || blob.type || "image/png",
            });
            const prepared = await prepareReceiptFile(file);
            if (isCancelled()) return;

            imageDataUrl = prepared.imageDataUrl;
            thumbnailDataUrl = prepared.thumbnailDataUrl;
            fileHash = prepared.fileHash;
            textHint = prepared.textHint;
            fileName = prepared.fileName;
            fileType = prepared.fileType;

            await savePendingJobs([
              {
                ...job,
                imageDataUrl,
                thumbnailDataUrl,
                fileHash,
                textHint,
              },
            ]);
          }

          if (isCancelled()) return;
          if (!imageDataUrl || !fileHash) {
            throw new Error("Missing prepared receipt image");
          }

          if (thumbnailDataUrl) {
            thumbnailsRef.current.set(fileHash, thumbnailDataUrl);
          }

          const activeCurrency = targetCurrencyRef.current;
          updateJob(job.id, { stage: "extracting" });

          let extraction;
          let fx: ReceiptRecord["fx"] = null;
          let fxError: string | null = null;
          let modelUsed = "";

          const res = await fetch("/api/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: batchAbort.signal,
            body: JSON.stringify({
              imageDataUrl,
              fileName,
              targetCurrency: activeCurrency,
              ocrTextHint: textHint,
            }),
          });

          if (isCancelled()) return;

          if (res.ok) {
            const data = await res.json();
            if (isCancelled()) return;
            extraction = data.extraction;
            fx = data.fx;
            fxError = data.fxError;
            modelUsed = data.modelUsed;
          } else {
            updateJob(job.id, {
              stage: "extracting",
              detail: "OCR fallback",
            });
            extraction = await runTesseractFallback(imageDataUrl, textHint);
            if (isCancelled()) return;
            modelUsed = textHint
              ? "pdf-text (local fallback)"
              : "tesseract.js (browser fallback)";

            if (extraction.total !== null && extraction.currency) {
              updateJob(job.id, { stage: "converting" });
              const fxRes = await fetch("/api/fx", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: batchAbort.signal,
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
              if (isCancelled()) return;
              if (fxRes.ok) {
                const fxData = await fxRes.json();
                fx = fxData.results?.single?.fx ?? null;
                fxError = fxData.results?.single?.fxError ?? null;
              } else {
                fxError = `Exchange rate unavailable for ${extraction.currency} to ${targetCurrencyRef.current}.`;
              }
            }
          }

          if (isCancelled()) return;

          const receiptId = `R-${String(counterRef.current++).padStart(2, "0")}`;
          const activeMembers = membersRef.current;
          const payer =
            job.defaultPayer && activeMembers.includes(job.defaultPayer)
              ? job.defaultPayer
              : activeMembers[0] || "Alex";

          const createdAt = new Date().toISOString();
          const extractLog = createChangeLogEntry({
            timestamp: createdAt,
            byUser: `Vision AI (uploaded by ${activeUserRef.current})`,
            action: "extracted",
            receiptId,
            documentLabel: extraction.merchant || fileName,
            summary: extraction.isReadable
              ? `Extracted via ${modelUsed}`
              : `Flagged unreadable via ${modelUsed}`,
          });

          const record: ReceiptRecord = {
            id: receiptId,
            fileName,
            fileType,
            fileHash,
            previewDataUrl: imageDataUrl,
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
            splitAmong: [...activeMembers],
            changeLog: [extractLog],
            createdAt,
          };

          // Flush synchronously BEFORE removing the pending IDB job so reload never drops a receipt,
          // while keeping the React state updater 100% pure (zero side-effects inside setReceipts)
          const syncedList = [...receiptsRef.current, record];
          receiptsRef.current = syncedList;
          changeLogsRef.current = [extractLog, ...changeLogsRef.current].slice(
            0,
            500
          );
          const persistedOk = flushWorkspaceSync(syncedList);
          setReceipts((prev) => [...prev, record]);
          setChangeLogs((prev) => [extractLog, ...prev].slice(0, 500));
          setSelectedId((prev) => prev ?? receiptId);
          if (!persistedOk) {
            setBanner(
              "Browser storage is full. Export CSV/PDF to avoid losing workspace changes on reload."
            );
          }

          await removePendingJob(job.id);

          const latestTarget = targetCurrencyRef.current.toUpperCase();
          if (
            record.total !== null &&
            record.currency &&
            (activeCurrency.toUpperCase() !== latestTarget ||
              (record.fx && record.fx.to.toUpperCase() !== latestTarget))
          ) {
            refreshFxForItems([record], latestTarget, false);
          }

          updateJob(job.id, {
            stage: "done",
            detail: extraction.isReadable
              ? extraction.merchant || receiptId
              : "Flagged unreadable",
          });
        } catch (err) {
          if (isUnloadingRef.current || batchEpoch !== workspaceEpochRef.current) {
            return;
          }
          // Remove permanently failed jobs from IDB so they don't loop on every reload
          await removePendingJob(job.id);
          if ((err as Error)?.name === "AbortError") return;
          updateJob(job.id, {
            stage: "error",
            detail: err instanceof Error ? err.message.slice(0, 42) : "Error",
          });
        }
      };

      const concurrency = 3;
      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(concurrency, pendingJobs.length) },
        async () => {
          while (cursor < pendingJobs.length && !isCancelled()) {
            const i = cursor++;
            await processOne(pendingJobs[i]);
          }
        }
      );
      await Promise.all(workers);

      if (!isCancelled()) {
        setTimeout(() => {
          if (batchEpoch !== workspaceEpochRef.current) return;
          setJobs((prev) => prev.filter((j) => j.stage !== "done"));
        }, 4500);
      }
    },
    [flushWorkspaceSync, refreshFxForItems]
  );

  // Smooth zero-shutter hydration from localStorage + IndexedDB auto-resume
  useEffect(() => {
    let restoredReceipts: ReceiptRecord[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as {
          receipts?: ReceiptRecord[];
          targetCurrency?: string;
          agreedRates?: Record<string, number>;
          policy?: SpendingPolicy;
          policyCustomized?: boolean;
          members?: string[];
          activeUser?: string;
          changeLogs?: DocumentChangeLog[];
        };
        const restoredCurrency = saved.targetCurrency || "USD";
        const isCustom = Boolean(saved.policyCustomized);
        let restoredPolicy: SpendingPolicy =
          saved.policy || defaultPolicyForCurrency(restoredCurrency);
        if (!Array.isArray(restoredPolicy.customFlagKeywords)) {
          restoredPolicy = {
            ...restoredPolicy,
            customFlagKeywords: [...DEFAULT_CUSTOM_FLAG_KEYWORDS],
          };
        }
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
        if (saved.agreedRates && typeof saved.agreedRates === "object") {
          setAgreedRates(saved.agreedRates);
          agreedRatesRef.current = saved.agreedRates;
        }
        setPolicy(restoredPolicy);
        policyRef.current = restoredPolicy;
        setPolicyCustomized(isCustom);
        policyCustomizedRef.current = isCustom;
        if (saved.members && saved.members.length > 0) {
          setMembers(saved.members);
          membersRef.current = saved.members;
        }
        if (typeof saved.activeUser === "string" && saved.activeUser.trim()) {
          setActiveUser(saved.activeUser.trim());
          activeUserRef.current = saved.activeUser.trim();
        }
        if (Array.isArray(saved.changeLogs)) {
          const validLogs = saved.changeLogs.filter(
            (l): l is DocumentChangeLog =>
              Boolean(l && typeof l.id === "string" && typeof l.timestamp === "string")
          );
          setChangeLogs(validLogs.slice(0, 500));
          changeLogsRef.current = validLogs.slice(0, 500);
        }
        if (Array.isArray(saved.receipts) && saved.receipts.length > 0) {
          const validRestored = saved.receipts.filter(isValidHydratedReceipt);
          if (validRestored.length > 0) {
            restoredReceipts = validRestored;
            setReceipts(validRestored);
            receiptsRef.current = validRestored;
            setSelectedId(validRestored[0].id);
            counterRef.current = computeNextReceiptNumber(validRestored);
          }
        }
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      hasHydratedRef.current = true;
    }

    const doneTimer = setTimeout(() => setIsHydrating(false), 180);

    if (!isResumingRef.current) {
      isResumingRef.current = true;
      loadPendingJobs().then(async (pending) => {
        if (pending.length === 0) return;
        const existingHashes = new Set(
          restoredReceipts.map((r) => r.fileHash).filter(Boolean)
        );
        const toResume: PersistedPendingJob[] = [];
        for (const job of pending) {
          // Only skip sample jobs already hydrated; user re-uploads may be intentional duplicates
          if (job.sampleUrl && job.fileHash && existingHashes.has(job.fileHash)) {
            await removePendingJob(job.id);
          } else {
            toResume.push(job);
          }
        }
        if (toResume.length > 0) {
          setBanner(
            `Resumed ${toResume.length} pending receipt extraction${toResume.length === 1 ? "" : "s"} from before reload.`
          );
          runPersistedJobs(toResume);
        }
      });
    }

    return () => clearTimeout(doneTimer);
  }, [runPersistedJobs]);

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
      const payload = {
        receipts: leanReceipts,
        targetCurrency,
        agreedRates,
        policy,
        policyCustomized,
        members,
        activeUser,
        changeLogs: changeLogs.slice(0, 500),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              ...payload,
              receipts: leanReceipts.map((r) => ({ ...r, previewDataUrl: "" })),
            })
          );
        } catch {
          setBanner(
            "Browser storage is full. Export CSV/PDF to avoid losing workspace changes on reload."
          );
        }
      }
    };

    const timer = setTimeout(persist, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    receipts,
    targetCurrency,
    agreedRates,
    policy,
    policyCustomized,
    members,
    activeUser,
    changeLogs,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const syncLock = () => {
      const shouldLock =
        inspectorOpen || Boolean(confirmDialog) || (qaOpen && mq.matches);
      document.body.style.overflow = shouldLock ? "hidden" : "";
    };
    syncLock();
    mq.addEventListener("change", syncLock);
    return () => {
      mq.removeEventListener("change", syncLock);
      document.body.style.overflow = "";
    };
  }, [inspectorOpen, confirmDialog, qaOpen]);

  useEffect(() => {
    if (!qaOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !inspectorOpen &&
        !confirmDialog &&
        !hasActiveOverlay()
      ) {
        setQaOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qaOpen, inspectorOpen, confirmDialog]);

  const effectiveReceipts = useMemo(() => {
    const targetUpper = targetCurrency.toUpperCase();
    return receipts.map((r) => {
      const matchingFx = getMatchingFx(r, targetUpper);

      // Even if daily FX API failed (matchingFx === null), honor explicit corporate agreed rate!
      if (!matchingFx) {
        const fromCode = r.currency?.trim().toUpperCase() || "";
        if (fromCode && r.total !== null) {
          if (fromCode === targetUpper) {
            return {
              ...r,
              fxError: null,
              fx: {
                from: fromCode,
                to: targetUpper,
                rate: 1,
                dailyRate: 1,
                agreedRate: null,
                rateMode: "daily" as const,
                rateDate: r.date || new Date().toISOString().slice(0, 10),
                requestedDate: r.date || new Date().toISOString().slice(0, 10),
                convertedTotal: roundCurrency(r.total, targetUpper),
                convertedTax:
                  r.tax !== null ? roundCurrency(r.tax, targetUpper) : null,
                source: "same-currency" as const,
              },
            };
          }
          const agreed = agreedRates[`${fromCode}->${targetUpper}`];
          if (
            typeof agreed === "number" &&
            Number.isFinite(agreed) &&
            agreed > 0
          ) {
            return {
              ...r,
              fxError: null,
              fx: {
                from: fromCode,
                to: targetUpper,
                rate: agreed,
                dailyRate: 0,
                agreedRate: agreed,
                rateMode: "agreed" as const,
                rateDate: "Agreed",
                requestedDate: r.date || new Date().toISOString().slice(0, 10),
                convertedTotal: roundCurrency(r.total * agreed, targetUpper),
                convertedTax:
                  r.tax !== null
                    ? roundCurrency(r.tax * agreed, targetUpper)
                    : null,
                source: "agreed-rate" as const,
                isLatestFallback: false,
              },
            };
          }
        }
        return r;
      }

      const from = matchingFx.from.toUpperCase();
      const to = matchingFx.to.toUpperCase();
      const dailyRate = matchingFx.dailyRate ?? matchingFx.rate;
      if (from === to) {
        return {
          ...r,
          fx: {
            ...matchingFx,
            dailyRate: 1,
            agreedRate: null,
            rateMode: "daily" as const,
          },
        };
      }
      const pairKey = `${from}->${to}`;
      const agreed = agreedRates[pairKey];
      if (typeof agreed === "number" && Number.isFinite(agreed) && agreed > 0) {
        const convertedTotal =
          r.total !== null
            ? roundCurrency(r.total * agreed, to)
            : matchingFx.convertedTotal;
        const convertedTax =
          r.tax !== null ? roundCurrency(r.tax * agreed, to) : null;
        return {
          ...r,
          fxError: null,
          fx: {
            ...matchingFx,
            rate: agreed,
            dailyRate,
            agreedRate: agreed,
            rateMode: "agreed" as const,
            convertedTotal,
            convertedTax,
            source: "agreed-rate" as const,
            isLatestFallback: false,
          },
        };
      }
      return {
        ...r,
        fx: {
          ...matchingFx,
          rate: dailyRate,
          dailyRate,
          agreedRate: null,
          rateMode: "daily" as const,
          convertedTotal:
            r.total !== null
              ? roundCurrency(r.total * dailyRate, to)
              : matchingFx.convertedTotal,
          convertedTax:
            r.tax !== null ? roundCurrency(r.tax * dailyRate, to) : null,
        },
      };
    });
  }, [receipts, agreedRates, targetCurrency]);

  const auditedReceipts = useMemo(
    () => auditAllReceipts(effectiveReceipts, policy, targetCurrency),
    [effectiveReceipts, policy, targetCurrency]
  );

  const summary = useMemo(
    () => computeReportSummary(auditedReceipts, targetCurrency),
    [auditedReceipts, targetCurrency]
  );

  const split = useMemo(
    () => computeSplitSettlement(auditedReceipts, members, targetCurrency),
    [auditedReceipts, members, targetCurrency]
  );

  const fxPairs = useMemo<ActiveFxPair[]>(() => {
    const map = new Map<string, ActiveFxPair & { dates: Set<string> }>();
    for (const r of auditedReceipts) {
      const fx = getMatchingFx(r, targetCurrency);
      if (!fx) continue;
      const from = fx.from.toUpperCase();
      const to = fx.to.toUpperCase();
      if (from === to) continue;
      const pairKey = `${from}->${to}`;
      const existing = map.get(pairKey);
      if (existing) {
        existing.count += 1;
        existing.dates.add(fx.rateDate);
        if (fx.rateDate > existing.rateDate && (fx.dailyRate ?? fx.rate) > 0) {
          existing.rateDate = fx.rateDate;
          existing.dailyRate = fx.dailyRate ?? fx.rate;
        }
        existing.hasMultipleDates = existing.dates.size > 1;
      } else {
        map.set(pairKey, {
          pairKey,
          from,
          to,
          dailyRate: fx.dailyRate ?? fx.rate,
          agreedRate: agreedRates[pairKey] ?? null,
          rateDate: fx.rateDate,
          hasMultipleDates: false,
          source: fx.source,
          count: 1,
          dates: new Set([fx.rateDate]),
        });
      }
    }
    return Array.from(map.values()).map(({ dates: _dates, ...pair }) => pair);
  }, [auditedReceipts, targetCurrency, agreedRates]);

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
    setInspectorOpen(true);
  };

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

  const handleSetAgreedRate = (pairKey: string, rate: number | null) => {
    const prevRate = agreedRatesRef.current[pairKey] ?? null;
    setAgreedRates((prev) => {
      const next = { ...prev };
      if (rate === null || !Number.isFinite(rate) || rate <= 0) {
        delete next[pairKey];
      } else {
        next[pairKey] = rate;
      }
      return next;
    });
    const isReset = rate === null || !Number.isFinite(rate) || rate <= 0;
    appendWorkspaceLog(
      createChangeLogEntry({
        byUser: activeUserRef.current,
        action: "fx_agreed",
        documentLabel: `FX ${pairKey}`,
        summary: isReset
          ? `Reset ${pairKey} agreed rate back to daily ECB rate`
          : `Set corporate agreed rate for ${pairKey}`,
        changes: [
          {
            field: pairKey,
            before: prevRate !== null ? String(Number(prevRate.toPrecision(6))) : "Daily",
            after: isReset ? "Daily" : String(Number(rate!.toPrecision(6))),
          },
        ],
      })
    );
  };

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const batchEpoch = workspaceEpochRef.current;
      if (files.length > MAX_BATCH_FILES) {
        setBanner(
          `Batch limited to ${MAX_BATCH_FILES} files at a time (${files.length} selected). Upload the remaining files in another batch.`
        );
      } else {
        setBanner(null);
      }
      const batch = files.slice(0, MAX_BATCH_FILES);
      const baseTs = Date.now();

      const prepJobs: ProcessingJob[] = batch.map((f, idx) => ({
        id: `job-${baseTs}-${idx}`,
        fileName: f.name,
        stage: "preparing",
      }));
      setJobs((prev) => [...prev, ...prepJobs]);

      const persisted: PersistedPendingJob[] = [];
      for (let i = 0; i < batch.length; i++) {
        if (batchEpoch !== workspaceEpochRef.current) return;
        const jobId = prepJobs[i].id;
        try {
          const prepared = await prepareReceiptFile(batch[i]);
          if (batchEpoch !== workspaceEpochRef.current) return;
          const jobEntry: PersistedPendingJob = {
            id: jobId,
            fileName: prepared.fileName,
            fileType: prepared.fileType,
            fileHash: prepared.fileHash,
            imageDataUrl: prepared.imageDataUrl,
            thumbnailDataUrl: prepared.thumbnailDataUrl,
            textHint: prepared.textHint,
            createdAt: baseTs + i,
          };
          persisted.push(jobEntry);
          // Persist incrementally so refreshing mid-prep never loses already-prepared files
          await savePendingJobs([jobEntry]);
        } catch (err) {
          if (batchEpoch !== workspaceEpochRef.current) return;
          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    stage: "error",
                    detail:
                      err instanceof Error
                        ? err.message.slice(0, 42)
                        : "Prep failed",
                  }
                : j
            )
          );
        }
      }

      if (persisted.length > 0 && batchEpoch === workspaceEpochRef.current) {
        await runPersistedJobs(persisted);
      }
    },
    [runPersistedJobs]
  );

  const handleLoadSamples = async (mode: "core" | "all" = "core") => {
    if (isLoadingSamplesRef.current) return;
    isLoadingSamplesRef.current = true;
    const batchEpoch = workspaceEpochRef.current;
    try {
      setBanner(null);
      const res = await fetch("/samples/manifest.json");
      if (!res.ok) throw new Error("Could not load sample manifest");
      const fullManifest = (await res.json()) as SampleManifestEntry[];
      if (batchEpoch !== workspaceEpochRef.current) return;
      const manifest = mode === "core" ? fullManifest.slice(0, 6) : fullManifest;
      const baseTs = Date.now();
      const persistedSamples: PersistedPendingJob[] = manifest.map(
        (entry, idx) => ({
          id: `sample-${baseTs}-${idx}`,
          fileName: entry.fileName,
          fileType: entry.mimeType,
          defaultPayer: entry.defaultPayer,
          sampleUrl: entry.url,
          createdAt: baseTs + idx,
        })
      );
      await savePendingJobs(persistedSamples);
      if (batchEpoch !== workspaceEpochRef.current) return;
      await runPersistedJobs(persistedSamples);
    } catch (err) {
      if (batchEpoch !== workspaceEpochRef.current) return;
      setBanner(
        err instanceof Error ? err.message : "Failed to load sample receipts"
      );
    } finally {
      isLoadingSamplesRef.current = false;
    }
  };

  const handleDismissJob = async (jobId: string) => {
    await removePendingJob(jobId);
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  const handleTestDuplicate = () => {
    if (receipts.length === 0) return;
    const source = receipts.find((r) => !r.excluded) ?? receipts[0];
    const dupId = `R-${String(counterRef.current++).padStart(2, "0")}`;
    const now = new Date().toISOString();
    const dupLog = createChangeLogEntry({
      timestamp: now,
      byUser: activeUserRef.current,
      action: "extracted",
      receiptId: dupId,
      documentLabel: source.merchant || source.fileName,
      summary: `Re-uploaded duplicate copy of ${source.id}`,
    });
    const dupRecord: ReceiptRecord = {
      ...source,
      id: dupId,
      excluded: false,
      userEditedFields: [],
      changeLog: [dupLog],
      createdAt: now,
    };
    setReceipts((prev) => [...prev, dupRecord]);
    appendWorkspaceLog(dupLog);
    setActivePage("dashboard");
    setActiveTab("ledger");
    openReceipt(dupId);
    setBanner(
      source.excluded
        ? `Re-uploaded ${source.fileName} as ${dupId} (note: original ${source.id} is excluded, so include ${source.id} to trigger duplicate flag).`
        : `Re-uploaded ${source.fileName} as ${dupId}. Duplicate warning triggered`
    );
  };

  const handleSaveReceipt = (
    receiptId: string,
    patch: Partial<ReceiptRecord>,
    editedFields: string[],
    needsFxRefresh: boolean
  ) => {
    const existing = receiptsRef.current.find((r) => r.id === receiptId);
    const diffs = existing ? computeReceiptFieldDiffs(existing, patch) : [];
    const editLog =
      existing && diffs.length > 0
        ? createChangeLogEntry({
            byUser: activeUserRef.current,
            action: "edited",
            receiptId,
            documentLabel:
              (patch.merchant ?? existing.merchant) || existing.fileName,
            summary: `Updated ${diffs.map((d) => d.field.toLowerCase()).join(", ")}`,
            changes: diffs,
          })
        : null;

    const nextTarget: ReceiptRecord | null = existing
      ? {
          ...existing,
          ...patch,
          userEditedFields: Array.from(
            new Set([...existing.userEditedFields, ...editedFields])
          ),
          changeLog: editLog
            ? [...(existing.changeLog ?? []), editLog]
            : existing.changeLog,
        }
      : null;

    if (nextTarget) {
      receiptsRef.current = receiptsRef.current.map((r) =>
        r.id === receiptId ? nextTarget : r
      );
    }

    setReceipts((prev) =>
      prev.map((r) => {
        if (r.id !== receiptId) return r;
        const nextEdited = Array.from(
          new Set([...r.userEditedFields, ...editedFields])
        );
        return {
          ...r,
          ...patch,
          userEditedFields: nextEdited,
          changeLog: editLog ? [...(r.changeLog ?? []), editLog] : r.changeLog,
        };
      })
    );

    if (editLog) {
      appendWorkspaceLog(editLog);
    }

    if (needsFxRefresh && nextTarget) {
      refreshFxForItems([nextTarget], targetCurrencyRef.current, false);
    }
  };

  const handleUpdateSplitSingle = (
    receiptId: string,
    patch: { paidBy?: string; splitAmong?: string[] }
  ) => {
    const existing = receiptsRef.current.find((r) => r.id === receiptId);
    const diffs = existing ? computeReceiptFieldDiffs(existing, patch) : [];
    const splitLog =
      existing && diffs.length > 0
        ? createChangeLogEntry({
            byUser: activeUserRef.current,
            action: "split_updated",
            receiptId,
            documentLabel: existing.merchant || existing.fileName,
            summary: `Updated split assignment`,
            changes: diffs,
          })
        : null;

    setReceipts((prev) =>
      prev.map((r) =>
        r.id === receiptId
          ? {
              ...r,
              ...patch,
              changeLog: splitLog
                ? [...(r.changeLog ?? []), splitLog]
                : r.changeLog,
            }
          : r
      )
    );
    if (splitLog) appendWorkspaceLog(splitLog);
  };

  const handleBulkUpdateSplit = (
    receiptIds: string[],
    patch: { paidBy?: string; splitAmong?: string[] }
  ) => {
    if (receiptIds.length === 0) return;
    const idSet = new Set(receiptIds);
    const bulkSummary = patch.paidBy
      ? `Bulk assigned payer to ${patch.paidBy} across ${receiptIds.length} receipts`
      : `Bulk updated split members (${patch.splitAmong?.join(", ") || ""}) across ${receiptIds.length} receipts`;
    const logTime = new Date().toISOString();

    const perReceiptLog = new Map<string, DocumentChangeLog>();
    for (const r of receiptsRef.current) {
      if (!idSet.has(r.id)) continue;
      const diffs = computeReceiptFieldDiffs(r, patch);
      if (diffs.length > 0) {
        perReceiptLog.set(
          r.id,
          createChangeLogEntry({
            timestamp: logTime,
            byUser: activeUserRef.current,
            action: "split_updated",
            receiptId: r.id,
            documentLabel: r.merchant || r.fileName,
            summary: patch.paidBy
              ? `Bulk assigned payer to ${patch.paidBy}`
              : `Bulk updated split members`,
            changes: diffs,
          })
        );
      }
    }

    setReceipts((prev) =>
      prev.map((r) => {
        if (!idSet.has(r.id)) return r;
        const entry = perReceiptLog.get(r.id);
        return {
          ...r,
          ...patch,
          changeLog: entry ? [...(r.changeLog ?? []), entry] : r.changeLog,
        };
      })
    );

    if (perReceiptLog.size > 0) {
      appendWorkspaceLog(
        createChangeLogEntry({
          timestamp: logTime,
          byUser: activeUserRef.current,
          action: "split_updated",
          documentLabel: `${perReceiptLog.size} receipt${perReceiptLog.size === 1 ? "" : "s"}`,
          summary: bulkSummary,
        })
      );
    }
  };

  const handleToggleExclude = (id: string) => {
    const existing = receiptsRef.current.find((r) => r.id === id);
    const nextExcluded = existing ? !existing.excluded : true;
    const toggleLog = existing
      ? createChangeLogEntry({
          byUser: activeUserRef.current,
          action: nextExcluded ? "excluded" : "included",
          receiptId: id,
          documentLabel: existing.merchant || existing.fileName,
          summary: nextExcluded
            ? "Excluded receipt from report totals"
            : "Included receipt back into report totals",
          changes: [
            {
              field: "Status",
              before: existing.excluded ? "Excluded" : "Included",
              after: nextExcluded ? "Excluded" : "Included",
            },
          ],
        })
      : null;

    setReceipts((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              excluded: !r.excluded,
              changeLog: toggleLog
                ? [...(r.changeLog ?? []), toggleLog]
                : r.changeLog,
            }
          : r
      )
    );
    if (toggleLog) appendWorkspaceLog(toggleLog);
  };

  const requestDeleteReceipt = (id: string) => {
    const target = auditedReceipts.find((r) => r.id === id);
    const label = target
      ? `${target.id} (${target.merchant || target.fileName})`
      : id;
    setConfirmDialog({
      title: `Delete receipt ${target?.id || id}?`,
      description: `This permanently removes ${label} from your ledger and recalculates totals, splits, and exports.`,
      confirmLabel: "Delete receipt",
      onConfirm: () => {
        const remaining = receiptsRef.current.filter((r) => r.id !== id);
        receiptsRef.current = remaining;
        if (
          target?.fileHash &&
          !remaining.some((r) => r.fileHash === target.fileHash)
        ) {
          thumbnailsRef.current.delete(target.fileHash);
        }
        setReceipts((prev) => prev.filter((r) => r.id !== id));
        appendWorkspaceLog(
          createChangeLogEntry({
            byUser: activeUserRef.current,
            action: "deleted",
            receiptId: id,
            documentLabel: target?.merchant || target?.fileName || id,
            summary: `Deleted receipt ${id} from ledger`,
          })
        );
        if (selectedId === id) {
          setSelectedId(null);
          setInspectorOpen(false);
        }
      },
    });
  };

  const requestRemoveMember = (name: string) => {
    if (members.length <= 1) return;
    setConfirmDialog({
      title: `Remove ${name} from team?`,
      description: `Receipts paid by ${name} will be reassigned to the next remaining member and split shares will recalculate.`,
      confirmLabel: "Remove member",
      onConfirm: () => {
        const nextMembers = members.filter((m) => m !== name);
        setMembers(nextMembers);
        setReceipts((prev) =>
          prev.map((r) => {
            const nextSplit = r.splitAmong.filter((m) => m !== name);
            return {
              ...r,
              paidBy: r.paidBy === name ? nextMembers[0] : r.paidBy,
              splitAmong: nextSplit.length > 0 ? nextSplit : [...nextMembers],
            };
          })
        );
      },
    });
  };

  const executeClearAll = () => {
    workspaceEpochRef.current += 1;
    extractAbortRef.current?.abort();
    extractAbortRef.current = null;
    for (const c of fxControllersRef.current) c.abort();
    fxControllersRef.current.clear();
    fullFxSeqRef.current += 1;
    receiptFxSeqRef.current.clear();
    activeFxCountRef.current = 0;
    isLoadingSamplesRef.current = false;
    setIsRefreshingFx(false);
    setJobs([]);
    setReceipts([]);
    receiptsRef.current = [];
    setChangeLogs([]);
    changeLogsRef.current = [];
    setAgreedRates({});
    setSelectedId(null);
    setInspectorOpen(false);
    setMobileMenuOpen(false);
    setBanner(null);
    setChatResetKey((k) => k + 1);
    counterRef.current = 1;
    thumbnailsRef.current.clear();
    localStorage.removeItem(STORAGE_KEY);
    clearPendingJobs();
  };

  const requestClearAll = () => {
    setConfirmDialog({
      title: "Clear entire workspace?",
      description: `This removes all ${auditedReceipts.length} receipt${auditedReceipts.length === 1 ? "" : "s"}, pending extractions, agreed FX overrides, and chat history.`,
      confirmLabel: "Clear workspace",
      onConfirm: executeClearAll,
    });
  };

  const handleExportCsv = () => {
    const csv = generateCsvReport(auditedReceipts, summary);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tallybook-expense-report-${targetCurrency.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMobileMenuOpen(false);
  };

  const handleExportPdf = async (): Promise<boolean> => {
    try {
      await downloadPdfReport(auditedReceipts, summary, split, changeLogs);
      setMobileMenuOpen(false);
      return true;
    } catch {
      setBanner("Could not generate PDF report. Please try Export CSV instead.");
      return false;
    }
  };

  const hideFab = qaOpen || inspectorOpen || Boolean(confirmDialog);

  const customRateCount = Object.keys(agreedRates).filter((k) =>
    k.endsWith(`->${targetCurrency.toUpperCase()}`)
  ).length;

  const ledgerPeriodLabel = useMemo(() => {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const validDates = auditedReceipts
      .filter((r) => !r.excluded && r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
      .map((r) => r.date!)
      .sort();
    if (validDates.length === 0) return null;
    const fmt = (iso: string) => {
      const [y, m] = iso.split("-");
      const mi = Number(m) - 1;
      return mi >= 0 && mi < 12 ? `${months[mi]} ${y}` : iso.slice(0, 7);
    };
    const first = fmt(validDates[0]);
    const last = fmt(validDates[validDates.length - 1]);
    return first === last ? first : `${first} – ${last}`;
  }, [auditedReceipts]);

  const pageHeader: Record<ActivePage, { title: string; subtitle: string }> = {
    dashboard: {
      title: "Expense dashboard",
      subtitle: "Audit receipts, reconcile historical FX, and review spending",
    },
    split: {
      title: "Split costs",
      subtitle: "Assign payers in bulk and compute minimum team settlements",
    },
    settings: {
      title: "FX & policy settings",
      subtitle: "Configure daily vs agreed rates, caps, and restricted keywords",
    },
  };

  return (
    <div className="bg-ledger-canvas relative min-h-screen text-[#141311] lg:flex">
      {/* Zero-Shutter Hydration Preloader Overlay */}
      <div
        aria-hidden={!isHydrating}
        className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F4F2EC] transition-opacity duration-250 ease-out ${
          isHydrating
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <TallyMark className="h-11 w-11 shadow-[0_8px_24px_rgba(13,92,70,0.22)]" />
          <div className="text-center">
            <div className="text-[16px] font-semibold tracking-[-0.02em] text-[#141311]">
              Tallybook
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#7C766E]">
              Restoring ledger workspace…
            </div>
          </div>
          <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-[#E3DFD5]">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-[#0D5C46]" />
          </div>
        </div>
      </div>

      {/* Desktop Left Sidebar: Archival Deep Forest Ledger Spine */}
      <aside className="relative hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[256px] lg:shrink-0 lg:flex-col lg:overflow-hidden lg:border-r lg:border-[#07261E] lg:bg-gradient-to-b lg:from-[#0B3B2E] lg:via-[#0A3429] lg:to-[#082A21] lg:text-[#F7F5EF]">
        {/* Quiet Archival Tally Watermark along lower spine */}
        <svg
          aria-hidden="true"
          viewBox="0 0 180 120"
          fill="none"
          className="pointer-events-none absolute -right-4 bottom-24 h-36 w-48 text-[#E9C77B]/[0.055]"
        >
          <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M24 24v64M42 24v64M60 24v64M78 24v64" />
            <path d="M14 78L88 32" />
            <path d="M112 24v64M130 24v64M148 24v64M166 24v64" />
            <path d="M102 78L176 32" />
          </g>
        </svg>

        {/* Brand Masthead */}
        <div className="relative z-10 flex h-16 items-center justify-between border-b border-white/[0.09] px-4">
          <div className="flex items-center gap-2.5">
            <TallyMark inverted className="h-8 w-8 border-white/20 bg-white/[0.09]" />
            <div>
              <div className="text-[15px] font-semibold leading-none tracking-[-0.02em] text-[#FAF8F4]">
                Tallybook
              </div>
              <div className="mt-1 font-mono text-[10.5px] text-[#E9C77B]/85">
                Expense folio
              </div>
            </div>
          </div>
          <span className="rounded-md border border-white/12 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#E9C77B]">
            {targetCurrency}
          </span>
        </div>

        {/* Live Folio Ledger Summary Strip */}
        <div className="relative z-10 px-3 pt-3.5">
          <div className="rounded-xl border border-white/[0.09] bg-black/22 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span>Reportable balance</span>
              <span className="font-mono tabular-nums text-white/75">
                {summary.includedCount}/{summary.totalCount}
              </span>
            </div>
            <div className="mt-1 truncate font-mono text-[16px] font-semibold tracking-[-0.02em] tabular-nums text-[#FAF8F4]">
              {formatMoney(summary.totalConverted, targetCurrency)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  summary.errorFlagCount > 0
                    ? "bg-[#F87171]"
                    : summary.warningFlagCount > 0
                      ? "bg-[#E9C77B]"
                      : "bg-[#34D399]"
                }`}
              />
              <span className="truncate text-white/70">
                {summary.totalCount === 0
                  ? "Ready for receipts"
                  : summary.errorFlagCount > 0
                    ? `${summary.errorFlagCount} audit issue${summary.errorFlagCount === 1 ? "" : "s"}`
                    : summary.warningFlagCount > 0
                      ? `${summary.warningFlagCount} warning${summary.warningFlagCount === 1 ? "" : "s"}`
                      : "Ledger reconciled"}
              </span>
            </div>
          </div>
        </div>

        {/* Distinct Module Navigation */}
        <div className="relative z-10 flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div>
            <div className="mb-1.5 px-2.5 text-[11px] font-medium text-white/45">
              Workspace
            </div>
            <nav aria-label="Primary pages" className="space-y-1">
              {(
                [
                  {
                    id: "dashboard",
                    label: "Dashboard",
                    icon: LayoutDashboard,
                    badge:
                      auditedReceipts.length > 0
                        ? String(auditedReceipts.length)
                        : null,
                    badgeTone: "neutral" as const,
                  },
                  {
                    id: "split",
                    label: "Split costs",
                    icon: Users,
                    badge:
                      split.transfers.length > 0
                        ? String(split.transfers.length)
                        : null,
                    badgeTone: "neutral" as const,
                  },
                  {
                    id: "settings",
                    label: "FX & Policy",
                    icon: SlidersHorizontal,
                    badge:
                      summary.policyViolationCount > 0
                        ? String(summary.policyViolationCount)
                        : customRateCount > 0
                          ? `${customRateCount} FX`
                          : null,
                    badgeTone:
                      summary.policyViolationCount > 0
                        ? ("warning" as const)
                        : ("brass" as const),
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActivePage(item.id)}
                    className={`relative flex h-9 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E9C77B]/50 ${
                      active
                        ? "border border-white/[0.12] bg-white/[0.11] text-[#FAF8F4] shadow-[0_1px_2px_rgba(0,0,0,0.16)]"
                        : "border border-transparent text-white/70 hover:bg-white/[0.06] hover:text-[#FAF8F4]"
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-[#E9C77B]"
                      />
                    )}
                    <span className="inline-flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-[#E9C77B]" : "text-white/50"
                        }`}
                        strokeWidth={1.65}
                      />
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums ${
                          item.badgeTone === "warning"
                            ? "bg-[#E9C77B]/20 text-[#F4D799]"
                            : item.badgeTone === "brass"
                              ? "bg-[#34D399]/18 text-[#A7F3D0]"
                              : active
                                ? "bg-white/15 text-[#FAF8F4]"
                                : "bg-white/[0.07] text-white/60"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="border-t border-white/[0.09] pt-4">
            <div className="mb-1.5 px-2.5 text-[11px] font-medium text-white/45">
              Analyst
            </div>
            <button
              type="button"
              onClick={() => setQaOpen((v) => !v)}
              className={`flex h-9 w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E9C77B]/50 ${
                qaOpen
                  ? "border-[#E9C77B]/45 bg-[#E9C77B]/15 text-[#FAF8F4]"
                  : "border-white/[0.11] bg-white/[0.05] text-[#FAF8F4] hover:border-[#E9C77B]/35 hover:bg-white/[0.09]"
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <MessageSquareText
                  className="h-4 w-4 text-[#E9C77B]"
                  strokeWidth={1.65}
                />
                Ask Tally AI
              </span>
              {qaStreaming ? (
                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
              ) : (
                <span className="rounded border border-white/15 bg-black/20 px-1.5 py-0.5 font-mono text-[10px] text-[#E9C77B]">
                  AI
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Unified Quick Actions Folio */}
        <div className="relative z-10 border-t border-white/[0.09] bg-black/20 p-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11px] font-medium text-white/55">
              Report controls
            </span>
            {isRefreshingFx && (
              <RefreshCw
                className="h-3 w-3 animate-spin text-[#E9C77B]"
                strokeWidth={1.75}
              />
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-white/[0.09] bg-white/[0.04] p-2.5">
            <CurrencyPicker
              value={targetCurrency}
              onChange={handleCurrencyChange}
              loading={isRefreshingFx}
              surface="dark"
              align="left"
              direction="up"
              ariaLabel="Report currency"
            />

            <ExportDropdown
              disabled={auditedReceipts.length === 0}
              onExportCsv={handleExportCsv}
              onExportPdf={handleExportPdf}
              surface="dark"
              align="left"
              direction="up"
              size="md"
              fullWidth
            />

            {auditedReceipts.length > 0 && (
              <button
                type="button"
                onClick={requestClearAll}
                className="inline-flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md text-[12px] font-medium text-white/60 transition-colors hover:bg-[#DC2626]/20 hover:text-[#FCA5A5]"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.65} />
                Clear workspace
              </button>
            )}
          </div>

          <div className="pt-2 text-center font-mono text-[10px] text-white/45">
            ECB historical FX · 150+ currencies
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & Tablet Archival Forest Masthead (<lg) */}
        <header className="sticky top-0 z-30 border-b border-[rgba(20,19,17,0.1)] bg-[#0A362A] text-[#FAF8F4] shadow-[0_2px_10px_rgba(10,54,42,0.14)] lg:hidden">
          <div className="flex h-14 items-center justify-between gap-2 px-3.5 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <TallyMark inverted className="h-7 w-7 border-white/20 bg-white/10" />
              <div className="min-w-0">
                <span className="block truncate text-[15px] font-semibold leading-none tracking-[-0.02em] text-[#FAF8F4]">
                  Tallybook
                </span>
                <span className="mt-0.5 block truncate font-mono text-[10px] text-[#E9C77B]/85">
                  {summary.totalCount > 0
                    ? `${formatMoney(summary.totalConverted, targetCurrency)}`
                    : "Expense folio"}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="w-[104px]">
                <CurrencyPicker
                  value={targetCurrency}
                  onChange={handleCurrencyChange}
                  loading={isRefreshingFx}
                  compact
                  surface="dark"
                  align="right"
                  ariaLabel="Report currency"
                />
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle quick actions menu"
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/14 bg-white/[0.08] text-[#FAF8F4] transition-colors hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E9C77B]/50"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Menu className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          {/* Mobile 3-Module Ledger Strip */}
          <div className="grid grid-cols-3 border-t border-white/[0.08] bg-[#FAF8F4] px-2 text-[#141311]">
            {(
              [
                {
                  id: "dashboard",
                  label: "Dashboard",
                  icon: LayoutDashboard,
                  count: auditedReceipts.length > 0 ? auditedReceipts.length : null,
                },
                {
                  id: "split",
                  label: "Split costs",
                  icon: Users,
                  count: split.transfers.length > 0 ? split.transfers.length : null,
                },
                {
                  id: "settings",
                  label: "FX & Policy",
                  icon: SlidersHorizontal,
                  count:
                    summary.policyViolationCount > 0
                      ? summary.policyViolationCount
                      : null,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActivePage(item.id)}
                  className={`relative inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 px-1 text-[12px] font-medium transition-colors ${
                    active ? "text-[#0D5C46]" : "text-[#524E48]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? "text-[#0D5C46]" : "text-[#7C766E]"
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="truncate">{item.label}</span>
                  {item.count !== null && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                        active
                          ? "bg-[#EBF6F2] font-semibold text-[#0D5C46]"
                          : "bg-[rgba(20,19,17,0.06)] text-[#7C766E]"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-2.5 bottom-0 left-2.5 h-[2.5px] rounded-t-full bg-[#0D5C46]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Animated Mobile Quick Actions Bar */}
          <div
            className={`grid bg-[#FAF8F4] text-[#141311] transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileMenuOpen
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              <div className="flex items-center gap-2 border-t border-[rgba(20,19,17,0.08)] bg-white px-3.5 py-3">
                <ExportDropdown
                  disabled={auditedReceipts.length === 0}
                  onExportCsv={handleExportCsv}
                  onExportPdf={handleExportPdf}
                  align="left"
                  direction="down"
                  size="md"
                  fullWidth
                />

                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  disabled={auditedReceipts.length === 0}
                  onClick={requestClearAll}
                  className="shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.65} />
                  Clear
                </Button>
              </div>
            </div>
          </div>
        </header>

        {/* Desktop Archival Running Header */}
        <div className="sticky top-0 z-20 hidden h-16 items-center justify-between border-t-2 border-b border-t-[#0D5C46] border-b-[rgba(20,19,17,0.09)] bg-[#FAF8F4]/92 px-6 backdrop-blur-md lg:flex">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-[#7C766E]">
                  Folio
                </span>
                <span className="text-[#C8C2B6]">/</span>
                <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-[#141311]">
                  {pageHeader[activePage].title}
                </h1>
                {ledgerPeriodLabel && (
                  <span className="rounded-md border border-[rgba(20,19,17,0.1)] bg-white px-2 py-0.5 font-mono text-[11px] text-[#524E48]">
                    {ledgerPeriodLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[12px] text-[#7C766E]">
                {pageHeader[activePage].subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {/* Structured Ledger Status Strip */}
            <div className="inline-flex h-8 items-center divide-x divide-[rgba(20,19,17,0.09)] rounded-lg border border-[rgba(20,19,17,0.1)] bg-white text-[12px] shadow-[0_1px_2px_rgba(20,19,17,0.03)]">
              <button
                type="button"
                onClick={() => {
                  setActivePage("dashboard");
                  setActiveTab("ledger");
                }}
                className="inline-flex h-full cursor-pointer items-center gap-1.5 px-3 font-medium text-[#141311] transition-colors hover:bg-[#FAF8F4]"
                title="View audit status in ledger"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    summary.errorFlagCount > 0
                      ? "bg-[#C82829]"
                      : summary.warningFlagCount > 0
                        ? "bg-[#D97706]"
                        : "bg-[#117A4B]"
                  }`}
                />
                <span className="font-mono text-[11.5px] tabular-nums">
                  {summary.errorFlagCount > 0
                    ? `${summary.errorFlagCount} issue${summary.errorFlagCount === 1 ? "" : "s"}`
                    : summary.includedCount > 0
                      ? `${summary.includedCount} verified`
                      : "Empty"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActivePage("settings")}
                className="inline-flex h-full cursor-pointer items-center gap-1.5 px-3 font-mono text-[11.5px] text-[#524E48] transition-colors hover:bg-[#FAF8F4] hover:text-[#141311]"
                title="Open FX & Policy settings"
              >
                {isRefreshingFx ? (
                  <>
                    <RefreshCw
                      className="h-3 w-3 animate-spin text-[#0D5C46]"
                      strokeWidth={2}
                    />
                    <span className="text-[#0D5C46]">Converting...</span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-[#141311]">
                      {targetCurrency}
                    </span>
                    <span className="text-[#A8A298]">·</span>
                    <span>
                      {customRateCount > 0
                        ? `${customRateCount} agreed`
                        : "ECB daily"}
                    </span>
                  </>
                )}
              </button>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setQaOpen((v) => !v)}
              className="h-8 border-[#0D5C46]/25 text-[#0D5C46] hover:border-[#0D5C46]/45 hover:bg-[#EBF6F2]/60"
            >
              <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.7} />
              Ask Tally AI
            </Button>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1260px] flex-1 space-y-5 px-4 pt-4 pb-28 sm:px-6 sm:pt-5 lg:pb-14">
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

          {activePage === "settings" ? (
            <SettingsPage
              targetCurrency={targetCurrency}
              isRefreshingFx={isRefreshingFx}
              fxPairs={fxPairs}
              agreedRates={agreedRates}
              policy={policy}
              receipts={auditedReceipts}
              onChangeCurrency={handleCurrencyChange}
              onSetAgreedRate={handleSetAgreedRate}
              onChangePolicy={(next) => {
                const prev = policyRef.current;
                setPolicyCustomized(true);
                setPolicy(next);
                const changes: Array<{ field: string; before: string; after: string }> = [];
                if (prev.enabled !== next.enabled) {
                  changes.push({
                    field: "Policy checks",
                    before: prev.enabled ? "Active" : "Paused",
                    after: next.enabled ? "Active" : "Paused",
                  });
                }
                if (prev.maxMealAmount !== next.maxMealAmount) {
                  changes.push({
                    field: "Max meal",
                    before: prev.maxMealAmount !== null ? String(prev.maxMealAmount) : "None",
                    after: next.maxMealAmount !== null ? String(next.maxMealAmount) : "None",
                  });
                }
                if (prev.maxReceiptAmount !== next.maxReceiptAmount) {
                  changes.push({
                    field: "Max receipt",
                    before: prev.maxReceiptAmount !== null ? String(prev.maxReceiptAmount) : "None",
                    after: next.maxReceiptAmount !== null ? String(next.maxReceiptAmount) : "None",
                  });
                }
                if (prev.blockAlcohol !== next.blockAlcohol) {
                  changes.push({
                    field: "Block alcohol",
                    before: prev.blockAlcohol ? "On" : "Off",
                    after: next.blockAlcohol ? "On" : "Off",
                  });
                }
                const prevKw = (prev.customFlagKeywords ?? []).join(", ");
                const nextKw = (next.customFlagKeywords ?? []).join(", ");
                if (prevKw !== nextKw) {
                  changes.push({
                    field: "Keywords",
                    before: prevKw || "None",
                    after: nextKw || "None",
                  });
                }
                if (changes.length > 0) {
                  appendWorkspaceLog(
                    createChangeLogEntry({
                      byUser: activeUserRef.current,
                      action: "policy_updated",
                      documentLabel: "Spending policy",
                      summary: `Updated ${changes.map((c) => c.field.toLowerCase()).join(", ")}`,
                      changes,
                    })
                  );
                }
              }}
            />
          ) : activePage === "split" ? (
            <SplitCostsPanel
              receipts={auditedReceipts}
              members={members}
              split={split}
              onAddMember={(name) => {
                if (members.includes(name)) return;
                setMembers((prev) => [...prev, name]);
              }}
              onRemoveMember={requestRemoveMember}
              onUpdateReceiptSplit={handleUpdateSplitSingle}
              onBulkUpdateReceiptSplit={handleBulkUpdateSplit}
            />
          ) : (
            <>
              {/* Asymmetric Financial Hero KPI Strip */}
              <section
                aria-label="Report summary"
                className="grid gap-3.5 lg:grid-cols-12"
              >
                <TallyCard
                  variant="hero"
                  pattern="tally-marks"
                  spotlight
                  className="p-4 sm:p-5 lg:col-span-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-white/75">
                      Total reportable spend
                    </span>
                    <div className="flex items-center gap-1.5">
                      {customRateCount > 0 && (
                        <Badge variant="hero">
                          {customRateCount} agreed FX
                        </Badge>
                      )}
                      <Badge variant="hero">{targetCurrency}</Badge>
                    </div>
                  </div>

                  <div className="mt-2.5 flex min-h-[34px] items-baseline gap-2.5">
                    {isRefreshingFx ? (
                      <div className="inline-flex items-center gap-2 font-mono text-[18px] font-medium text-[#F4D799] sm:text-[20px]">
                        <Loader2
                          className="h-5 w-5 animate-spin"
                          strokeWidth={2}
                        />
                        <span>Converting to {targetCurrency}...</span>
                      </div>
                    ) : (
                      <AnimatedCurrencyValue
                        value={summary.totalConverted}
                        formatter={(n) => formatMoney(n, targetCurrency)}
                        className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-white sm:text-[32px]"
                      />
                    )}
                  </div>

                  <div className="mt-4">
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/15">
                      {summary.categories.length > 0 && !isRefreshingFx ? (
                        summary.categories.map((c, idx) => (
                          <div
                            key={c.category}
                            title={`${c.category}: ${c.sharePct}%`}
                            style={{
                              width: `${Math.max(3, c.sharePct)}%`,
                              backgroundColor:
                                CATEGORY_SWATCHES[
                                  idx % CATEGORY_SWATCHES.length
                                ],
                            }}
                            className="h-full border-r border-[#082E24]/50 transition-all duration-300 last:border-r-0"
                          />
                        ))
                      ) : (
                        <div className="h-full w-full bg-white/15" />
                      )}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
                      <span className="font-mono tabular-nums">
                        {isRefreshingFx
                          ? "Recalculating tax..."
                          : `Tax ${formatMoney(summary.totalTaxConverted, targetCurrency)}`}
                      </span>
                      {summary.categories.length > 0 && !isRefreshingFx && (
                        <div className="flex flex-wrap items-center gap-2.5">
                          {summary.categories.slice(0, 3).map((c, idx) => (
                            <span
                              key={c.category}
                              className="inline-flex items-center gap-1 text-white/90"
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
                  <TallyCard
                    variant="default"
                    pattern="concentric"
                    spotlight
                    className="flex flex-col justify-between p-4"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-medium text-[#524E48]">
                        Receipts
                      </span>
                      <FileText
                        className="hidden h-3.5 w-3.5 text-[#0D5C46] sm:block"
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

                  <TallyCard
                    variant="default"
                    pattern="ledger-grid"
                    spotlight
                    className="flex flex-col justify-between p-4"
                  >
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

                  <TallyCard
                    variant="default"
                    pattern="diagonal-weave"
                    spotlight
                    role="button"
                    tabIndex={0}
                    onClick={() => setActivePage("settings")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActivePage("settings");
                      }
                    }}
                    className="flex cursor-pointer flex-col justify-between p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46]/35"
                  >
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
                    <div className="truncate text-[11px] leading-4 font-medium text-[#0D5C46]">
                      {!policy.enabled
                        ? "Paused · Edit"
                        : summary.policyViolationCount === 0
                          ? "Compliant · Edit"
                          : "Review · Edit"}
                    </div>
                  </TallyCard>
                </div>
              </section>

              {/* Batch Upload Dropzone */}
              <ReceiptDropzone
                onFilesSelected={handleFilesSelected}
                onLoadSamples={handleLoadSamples}
                onTestDuplicate={handleTestDuplicate}
                hasReceipts={auditedReceipts.length > 0}
                isBusy={isBusy}
                jobs={jobs}
                onDismissJob={handleDismissJob}
              />

              {/* Dashboard Sub-View Toolbar: SlidingTabs (Ledger | Charts) + Quick FX & Policy + Export Dropdown */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SlidingTabs
                    value={activeTab}
                    onChange={setActiveTab}
                    items={[
                      {
                        id: "ledger",
                        label: "Ledger",
                        icon: (
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.65} />
                        ),
                        badge: auditedReceipts.length,
                      },
                      {
                        id: "charts",
                        label: "Charts",
                        icon: (
                          <BarChart3
                            className="h-3.5 w-3.5"
                            strokeWidth={1.65}
                          />
                        ),
                      },
                      {
                        id: "audit",
                        label: "Audit log",
                        icon: (
                          <History
                            className="h-3.5 w-3.5"
                            strokeWidth={1.65}
                          />
                        ),
                        badge: changeLogs.length,
                      },
                    ]}
                  />

                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline-flex">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setActivePage("settings")}
                      >
                        <SlidersHorizontal
                          className="h-3.5 w-3.5 text-[#524E48]"
                          strokeWidth={1.65}
                        />
                        FX &amp; Policy
                      </Button>
                    </span>

                    <ExportDropdown
                      disabled={auditedReceipts.length === 0}
                      onExportCsv={handleExportCsv}
                      onExportPdf={handleExportPdf}
                      align="right"
                      direction="down"
                      size="sm"
                    />
                  </div>
                </div>

                {activeTab === "ledger" && (
                  <LedgerTable
                    receipts={auditedReceipts}
                    targetCurrency={targetCurrency}
                    selectedId={selectedId}
                    isConvertingFx={isRefreshingFx}
                    onSelect={openReceipt}
                    onToggleExclude={handleToggleExclude}
                    onDelete={requestDeleteReceipt}
                  />
                )}

                {activeTab === "charts" && (
                  <SpendingCharts
                    summary={summary}
                    receipts={auditedReceipts}
                    onSelectReceipt={openReceipt}
                  />
                )}

                {activeTab === "audit" && (
                  <AuditLogPanel
                    logs={changeLogs}
                    activeUser={activeUser}
                    members={members}
                    existingReceiptIds={new Set(auditedReceipts.map((r) => r.id))}
                    onChangeActiveUser={setActiveUser}
                    onSelectReceipt={openReceipt}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Floating Tally AI Launcher Button (z-30) */}
      <button
        type="button"
        onClick={() => setQaOpen((v) => !v)}
        aria-label="Open Spending Analyst AI chat"
        className={`fixed right-4 bottom-5 z-30 inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-full border border-[#084736]/30 bg-[#141311] pl-2.5 pr-4 text-[13px] font-medium text-white shadow-[0_10px_28px_rgba(20,19,17,0.24),0_1px_0_rgba(255,255,255,0.14)_inset] transition-[background-color,transform,opacity] duration-200 hover:bg-[#0D5C46] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C46] focus-visible:ring-offset-2 active:scale-[0.97] sm:right-6 sm:bottom-6 ${
          qaStreaming ? "tb-border-beam" : ""
        } ${
          hideFab
            ? "pointer-events-none scale-90 opacity-0"
            : "pointer-events-auto scale-100 opacity-100"
        }`}
      >
        <TallyMark className="h-7 w-7 rounded-full" inverted />
        <span>Ask Tally AI</span>
        {qaStreaming && <span className="h-2 w-2 rounded-full bg-[#F4D799]" />}
      </button>

      {/* Mobile Scrim when Floating Chat Pop-Up is Open (<md only, desktop stays non-blocking!) */}
      <div
        aria-hidden={!qaOpen}
        onClick={() => setQaOpen(false)}
        className={`fixed inset-0 z-40 bg-[#141311]/35 backdrop-blur-[1.5px] transition-[opacity,visibility] duration-200 md:hidden ${
          qaOpen
            ? "pointer-events-auto visible opacity-100"
            : "pointer-events-none invisible opacity-0"
        }`}
      />

      {/* Always-Mounted Pop-Up Expanding Floating Chat Widget (origin-bottom-right) */}
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Tally AI chat widget"
        aria-hidden={!qaOpen}
        className={`fixed right-3 bottom-3 left-3 z-40 flex h-[84dvh] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-[rgba(20,19,17,0.14)] bg-white shadow-[0_24px_64px_rgba(20,19,17,0.26),0_0_0_1px_rgba(20,19,17,0.04)] transition-[transform,opacity,visibility,width,height] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] sm:right-6 sm:bottom-6 sm:left-auto ${
          qaExpanded
            ? "sm:h-[min(760px,86dvh)] sm:w-[540px]"
            : "sm:h-[min(620px,80dvh)] sm:w-[420px]"
        } ${
          qaOpen
            ? "pointer-events-auto visible translate-y-0 scale-100 opacity-100"
            : "pointer-events-none invisible translate-y-4 scale-[0.88] opacity-0"
        }`}
      >
        <SpendingQaPanel
          receipts={auditedReceipts}
          targetCurrency={targetCurrency}
          members={members}
          onSelectReceipt={(id) => {
            openReceipt(id);
          }}
          isActive={qaOpen}
          resetKey={chatResetKey}
          isExpanded={qaExpanded}
          onToggleExpand={() => setQaExpanded((v) => !v)}
          onClose={() => setQaOpen(false)}
          onStreamingChange={setQaStreaming}
        />
      </div>

      {/* Responsive Receipt Details: Bottom Drawer on Mobile (<lg), Centered Modal on Desktop (>=lg) */}
      <AnimatedOverlay
        open={inspectorOpen && Boolean(selectedReceipt)}
        onClose={() => setInspectorOpen(false)}
        ariaLabel="Receipt proof sheet and editor"
        zIndexClass="z-50"
        variant="responsive-detail"
        panelClassName="w-full lg:max-w-4xl"
      >
        <ReceiptInspector
          receipt={selectedReceipt}
          targetCurrency={targetCurrency}
          members={members}
          isUpdatingFx={isRefreshingFx}
          onSaveReceipt={handleSaveReceipt}
          onJumpToReceipt={(id) => {
            setSelectedId(id);
            setActivePage("dashboard");
            setActiveTab("ledger");
          }}
          onToggleExclude={handleToggleExclude}
          onDelete={requestDeleteReceipt}
          onClose={() => setInspectorOpen(false)}
        />
      </AnimatedOverlay>

      {/* Reusable Animated Confirmation Modal for ALL Destructive Actions (z-70) */}
      <ConfirmModal
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title || "Confirm action"}
        description={confirmDialog?.description || ""}
        confirmLabel={confirmDialog?.confirmLabel || "Confirm"}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}
