"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileStack,
  Loader2,
  Upload,
} from "lucide-react";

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
    <section
      aria-label="Receipt upload"
      className="rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)]"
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
        className={`flex flex-col gap-4 rounded-xl p-4 transition-colors duration-150 sm:p-5 md:flex-row md:items-center md:justify-between ${
          dragOver ? "bg-[#1B49C8]/[0.05] ring-2 ring-inset ring-[#1B49C8]/35" : ""
        }`}
      >
        <div className="min-w-0">
          <h2 className="text-[15px] font-medium text-[#171614]">
            Add receipts to this report
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-[#57534E]">
            Drop JPG, PNG, PDF invoices, or screenshots in any language and currency
          </p>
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
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#1B49C8] px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#153BA3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] active:scale-[0.98] disabled:opacity-50 sm:h-9 sm:flex-none"
          >
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            Upload receipts
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onLoadSamples}
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-[rgba(23,22,20,0.14)] bg-[#F6F5F2] px-4 text-[13px] font-medium text-[#171614] transition-[background-color,transform] duration-150 hover:bg-[#EFECE6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] active:scale-[0.98] disabled:opacity-50 sm:h-9 sm:flex-none"
            title="Loads 6 synthetic sample receipts across JPY, EUR PDF, IDR, USD, GBP mismatch, and blurry image"
          >
            <FileStack className="h-4 w-4 text-[#57534E]" strokeWidth={1.5} />
            Load 6 samples
          </button>

          {hasReceipts && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onTestDuplicate}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[rgba(23,22,20,0.1)] bg-white px-3 text-[13px] font-medium text-[#57534E] transition-[background-color,color,transform] duration-150 hover:bg-[#F6F5F2] hover:text-[#171614] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B49C8] active:scale-[0.98] disabled:opacity-50 sm:h-9"
              title="Re-upload the first receipt to test duplicate detection"
            >
              <Copy className="h-4 w-4" strokeWidth={1.5} />
              Test duplicate
            </button>
          )}
        </div>
      </div>

      {jobs.length > 0 && (
        <div className="border-t border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap gap-2">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="inline-flex items-center gap-2 rounded-md border border-[rgba(23,22,20,0.09)] bg-white px-3 py-1.5 text-[12px]"
              >
                {job.stage === "done" ? (
                  <Check className="h-4 w-4 text-[#15803D]" strokeWidth={1.5} />
                ) : job.stage === "error" ? (
                  <AlertCircle className="h-4 w-4 text-[#DC2626]" strokeWidth={1.5} />
                ) : (
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#1B49C8]"
                    strokeWidth={1.5}
                  />
                )}
                <span className="max-w-[160px] truncate font-medium text-[#171614]">
                  {job.fileName}
                </span>
                <span className="text-[#78716C]">
                  {job.stage === "preparing" && "Preparing"}
                  {job.stage === "extracting" && (job.detail || "Reading")}
                  {job.stage === "converting" && "Converting FX"}
                  {job.stage === "done" && (job.detail || "Ready")}
                  {job.stage === "error" && (job.detail || "Failed")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
