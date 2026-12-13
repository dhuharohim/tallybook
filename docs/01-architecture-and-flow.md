# 01. Architecture & System Flow

## High-Level Architecture

Tallybook separates **perceptual AI tasks** (reading messy multilingual receipts and answering natural-language questions via tool calling) from **deterministic financial computation** (currency conversion, arithmetic verification, duplicate detection, policy auditing, cost splitting, change logging, and report exports).

```text
Browser (Next.js 15 Client + React 19)
├── Client Preprocessing (src/lib/client-files.ts)
│   ├── Magic-byte signature validation (JPG/PNG/WebP/GIF/PDF)
│   ├── PDF page rendering + embedded text layer extraction (pdfjs-dist)
│   ├── Adaptive canvas JPEG compression (max 1400px, EXIF stripped)
│   └── SHA-256 file hashing (Web Crypto API)
├── Reload-Resilient Queue (src/lib/job-store.ts)
│   ├── IndexedDB pending_jobs store (6h TTL auto-pruning)
│   └── localStorage workspace persistence (360px compact thumbnails)
├── Deterministic Domain Engines (src/lib/*)
│   ├── audit.ts      -> math mismatch, duplicates, readability, policies
│   ├── analytics.ts  -> summary totals, categories, weekly series, filters
│   ├── split.ts      -> exact minor-unit minimum-transfer settlement
│   ├── changelog.ts  -> timestamped before/after field diffs by user
│   └── export.ts     -> CWE-1236-safe CSV + WinAnsi-safe jsPDF reports
└── Next.js App Router API Routes (Vercel Serverless, maxDuration = 60s)
    ├── POST /api/extract  -> OpenRouter Vision chain + Frankfurter/currency-api FX
    ├── POST /api/fx       -> Batch historical FX lookup (<=100 items/req, chunked <=40)
    └── POST /api/ask      -> Tool-verified streaming Analyst + deterministic local fallback
```

## Receipt Processing Pipeline

```mermaid
flowchart LR
  A["Upload Files / Load Samples"] --> B["Magic-Byte Check & Size <= 15MB"]
  B --> C["PDF Render / Canvas Compress (<=1400px)"]
  C --> D["SHA-256 Hash + Save to IndexedDB"]
  D --> E["POST /api/extract (Concurrency = 3)"]
  E -->|"Remote Vision OK"| F["Zod Schema Validation"]
  E -->|"All Remote Models Fail"| G["PDF Text / Tesseract.js Fallback"]
  F --> H["Deterministic Historical FX (/api/fx)"]
  G --> H
  H --> I["Deterministic Audit & Policy Engine"]
  I --> J["Append Change Log + Flush localStorage"]
  J --> K["Remove IndexedDB Pending Job"]
```

## Vision & Chat Fallback Chains

### Vision Extraction (`/api/extract`)
1. `meta/muse-ember-1.1:free`
2. `nvidia/nemotron-3.5-super-vl:free`
3. `google/gemma-4-31b-it:free`
4. `google/gemma-4-26b-a4b-it:free`
5. Client-side fallback: embedded PDF text layer parser, then browser `tesseract.js` OCR.

Vision attempts share a strict `38s` deadline combined with `req.signal` (`AbortSignal.any`), leaving `>= 17s` for historical FX lookups inside Vercel's `60s` serverless limit.

### Spending Analyst (`/api/ask`)
1. `nvidia/nemotron-3.5-lightning:free`
2. `meta/muse-ember-1.1:free`
3. `nvidia/nemotron-3.5-super-vl:free`
4. Server-side deterministic fallback (`deterministicFallbackAnswer`) using `computeReportSummary`, `filterReceipts`, and `computeSplitSettlement`.

Pre-text stream chunks (tool calls and tool outputs) are buffered per model attempt until the first `text-delta` arrives so a failing model never leaves orphaned tool parts in the chat stream.

## Concurrency & Reliability Guarantees

- **FX Switch Isolation**: Full currency switches increment `fullFxSeqRef` and abort all prior `fxControllersRef`. Per-receipt edits use `receiptFxSeqRef` (`Map<receiptId, seq>`) so slow single-receipt edits cannot overwrite newer currency switches, and vice versa.
- **Batch Chunking**: `refreshFxForItems` chunks requests into `<= 40` items per `/api/fx` call so ledgers with 50+ receipts switch currencies reliably.
- **Workspace Epoch Cancellation**: `executeClearAll` increments `workspaceEpochRef` and aborts `extractAbortRef`, stopping in-flight prep and extraction workers immediately.
- **Crash-Safe Persistence**: Extracted receipts flush synchronously to `localStorage` before `removePendingJob` deletes the corresponding IndexedDB record, while keeping all React 19 `setReceipts` updaters 100% pure.
