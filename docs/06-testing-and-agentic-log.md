# 06. Testing Guide & Agentic Development Log

## Automated Test Suite (22 Vitest Unit Tests)

Run all verification checks locally:

```bash
npm run lint   # TypeScript strict check (tsc --noEmit)
npm test       # 22 Vitest unit tests in src/lib/__tests__/engine.test.ts
npm run build  # Full Next.js 15 production build
```

### Coverage Matrix (`src/lib/__tests__/engine.test.ts`)

| Domain | Tests | Verified Invariants |
| --- | --- | --- |
| **FX Engine** | 4 | Same-currency zero-network fast path, Frankfurter historical lookup + rounding, `currency-api` fallback, exact full-precision reverse FX rate reciprocals (`1 USD = 16,500 IDR` -> `Rp 165,000 = $10.00` exact) |
| **Audit & Policy Engine** | 7 | Tax-inclusive & tax-exclusive line-item math pass, exact discrepancy detection (`TOTAL_MISMATCH`), unreadable blurry handling without inventing values, SHA-256 exact & fuzzy duplicates, meal/alcohol policy caps, non-alcoholic exclusions (`Ginger Ale`, `Root Beer`) vs mixed-item bypass (`Root Beer & Draft Beer`), custom & CJK restricted keywords |
| **Analytics & Cost Splitting** | 4 | Minimum-transfer settlement, zero-sum minor-unit split without penny drift (`$10 / 3`), stale-currency isolation (`JPY` ignored in `USD` split), month & `"Uncategorized"` receipt filters |
| **Locale & Export Safety** | 3 | European/Indonesian/3-decimal KWD/`0.500`/negative `-188.700` locale parsing, CSV `TOTAL` reconciliation, CWE-1236 formula injection neutralization (including leading whitespace and pipe) |
| **Security & Change Log** | 4 | Prompt-injection stripping on receipt fields & flags, spoofed `system`/`tool` message removal + char-budget truncation stripping leading assistant turns, `</untrusted_pdf_text>` delimiter breakout prevention, timestamped per-field `before -> after` document diffs & CSV audit columns |

## Manual Live Smoke Checklist
1. Click **Load 6 samples** -> verify all 6 synthetic receipts extract in parallel (JPY, German PDF EUR, IDR, USD, GBP mismatch/alcohol, blurry unreadable).
2. Inspect `R-05` -> click **Use line sum** -> **Save changes** -> confirm `TOTAL_MISMATCH` clears and **Document change log** records timestamp, actor, and `before -> after` diff.
3. Click **Test duplicate** -> confirm `EXACT_DUPLICATE` triggers via SHA-256 -> exclude duplicate -> confirm totals exclude it.
4. Switch currency in sidebar (`USD` -> `IDR` / `INR`) -> test **Reverse** agreed rate with live preview in **FX & Policy**.
5. Open **Charts** -> toggle Weekly/Daily cashflow, inspect Donut, Currency FX exposure, and Payer audit risk.
6. Open **Ask Tally AI** -> ask about flags/totals -> verify tool call + clickable `[R-05]` citation -> verify off-topic prompt is politely refused.
7. Open **Audit log** & **Split costs** -> export **CSV** and **PDF** -> verify totals and change log match UI.

---

## Agentic Engineering Log

Tallybook was built solo in 48 hours using **T3 Code** with **Antigravity** and parallel specialist review subagents:

| Phase | Workflow / Agents | Key Outcomes |
| --- | --- | --- |
| **1. Core MVP & Vision Pipeline** | Antigravity | Scaffolded Next.js 15 + OpenRouter multi-model vision chain + Frankfurter/currency-api historical FX + deterministic audit, split, and CSV/PDF export engines + 25 synthetic sample generator |
| **2. Security & Guardrail Hardening** | Antigravity + live adversarial testing | Locked `/api/ask` with 8-rule scope/jailbreak policy, `sendReasoning: false`, allowlist `sanitize.ts`, `<untrusted_pdf_text>` fencing, and security headers; verified 6/6 live jailbreak probes |
| **3. Archival Forest Ledger UI & UX** | Antigravity + `unslop` pass | Redesigned into Deep Forest Ledger spine + Warm Vellum workspace, Portal-based 150+ currency picker, DateRangePicker, Reverse FX with live preview, multi-chart analytics, and mobile polish |
| **4. Parallel EGM Review Loop (2 Passes)** | `egm-codebase-details`, `egm-design`, `egm-zoom-out` | Caught and resolved real P0/P1 issues: FX switch sequence races, >50-receipt `/api/fx` batch chunking, workspace epoch abort on clear, minor-unit zero-sum split math, CWE-1236 whitespace/pipe CSV hardening, React 19 updater purity, Escape overlay stack ordering, and magic-byte upload checks |
| **5. Audit Trail & Submission** | Antigravity | Added per-receipt and workspace-wide timestamped `DocumentChangeLog` with user attribution, field diffs, CSV/PDF audit integration, 22 passing Vitest tests, Loom demo, and full `docs/` suite |
