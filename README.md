# Tallybook

**Edvinci AI Hackathon 2026 — Track: AI for Work (PS-02)**

Turn a messy batch of multilingual, multi-currency receipts (paper photos, PDF invoices, and screenshots) into a single-currency, audited expense report with historical exchange rates, automatic flag checks, source-linked Q&A, spending policies, cost splitting, and CSV/PDF export.

- **Live App:** [https://tallybook-blond.vercel.app](https://tallybook-blond.vercel.app)
- **GitHub Repo:** [https://github.com/dhuharohim/tallybook](https://github.com/dhuharohim/tallybook)
- **Track:** AI for work (`PS-02`)
- **Demo Video:** _(up to 3 minutes — link added before submission)_

---

## The Problem

Freelancers billing international clients, student treasurers reporting event budgets, and small teams reconciling work trips collect receipts across countries, languages, currencies, and tax systems. Typing them into spreadsheets, looking up historical exchange rates for each receipt's date, catching duplicates, checking line-item arithmetic, and verifying policy rules is slow and error-prone.

## How Tallybook Solves It

1. **Batch Upload (JPG / PNG / WebP / PDF / Screenshots):** Drop multiple receipts at once. PDFs are rendered to crisp page images in the browser (`pdfjs-dist`) and hashed with SHA-256 for exact duplicate detection.
2. **Multilingual Structured Extraction:** OpenRouter vision models extract `merchant`, `date`, `total`, `subtotal`, `tax`, `currency`, `category`, `lineItems`, and per-field confidence scores (`0–100%`) validated against a strict Zod schema.
3. **Deterministic Historical FX Conversion:** Currency math is never done by the LLM. Each receipt is converted into the user's chosen report currency using the exchange rate **for that receipt's date** from [Frankfurter](https://frankfurter.dev/) (ECB historical rates), with automatic fallback to `currency-api` for non-ECB currencies.
4. **Automatic Audit & Policy Flags:**
   - `UNREADABLE` — flags blurry, cropped, or illegible receipts without inventing numbers.
   - `MISSING_FIELD` & `LOW_CONFIDENCE` — highlights missing or uncertain values for human review.
   - `TOTAL_MISMATCH` — verifies printed totals against line items (+ tax) deterministically and reports the exact discrepancy.
   - `EXACT_DUPLICATE` & `LIKELY_DUPLICATE` — catches repeated uploads by SHA-256 file hash and fuzzy merchant/date/amount matching.
   - `POLICY_VIOLATION` — checks configurable spending rules (meal limit, single-receipt limit, multilingual alcohol keyword blocking, optional tax requirement).
5. **Human-in-the-Loop Inspector:** Click any row to view the original receipt side-by-side with per-field confidence scores, edit any field inline, and watch historical FX conversion, flags, totals, charts, and splits recalculate immediately.
6. **Floating Source-Linked Spending Analyst:** Open the floating **Ask Tally AI** pop-up from any view to ask natural-language questions (*"How much did we spend on Meals in March?"*, *"Which receipts have flags?"*, *"Who owes whom?"*). The assistant streams live deterministic tool calls (`query_receipts`, `get_spending_summary`, `get_split_settlement`), verified answers, and clickable receipt citations (`R-01`, `R-03`, ...) that open the exact source receipt side-by-side.
7. **Advanced Analytics, Cost Splitting, and CSV / PDF Export:** Interactive cashflow & cumulative spend charts, category allocation donut, original-currency FX exposure, payer audit-risk matrix, exact minor-unit minimum-transfer *who-owes-whom* cost splitting, and downloadable CSV + formatted PDF reports whose totals reconcile to the cent.

---

## How It Uses AI (and Plan for When AI Gets It Wrong)

| Stage | AI / Deterministic Role | Failure & Guardrail Strategy |
| --- | --- | --- |
| **Receipt Vision Extraction** (`/api/extract`) | OpenRouter vision models via Vercel AI SDK (`generateText` + strict Zod parsing) | Multi-model fallback chain (`meta/muse-ember-1.1:free` → `nvidia/nemotron-3.5-super-vl:free` → `google/gemma-4-31b-it:free` → `google/gemma-4-26b-a4b-it:free`). If every remote model fails or hits a rate limit, falls back to local browser OCR via **Tesseract.js**. Unreadable fields are left `null` and flagged — never guessed. |
| **Currency Conversion** (`/api/fx`, `src/lib/fx.ts`) | **100% deterministic code** (no LLM math) | Calls Frankfurter historical API (`api.frankfurter.dev/v1/{date}`) with fallback to `@fawazahmed0/currency-api` on jsDelivr. Same-currency skips network calls; results are cached and rounded deterministically. |
| **Audit & Policy Checks** (`src/lib/audit.ts`) | **100% deterministic code** | Cross-checks line-item sums vs printed totals (both tax-inclusive and tax-exclusive), SHA-256 + fuzzy duplicates, missing/low-confidence fields, and user policy rules on every upload or edit. |
| **Spending Q&A** (`/api/ask`) | Vercel AI SDK tool calling (`query_receipts`, `get_spending_summary`, `get_split_settlement`) | All totals and filters are computed by deterministic JS tools rather than mental LLM arithmetic. If all remote models are unavailable, a local deterministic query fallback still answers with exact figures and receipt links. |

---

## Sample Receipts Pack (Testing All 6 Judge Checks)

All 25 test receipts in [`public/samples/`](public/samples/) are **100% synthetic** (generated via [`scripts/generate-samples.mjs`](scripts/generate-samples.mjs); no real personal receipts). Click **Load 6 samples** for the fast core demo covering all 6 judge checks below, or click **All 25** to benchmark the full multilingual pack (12+ currencies, PDFs, duplicates, and policy triggers):

| File | Language / Currency | What It Tests |
| --- | --- | --- |
| `01-tokyo-ramen-jpy.png` | Japanese (`JPY`) | Non-Latin script, 10% consumption tax (`消費税`), historical JPY conversion |
| `02-berlin-hotel-eur.pdf` | German PDF (`EUR`) | Multi-line PDF invoice rendering, European comma decimals (`288,90 EUR`), 7% MwSt |
| `03-jakarta-kopi-idr.png` | Indonesian (`IDR`) | Dot thousands separator (`Rp 188.700`), 11% PPN, zero-decimal currency handling |
| `04-sf-ride-usd.png` | English screenshot (`USD`) | Ride-share app screenshot extraction, Transport categorization |
| `05-london-pub-mismatch-gbp.png` | English (`GBP`) | Intentional `+£5.00` line-item math mismatch (`TOTAL_MISMATCH`) + alcohol line item (`POLICY_VIOLATION`) |
| `06-blurry-cropped-receipt.jpg` | Degraded / cropped | Heavily blurred & cropped photo — flagged `UNREADABLE` with empty fields rather than guessed numbers |

To test duplicate detection, upload any file twice or click **Test duplicate** in the upload bar.

---

## Local Setup & Running Tests

```bash
# 1. Install dependencies
npm install

# 2. Configure OpenRouter API key (free tier works: https://openrouter.ai/keys)
cp .env.example .env.local
# Edit .env.local and set OPENROUTER_API_KEY=sk-or-v1-...

# 3. Run unit tests (FX, math mismatch, duplicates, policy, cost split, CSV export)
npm test

# 4. Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Libraries, APIs & AI Coding Assistants Used

- **Framework & UI:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **AI & Streaming UI:** Vercel AI SDK (`ai`, `@ai-sdk/react`), `@openrouter/ai-sdk-provider`, `streamdown` (streaming Markdown + animations), `use-stick-to-bottom`, OpenRouter free vision & chat models, Zod, `pdfjs-dist`, `tesseract.js`
- **External APIs:** [OpenRouter API](https://openrouter.ai/), [Frankfurter Historical FX API](https://frankfurter.dev/), [fawazahmed0/currency-api](https://github.com/fawazahmed0/currency-api) (fallback)
- **Export & Testing:** `jspdf`, `jspdf-autotable`, Vitest
- **AI Coding Assistants:** Built with Antigravity / T3 Code AI coding assistant for scaffolding, TypeScript domain logic, API route implementation, UI components, and test verification, with manual architectural direction, live model benchmarking, and end-to-end QA.
