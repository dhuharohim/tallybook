# AGENTS.md: Coding Agent Guidelines for Tallybook

This repository is built and maintained with an agentic engineering workflow. Any coding agent (Antigravity, Claude Code, Cursor, Codex, etc.) working in this repository must follow these rules.

## 1. Architecture & Module Boundaries
- **Stack**: Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Vercel AI SDK (`ai`, `@ai-sdk/react`), `@openrouter/ai-sdk-provider`, Zod, Recharts, `pdfjs-dist`, `tesseract.js`, `jspdf`, `jspdf-autotable`, and Vitest.
- **Directory layout**:
  - `src/app/api/`: Route handlers (`/api/extract`, `/api/fx`, `/api/ask`) with Zod validation, IP rate limiting, and `AbortSignal.any` timeouts.
  - `src/lib/`: Pure deterministic business logic (`fx.ts`, `audit.ts`, `analytics.ts`, `split.ts`, `export.ts`, `changelog.ts`, `sanitize.ts`, `openrouter.ts`, `rate-limit.ts`, `client-files.ts`, `job-store.ts`, `currencies.ts`, `types.ts`).
  - `src/components/`: UI modules (`TallybookApp.tsx`, `LedgerTable.tsx`, `ReceiptInspector.tsx`, `ReceiptDropzone.tsx`, `SpendingCharts.tsx`, `SplitCostsPanel.tsx`, `SettingsPage.tsx`, `AuditLogPanel.tsx`, `SpendingQaPanel.tsx`) and shared primitives in `src/components/ui/`.
  - `docs/`: System architecture, data model, API spec, security model, design system, and testing/agentic development log.
- **Strict TypeScript**: Never introduce `any` or suppress errors with `@ts-ignore`.

## 2. Core Financial & Deterministic Invariants
- **No LLM arithmetic**: Vision and chat models must NEVER compute converted currency amounts, report totals, line-item math checks, or split-cost balances. All financial calculations live in deterministic TypeScript under `src/lib/`.
- **Exact currency matching**: Always access converted amounts via `getMatchingFx(receipt, targetCurrency)` (`src/lib/fx.ts`) so stale-currency amounts never mix into totals, splits, charts, exports, or AI answers.
- **Reverse FX precision**: Store user-entered reverse rates (`1 TO = x FROM`) as full floating-point reciprocals (`1 / x`) via `resolveForwardFxRate` with zero premature rounding. Display small rates with `formatFxRate`.
- **Zero-sum cost splitting**: `computeSplitSettlement` (`src/lib/split.ts`) operates in exact minor units (cents/yen/fils) using largest-remainder allocation so `sum(shares) === totalShared` and `sum(net) === 0`.
- **Anti-hallucination**: Unreadable receipt fields must remain `null` and receive an `UNREADABLE` or `MISSING_FIELD` flag. Never fabricate dates, merchants, or totals.
- **Document change audit trail**: Every mutation on a receipt or workspace policy/FX setting must append a timestamped, user-attributed `DocumentChangeLog` entry via `src/lib/changelog.ts`.

## 3. Concurrency & React 19 State Safety
- Keep all `setState((prev) => ...)` updaters 100% pure (zero ref mutations, `localStorage` writes, or nested `setState` calls inside updaters).
- Track full currency switches (`fullFxSeqRef`) independently from per-receipt FX refreshes (`receiptFxSeqRef`), and chunk `/api/fx` batches to `<= 40` items.
- Increment `workspaceEpochRef` and abort `extractAbortRef` / `fxControllersRef` on workspace reset so in-flight workers cannot resurrect cleared receipts.

## 4. Security & Privacy Invariants
- **Zero secrets in git**: Never commit `.env.local`, API keys, or real personal receipts. All files under `public/samples/` must remain synthetic.
- **Upload validation**: Enforce magic-byte file signature checks (`client-files.ts`), 15 MB raw cap, canvas JPEG re-encoding (strips EXIF), and strict server Zod checks.
- **Prompt & CSV injection**: Strip `<` / `>` and `</untrusted_pdf_text>` in `sanitizeOcrHint`, sanitize `receipts` and chat history in `src/lib/sanitize.ts`, keep `sendReasoning: false` on `/api/ask`, and neutralize CWE-1236 CSV formula prefixes including leading whitespace and pipes in `src/lib/export.ts`.

## 5. Archival Forest Ledger UI Rules
- Follow `docs/05-design-system.md`: Deep Forest Ledger (`#0B3B2E`), Warm Vellum (`#F4F2EC`), Antique Brass (`#E9C77B`), and Obsidian Ink (`#141311`), with `font-mono tabular-nums` on every financial figure.
- Render floating popovers (`CurrencyPicker`, `DateRangePicker`, `ExportDropdown`) and overlays (`AnimatedOverlay`, `ConfirmModal`) via `ReactDOM.createPortal(..., document.body)` with Escape stack isolation (`hasActiveOverlay()`).
- Keep controls accessible: no nested interactive elements, proper `htmlFor`/`id` label bindings, and keyboard handlers on clickable cards.

## 6. Verification Before Every Commit
```bash
npm run lint
npm test
npm run build
```
Any change to `src/lib/*` math, audit rules, sanitization, export, or change logging must include or update Vitest unit tests in `src/lib/__tests__/engine.test.ts`.
