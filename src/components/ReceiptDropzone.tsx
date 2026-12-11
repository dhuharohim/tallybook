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
  onLoadSamples: () => void;
  onTestDuplicate: () => void;
  hasReceipts: boolean;
  isBusy: boolean;
  jobs: ProcessingJob[];
}

export function ReceiptDropzone({
  onFilesSelected,
  onLoadSamples,
  onTestDuplicate,
  hasReceipts,
  isBusy,
  jobs,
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
      beam={isBusy}
      className="overflow-hidden"
      aria-label="Receipt upload"
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`p-3.5 transition-colors duration-150 sm:p-4 ${
          dragOver ? "bg-[#EBF6F2]/70" : ""
        }`}
      >
        <div
          className={`flex flex-col gap-3.5 rounded-lg border border-dashed px-4 py-3.5 transition-colors duration-150 md:flex-row md:items-center md:justify-between ${
            dragOver
              ? "border-[#0D5C46] bg-white/80"
              : "border-[rgba(20,19,17,0.16)] bg-[#FAF8F4]/70"
          }`}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${
                dragOver || isBusy
                  ? "border-[#0D5C46]/30 bg-[#EBF6F2] text-[#0D5C46]"
                  : "border-[rgba(20,19,17,0.1)] bg-white text-[#524E48]"
              }`}
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <FileUp className="h-4 w-4" strokeWidth={1.6} />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                  {isBusy ? "Extracting & converting receipts" : "Drop receipts or invoices"}
                </h2>
                <Badge variant="mono">JPG · PNG · PDF</Badge>
              </div>
              <p className="mt-0.5 text-[12px] leading-5 text-[#524E48]">
                Any language or currency. Vision extraction with historical ECB/Frankfurter rates.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              size="md"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
              className="flex-1 sm:flex-none"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
              Upload files
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isBusy}
              onClick={onLoadSamples}
              className="flex-1 sm:flex-none"
              title="Loads 6 synthetic sample receipts across JPY, EUR PDF, IDR, USD, GBP mismatch, and blurry image"
            >
              <FileStack className="h-3.5 w-3.5 text-[#524E48]" strokeWidth={1.6} />
              Load 6 samples
            </Button>

            {hasReceipts && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={isBusy}
                onClick={onTestDuplicate}
                title="Re-upload the first receipt to test duplicate detection"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                Test duplicate
              </Button>
            )}
          </div>
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="border-t border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-4 py-2.5">
          <div className="flex flex-wrap gap-1.5">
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
                  {job.stage === "extracting" && (job.detail || "Reading")}
                  {job.stage === "converting" && "FX lookup"}
                  {job.stage === "done" && (job.detail || "Ready")}
                  {job.stage === "error" && (job.detail || "Failed")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </TallyCard>
  );
}
