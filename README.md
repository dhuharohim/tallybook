# Tallybook

<p align="left">
  <img src="https://img.shields.io/badge/Next.js-15-0B3B2E?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/React-19-0B3B2E?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-0B3B2E?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Vercel_AI_SDK-Tool_Calling-0D5C46?style=flat-square" alt="Vercel AI SDK" />
  <img src="https://img.shields.io/badge/Vitest-22_passing-117A4B?style=flat-square&logo=vitest&logoColor=white" alt="22 tests passing" />
</p>

**Edvinci AI Hackathon 2026 | Track: AI for Work (`PS-02`)**

Turn a messy batch of multilingual, multi-currency receipts (paper photos, PDF invoices, and app screenshots) into a single-currency, audited expense report with historical exchange rates, automatic flag checks, source-linked Q&A, spending policies, cost splitting, a timestamped document change log, and reconciled CSV/PDF export.

- **Live App:** [https://tallybook-blond.vercel.app](https://tallybook-blond.vercel.app)
- **Demo Video (Loom):** [Watch Demo](https://www.loom.com/share/ea65a1c2bcb74194b90e42dbb736462d)
- **GitHub Repo:** [https://github.com/dhuharohim/tallybook](https://github.com/dhuharohim/tallybook)
- **Track:** AI for Work (`PS-02`)

---

## The Problem

Freelancers billing international clients, student treasurers managing event budgets, and small teams reconciling work trips collect receipts across countries, languages, formats, and tax systems. Manually entering line items into spreadsheets, looking up historical exchange rates for each receipt's exact date, spotting arithmetic discrepancies, catching duplicate uploads, enforcing spending rules, and keeping a record of manual edits is slow and error-prone.

## Key Capabilities

1. **Batch Upload, Validation & Auto-Compression (`JPG` / `PNG` / `WebP` / `GIF` / `PDF`)**
   - Validates raw file signatures (magic bytes) and rejects empty or oversized (>15 MB) files before upload.
   - Renders PDFs in the browser (`pdfjs-dist`, capped to safe canvas bounds), auto-compresses images via canvas (1400px max edge, adaptive JPEG quality, EXIF stripped), and computes SHA-256 hashes for exact duplicate detection.
   - Persists in-flight extraction jobs in **IndexedDB** so refreshing mid-batch automatically resumes pending receipts.
2. **Multilingual Structured Vision Extraction**
   - Extracts `merchant`, `date`, `total`, `subtotal`, `tax`, `currency`, `category`, `lineItems`, and per-field confidence scores (`0-100%`) validated against a strict Zod schema.
   - Refuses to guess illegible fields: blurry or cropped photos return `null` fields and an `UNREADABLE` flag.
3. **Deterministic Historical FX & Reverse Agreed Rates (150+ Currencies)**
   - Currency math is never delegated to the LLM. Every receipt converts using the historical exchange rate for its actual date via [Frankfurter](https://frankfurter.dev/) (ECB rates), with automatic fallback to `@fawazahmed0/currency-api`.
   - Supports **corporate agreed rates** in both direct (`1 EUR = ? IDR`) and **reverse** (`1 USD = ? IDR`) directions using full floating-point reciprocals with a live nominal preview.
4. **Automated Audit Engine & Custom Policy Rules**
   - `UNREADABLE`: flags degraded or non-receipt images without inventing numbers.
   - `MISSING_FIELD` & `LOW_CONFIDENCE`: highlights fields needing human review.
   - `TOTAL_MISMATCH`: checks line-item sums (both tax-inclusive and tax-exclusive) against the printed total and offers a 1-click **Use line sum** repair.
   - `EXACT_DUPLICATE` & `LIKELY_DUPLICATE`: detects exact SHA-256 re-uploads and fuzzy merchant/date/amount matches.
   - `POLICY_VIOLATION`: enforces currency-scaled meal/receipt caps, multilingual alcohol checks (ignoring non-alcoholic items like ginger ale and root beer while catching mixed items), optional tax requirements, and user-defined restricted keywords (e.g. `minibar`, `spa`, `gift card`, including CJK/Thai scripts).
5. **Human-in-the-Loop Proof Sheet & Document Change Log**
   - Inspect any receipt side-by-side with its source image, edit fields with explicit **Save / Discard** controls, and inspect a per-document **Document change log**.
   - Every extraction, field edit (`before -> after` diff), exclusion/inclusion, split update, deletion, FX override, and policy update is recorded with an ISO UTC timestamp and reviewer attribution (`Acting as`) in both the receipt inspector and the workspace **Audit log** tab.
6. **Tool-Verified Tally AI Analyst**
   - Floating chat widget backed by Vercel AI SDK tool calling (`query_receipts`, `get_spending_summary`, `get_split_settlement`) so totals and filters come from deterministic TypeScript code, never mental LLM arithmetic.
   - Every answer links back to clickable receipt citations (`[R-01]`, `[R-05]`) that open the source receipt directly. Hardened with strict scope lock, history sanitization, and untrusted PDF delimiter escaping.
7. **Financial Analytics, Zero-Sum Cost Splitting & Reconciled Exports**
   - Interactive charts for weekly/daily net spend vs tax with cumulative cashflow curve, category allocation donut, original-currency FX exposure, and verified-vs-flagged spend per team member.
   - Exact minor-unit cost splitting (largest-remainder allocation) guarantees zero penny-drift across minimum settlement transfers.
   - Exports formula-injection-safe **CSV** (with `TOTAL` row and `Last Modified / Modified By` audit columns) and formatted **PDF** reports containing the ledger, category breakdown, split transfers, and document change log.

---

## Architecture: AI vs Deterministic Code

| Stage | Component | Role & Failure Strategy |
| --- | --- | --- |
| **Vision Extraction** | [`/api/extract`](src/app/api/extract/route.ts), [`src/lib/openrouter.ts`](src/lib/openrouter.ts) | OpenRouter vision chain (`meta/muse-ember-1.1:free` -> `nvidia/nemotron-3.5-super-vl:free` -> `google/gemma-4-31b-it:free` -> `google/gemma-4-26b-a4b-it:free`) with strict Zod parsing. Falls back to browser PDF text layer / **Tesseract.js** if all remote models are unavailable. |
| **Historical FX** | [`/api/fx`](src/app/api/fx/route.ts), [`src/lib/fx.ts`](src/lib/fx.ts) | **100% deterministic code.** Frankfurter ECB historical API with `currency-api` fallback, ISO 4217 0/2/3-decimal rounding, adaptive rate display, and full-precision reverse agreed rates. |
| **Audit & Policy** | [`src/lib/audit.ts`](src/lib/audit.ts) | **100% deterministic code.** Recomputes math mismatches, SHA-256/fuzzy duplicates, readability, and policy violations on every upload, edit, or currency change. |
| **Change Audit Trail** | [`src/lib/changelog.ts`](src/lib/changelog.ts) | **100% deterministic code.** Generates timestamped, user-attributed `before -> after` field diffs persisted locally and included in CSV/PDF exports. |
| **Spending Q&A** | [`/api/ask`](src/app/api/ask/route.ts), [`src/lib/sanitize.ts`](src/lib/sanitize.ts) | Vercel AI SDK tool calling with model fallback (`nvidia/nemotron-3.5-lightning:free` -> `meta/muse-ember-1.1:free` -> `nvidia/nemotron-3.5-super-vl:free`), buffered stream recovery, strict scope lock, and a local deterministic fallback if remote chat models are offline. |
| **Split & Export** | [`src/lib/split.ts`](src/lib/split.ts), [`src/lib/export.ts`](src/lib/export.ts) | **100% deterministic code.** Minor-unit greedy minimum-transfer settlement, CWE-1236 CSV formula protection, and WinAnsi-safe jsPDF reports. |

---

## Synthetic Sample Receipts Pack

All 25 test receipts in [`public/samples/`](public/samples/) are **100% synthetic** (generated via [`scripts/generate-samples.mjs`](scripts/generate-samples.mjs); zero real personal data). Click **Load 6 samples** for the fast core demo covering all judge checks below, or click **All 25** to benchmark the full multilingual pack across 12+ currencies:

| File | Language / Currency | What It Tests |
| --- | --- | --- |
| `01-tokyo-ramen-jpy.png` | Japanese (`JPY`) | Non-Latin script, 10% consumption tax (`消費税`), zero-decimal historical JPY conversion |
| `02-berlin-hotel-eur.pdf` | German PDF (`EUR`) | Multi-line PDF rendering, European comma decimals (`288,90 EUR`), 7% MwSt |
| `03-jakarta-kopi-idr.png` | Indonesian (`IDR`) | Dot thousands separator (`Rp 188.700`), 11% PPN, zero-decimal IDR handling |
| `04-sf-ride-usd.png` | English screenshot (`USD`) | Ride-share app screenshot extraction and Transport categorization |
| `05-london-pub-mismatch-gbp.png` | English (`GBP`) | Intentional `+£5.00` line-item arithmetic mismatch (`TOTAL_MISMATCH`) + alcohol item (`POLICY_VIOLATION`) |
| `06-blurry-cropped-receipt.jpg` | Degraded / cropped | Heavily blurred & cropped photo flagged `UNREADABLE` with empty fields rather than guessed values |

Click **Test duplicate** in the upload bar to test instant SHA-256 duplicate detection against an active receipt.

---

## Local Setup & Verification

```bash
# 1. Install dependencies
npm install

# 2. Configure OpenRouter API key (free tier works: https://openrouter.ai/keys)
cp .env.example .env.local
# Edit .env.local and set OPENROUTER_API_KEY=sk-or-v1-...

# 3. Run typecheck and 22 unit tests (FX, reverse rates, audit, split, CSV/PDF, security, change logs)
npm run lint
npm test

# 4. Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Documentation

Detailed engineering specs and agent guidelines are maintained alongside the codebase:

| Document | Contents |
| --- | --- |
| [`AGENTS.md`](./AGENTS.md) | Coding agent rules, financial/security invariants, React 19 concurrency rules, and commit verification checklist |
| [`docs/01-architecture-and-flow.md`](./docs/01-architecture-and-flow.md) | System diagram, upload/extraction pipeline, vision/chat fallback chains, and concurrency guarantees |
| [`docs/02-data-model-and-audit-trail.md`](./docs/02-data-model-and-audit-trail.md) | Domain ER diagram, `localStorage` + `IndexedDB` persistence strategy, and document change log lifecycle |
| [`docs/03-api-specification.md`](./docs/03-api-specification.md) | Full request/response contracts, Zod bounds, rate limits, and tool definitions for `/api/extract`, `/api/fx`, and `/api/ask` |
| [`docs/04-security-and-guardrails.md`](./docs/04-security-and-guardrails.md) | Magic-byte validation, EXIF stripping, prompt-injection fencing, scope lock, and CWE-1236 CSV protection |
| [`docs/05-design-system.md`](./docs/05-design-system.md) | Archival Forest Ledger palette, IBM Plex typography, SVG patterns, Portal overlays, and responsive rules |
| [`docs/06-testing-and-agentic-log.md`](./docs/06-testing-and-agentic-log.md) | 22-test Vitest coverage matrix, manual smoke checklist, and transparent agentic engineering log |

---

## Tech Stack & AI Coding Disclosure

- **Framework & UI:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **AI & Document Processing:** Vercel AI SDK (`ai`, `@ai-sdk/react`), `@openrouter/ai-sdk-provider`, `streamdown`, `use-stick-to-bottom`, Zod, `pdfjs-dist`, `tesseract.js`
- **External APIs:** [OpenRouter](https://openrouter.ai/), [Frankfurter Historical FX API](https://frankfurter.dev/), [fawazahmed0/currency-api](https://github.com/fawazahmed0/currency-api)
- **Export & Testing:** `jspdf`, `jspdf-autotable`, Vitest (22 unit tests passing)
- **AI Coding Assistants:** Built with Antigravity / T3 Code AI coding assistant for TypeScript scaffolding, deterministic domain logic, API routes, security hardening, and UI polish, paired with manual architectural direction, live testing, and end-to-end QA.
