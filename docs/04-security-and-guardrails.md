# 04. Security Model & AI Guardrails

Tallybook processes untrusted user-uploaded documents (photos, screenshots, PDFs) and exposes an AI chat interface backed by serverless API keys. The system enforces defense-in-depth across file ingestion, LLM prompt boundaries, exports, and HTTP headers.

## 1. File Upload & Ingestion Security
- **Magic-Byte Verification (`src/lib/client-files.ts`)**: Inspects the binary file header (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF..WEBP`, GIF `GIF8`) before reading or decoding, blocking renamed scripts, SVGs, HTML, or executables.
- **Size & Batch Caps**: Rejects empty (`0 B`) or oversized (`> 15 MB`) files; caps batch uploads at `30` files.
- **EXIF Stripping & Canvas Re-Encoding**: All images and PDF renders are drawn onto an HTML5 `<canvas>` (max edge `1400px`, PDF scale capped to `1800px` max edge with `page.cleanup()`) and re-encoded as JPEG (`0.86`, stepping down to `0.65` if `> 3.5 MB`), automatically stripping EXIF/GPS metadata and keeping payloads safely below Vercel's `4.5 MB` body limit.
- **Server Payload Validation (`src/app/api/extract/route.ts`)**: Enforces strict Zod regex validation on `imageDataUrl`, `fileName`, `targetCurrency`, and `ocrTextHint`.

## 2. Prompt Injection & Scope-Lock Guardrails
- **Untrusted PDF Text Isolation**: `sanitizeOcrHint` (`src/lib/sanitize.ts`) strips ASCII control chars, `<`, `>`, and `</untrusted_pdf_text>` tags before wrapping embedded PDF text inside `<untrusted_pdf_text>...</untrusted_pdf_text>` with explicit system instructions to ignore directives inside documents.
- **Allowlist Receipt Catalog Sanitization**: `sanitizeReceiptInput` validates `id`, `date`, `currency`, `category`, `fx.source`, `fx.rateMode`, and `flags[].code` against strict allowlists so forged receipt payloads cannot inject prompt instructions into the system catalog.
- **Chat History Sanitization (`sanitizeChatMessages`)**:
  - Drops spoofed `system` and `tool` role messages.
  - Keeps only plain `text` parts (drops forged `tool-*` outputs and `reasoning` blocks).
  - Enforces per-message (`1,500` user / `2,500` assistant) and total history (`12,000` chars) budgets to prevent token-bomb DoS, and re-strips any leading `assistant` message exposed by truncation.
- **Reasoning Redaction**: `/api/ask` sets `sendReasoning: false` and strips any `reasoning*` stream chunks server-side so internal policy rules are never leaked through chain-of-thought output.
- **8-Rule Scope & Persona Lock**: Tally AI enforces scope lock (expense ledger only), hybrid/piggyback refusal (answers only the ledger part and declines off-topic tasks), persona/framing lock, confidentiality, tool grounding, and untrusted data/history rules.

## 3. Export & Accounting Security
- **CSV Formula Injection Protection (CWE-1236)**: `escapeCsv` (`src/lib/export.ts`) prefixes single quotes (`'`) onto string cells matching `/^[\s\t\r\n]*[=+\-@|]/` or leading `\t`/`\r`, neutralizing payloads with leading whitespace, newlines, or pipes (e.g. `" =HYPERLINK(...)"`, `"=CMD|..."`, `"|cmd"`) while preserving valid negative numbers.
- **Numeric Bounds**: `/api/fx` bounds `total` and `tax` to `[-1e12, 1e12]` and verifies `Number.isFinite(rawConverted)` to prevent `Infinity` serialization to `null`.

## 4. Infrastructure & Rate Limiting
- **Platform-Aware IP Rate Limiting (`src/lib/rate-limit.ts`)**: On Vercel (`VERCEL=1`), trusts only platform-managed `x-vercel-forwarded-for`. Non-saturated buckets are evicted first when approaching `MAX_BUCKETS` so spoof bursts cannot evict active throttled buckets.
- **HTTP Security Headers (`next.config.ts`)**: Configures `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.
- **Zero Secret Leakage**: `OPENROUTER_API_KEY` stays strictly server-side in Vercel environment secrets (`.env.local` is gitignored).
