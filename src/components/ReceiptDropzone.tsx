"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileStack,
  FileUp,
  Loader2,
  Upload,
} from "lucide-react";
import { Badge, Button, TallyCard } from "@/components/ui/primitives";

export interface ProcessingJob {
  id: string;
  fileName: string;
  stage: "preparing" | "extracting" | "converting" | "done" | "error";
  detail?: string;
}

interface ReceiptDropzoneProps {
  onFilesSelected: (files: File[]) => void;
  onLoadSamples: (mode: "core" | "all") => void;
  onTestDuplicate: () => void;
  hasReceipts: boolean;
  isBusy: boolean;
  jobs: ProcessingJob[];
  onDismissJob?: (jobId: string) => void;
}

export function ReceiptDropzone({
  onFilesSelected,
  onLoadSamples,
  onTestDuplicate,
  hasReceipts,
  isBusy,
  jobs,
  onDismissJob,
}: ReceiptDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <TallyCard
      variant="default"
      pattern="diagonal-weave"
      beam={isBusy}
      aria-label="Receipt upload"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (isBusy) return;
          handleFiles(e.dataTransfer.files);
        }}
        className={`p-3.5 transition-colors duration-150 sm:p-4 ${
          dragOver ? "bg-[#EBF6F2]/80" : ""
        }`}
      >
        <div
          className={`flex flex-col gap-3.5 rounded-xl border border-dashed px-4 py-3.5 transition-colors duration-150 lg:flex-row lg:items-center lg:justify-between ${
            dragOver
              ? "border-[#0D5C46] bg-white/90"
              : "border-[rgba(20,19,17,0.16)] bg-white/75 backdrop-blur-[1px]"
          }`}
        >
          <div className="flex min-w-0 items-start gap-3 lg:items-center">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150 ${
                dragOver || isBusy
                  ? "border-[#0D5C46]/30 bg-[#EBF6F2] text-[#0D5C46]"
                  : "border-[rgba(20,19,17,0.1)] bg-[#FAF8F3] text-[#0D5C46]"
              }`}
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.85} />
              ) : (
                <FileUp className="h-4 w-4" strokeWidth={1.7} />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  {isBusy
                    ? "Extracting receipts (auto-resumes on reload)"
                    : "Drop receipts or invoices"}
                </h2>
                <Badge variant="mono">JPG · PNG · PDF</Badge>
              </div>
              <p className="mt-0.5 text-[12px] leading-5 text-[#524E48]">
                Multilingual vision extraction with historical ECB/Frankfurter daily &amp; agreed FX rates.
              </p>
            </div>
          </div>

          {/* Responsive action bar: full-width stacked on mobile (zero overflow), single row on sm+ */}
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Button
              type="button"
              variant="brand"
              size="sm"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
              className="h-9 w-full px-3.5 sm:w-auto"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
              Upload files
            </Button>

            <div className="flex w-full sm:w-auto">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={() => onLoadSamples("core")}
                className="h-9 flex-1 rounded-r-none border-r-0 px-3 sm:flex-none"
                title="Fast demo: loads 6 core receipts (JPY, German PDF EUR, IDR, USD, mismatch/alcohol GBP, unreadable)"
              >
                <FileStack className="h-3.5 w-3.5 text-[#524E48]" strokeWidth={1.65} />
                Load 6 samples
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={() => onLoadSamples("all")}
                className="h-9 shrink-0 rounded-l-none px-3 font-mono text-[11px] text-[#0D5C46]"
                title="Full benchmark pack: loads all 25 multilingual receipts across 12+ currencies"
              >
                All 25
              </Button>
            </div>

            {hasReceipts && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={onTestDuplicate}
                className="h-9 w-full border-dashed px-3 text-[#524E48] hover:text-[#141311] sm:w-auto"
                title="Re-upload an active receipt to test duplicate detection"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.65} />
                Test duplicate
              </Button>
            )}
          </div>
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-4 py-2.5">
          {jobs.length > 3 && (
            <div className="mb-2 flex items-center justify-between gap-2 text-[11.5px] text-[#524E48]">
              <span className="font-mono font-medium tabular-nums text-[#141311]">
                {jobs.filter((j) => j.stage === "done").length} / {jobs.length} extracted
                {jobs.some((j) => j.stage === "error") && (
                  <span className="ml-2 text-[#C82829]">
                    ({jobs.filter((j) => j.stage === "error").length} failed)
                  </span>
                )}
              </span>
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-[#E5E0D5]">
                <div
                  className="h-full rounded-full bg-[#0D5C46] transition-[width] duration-300"
                  style={{
                    width: `${Math.round(
                      (jobs.filter((j) => j.stage === "done" || j.stage === "error").length /
                        jobs.length) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="inline-flex items-center gap-2 rounded-lg border border-[rgba(20,19,17,0.09)] bg-white px-2.5 py-1 text-[12px] shadow-[0_1px_1px_rgba(20,19,17,0.03)]"
              >
                {job.stage === "done" ? (
                  <Check className="h-3.5 w-3.5 text-[#117A4B]" strokeWidth={2} />
                ) : job.stage === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 text-[#C82829]" strokeWidth={1.75} />
                ) : (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-[#0D5C46]"
                    strokeWidth={1.75}
                  />
                )}
                <span className="max-w-[150px] truncate font-medium text-[#141311]">
                  {job.fileName}
                </span>
                <span className="font-mono text-[11px] text-[#7C766E]">
                  {job.stage === "preparing" && "Preparing"}
                  {job.stage === "extracting" && (job.detail || "Extracting")}
                  {job.stage === "converting" && "FX lookup"}
                  {job.stage === "done" && (job.detail || "Ready")}
                  {job.stage === "error" && (job.detail || "Failed")}
                </span>
                {job.stage === "error" && onDismissJob && (
                  <button
                    type="button"
                    onClick={() => onDismissJob(job.id)}
                    className="ml-0.5 cursor-pointer text-[11px] font-medium text-[#C82829] hover:underline"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </TallyCard>
  );
}
