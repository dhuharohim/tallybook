"use client";

import { useRef, useState } from "react";
import { Upload, Sparkles, Copy, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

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
    <div className="rounded-xl border border-[#E2E6EE] bg-white">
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
        className={`flex flex-col gap-4 p-5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          dragOver ? "bg-[#1E4FD8]/[0.05] ring-2 ring-inset ring-[#1E4FD8]/40 rounded-xl" : ""
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] text-[#1E4FD8]">
            <Upload className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#141923]">
              Drop receipts here or pick files from your device
            </h2>
            <p className="mt-0.5 text-xs text-[#5A6475]">
              Batch upload JPG, PNG, WebP, PDF invoices, or screenshots in any language and currency.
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
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4FD8] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-[#1942B8] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload receipts
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onLoadSamples}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DAE5] bg-white px-3 py-2 text-xs font-medium text-[#141923] transition hover:bg-[#F7F8FA] disabled:opacity-50"
            title="Runs 6 synthetic receipts (Japanese JPY, German PDF EUR, Indonesian IDR, US USD, UK GBP math-mismatch + alcohol, and blurry cropped) through live extraction"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#1E4FD8]" />
            Load sample pack (6)
          </button>

          {hasReceipts && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onTestDuplicate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] px-2.5 py-2 text-xs font-medium text-[#5A6475] transition hover:text-[#141923] disabled:opacity-50"
              title="Re-upload the first receipt to verify duplicate detection"
            >
              <Copy className="h-3.5 w-3.5" />
              Test duplicate
            </button>
          )}
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="border-t border-[#E2E6EE] bg-[#F9FAFC] px-5 py-3">
          <div className="flex flex-wrap gap-2">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E6EE] bg-white px-2.5 py-1 text-xs"
              >
                {job.stage === "done" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                ) : job.stage === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 text-[#B91C1C]" />
                ) : (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E4FD8]" />
                )}
                <span className="max-w-[160px] truncate font-medium text-[#141923]">
                  {job.fileName}
                </span>
                <span className="text-[#5A6475]">
                  {job.stage === "preparing" && "Preparing…"}
                  {job.stage === "extracting" && "Reading AI…"}
                  {job.stage === "converting" && "FX + audit…"}
                  {job.stage === "done" && (job.detail || "Done")}
                  {job.stage === "error" && (job.detail || "Failed")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
