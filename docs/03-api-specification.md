# 03. API Specification

All API endpoints are Next.js App Router route handlers under `src/app/api/` with `maxDuration = 60`, Zod request validation, and IP-scoped rate limiting (`src/lib/rate-limit.ts`).

---

## 1. `POST /api/extract`

Extracts structured receipt JSON from a preprocessed receipt image using the OpenRouter vision fallback chain, then converts the extracted total and tax to `targetCurrency` using deterministic historical FX rates.

- **Rate Limit**: `90 req / 60s` per IP
- **Timeout Budget**: `38s` max vision loop + remaining budget (`<= 55s` total) for FX lookup, linked to `req.signal` via `AbortSignal.any`.

### Request Body
```json
{
  "imageDataUrl": "data:image/jpeg;base64,/9j/4AAQ...",
  "fileName": "02-berlin-hotel-eur.pdf",
  "targetCurrency": "USD",
  "ocrTextHint": "Optional PDF embedded text layer (<= 4000 chars)"
}
```

### Validation Constraints
- `imageDataUrl`: matches `^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$`, length `30 .. 5,500,000`.
- `fileName`: max `255` chars, control characters stripped via `sanitizeFileName`.
- `targetCurrency`: strict `^[A-Za-z]{3}$` (defaults to `"USD"`).
- `ocrTextHint`: max `4000` chars, sanitized via `sanitizeOcrHint` (strips control chars, `<`, `>`, and `</untrusted_pdf_text>`) and wrapped in `<untrusted_pdf_text>` tags.

### Response (`200 OK`)
```json
{
  "extraction": {
    "isReadable": true,
    "readabilityScore": 0.98,
    "readabilityNote": null,
    "sourceLanguage": "German",
    "merchant": "Hotel Mitte Berlin GmbH",
    "date": "2025-03-14",
    "total": 288.9,
    "subtotal": 270.0,
    "tax": 18.9,
    "currency": "EUR",
    "category": "Lodging",
    "lineItems": [
      { "description": "Standard Room (2 Nights)", "quantity": 2, "amount": 240.0 },
      { "description": "Breakfast Buffet", "quantity": 2, "amount": 30.0 }
    ],
    "confidence": {
      "merchant": 0.99,
      "date": 0.99,
      "total": 0.99,
      "currency": 0.99,
      "tax": 0.96,
      "category": 0.95
    }
  },
  "fx": {
    "from": "EUR",
    "to": "USD",
    "rate": 1.0879,
    "rateDate": "2025-03-14",
    "requestedDate": "2025-03-14",
    "convertedTotal": 314.29,
    "convertedTax": 20.56,
    "source": "frankfurter"
  },
  "fxError": null,
  "modelUsed": "meta/muse-ember-1.1:free",
  "attemptedModels": ["meta/muse-ember-1.1:free"]
}
```

### Error Responses
- `400`: Invalid payload schema.
- `429`: Rate limit reached (`resetInSec` in error message).
- `499`: Client aborted request.
- `500`: Missing `OPENROUTER_API_KEY`.
- `502`: Every remote vision model failed or was rate-limited (client automatically falls back to PDF text / Tesseract.js OCR).

---

## 2. `POST /api/fx`

Batch historical FX conversion for currency switches or manual receipt edits.

- **Rate Limit**: `60 req / 60s` per IP

### Request Body
```json
{
  "targetCurrency": "IDR",
  "items": [
    {
      "id": "R-01",
      "total": 3190,
      "tax": 290,
      "from": "JPY",
      "date": "2025-03-11"
    }
  ]
}
```

### Validation Constraints
- `targetCurrency`: `^[A-Za-z]{3}$`
- `items`: array max `100` items (client chunks in groups of `40`).
- `total`, `tax`: finite numbers bounded within `[-1e12, 1e12]` or `null`.

### Response (`200 OK`)
```json
{
  "targetCurrency": "IDR",
  "results": {
    "R-01": {
      "fx": {
        "from": "JPY",
        "to": "IDR",
        "rate": 111.05,
        "rateDate": "2025-03-11",
        "requestedDate": "2025-03-11",
        "convertedTotal": 354250,
        "convertedTax": 32205,
        "source": "frankfurter"
      },
      "fxError": null
    }
  }
}
```

---

## 3. `POST /api/ask`

Streaming AI SDK UI message endpoint for Tally AI Expense Analyst with deterministic ledger tool calling and automatic local fallback.

- **Rate Limit**: `45 req / 60s` per IP
- **Streaming Protocol**: Vercel AI SDK `createUIMessageStreamResponse` (`sendReasoning: false` + server-side reasoning strip).

### Request Body
```json
{
  "messages": [{ "id": "u-1", "role": "user", "parts": [{ "type": "text", "text": "Which receipts have flags?" }] }],
  "targetCurrency": "USD",
  "members": ["Alex", "Sam", "Jordan"],
  "receipts": [ /* lean sanitized receipt snapshots including lineItems and fx */ ]
}
```

### Registered Deterministic Tools
1. `query_receipts(category?, month?, currency?, merchantContains?, flagCode?, paidBy?, includeExcluded?)`: Filters receipts and computes exact `totalConverted`, `totalTax`, `lineItems`, `fxRate`, `fxSource`, `fxRateMode`, and `flags`.
2. `get_spending_summary()`: Returns exact `ReportSummary` (totals, category shares, weekly totals, error/warning/policy counts).
3. `get_split_settlement()`: Returns exact minor-unit `SplitSummary` (member balances and minimum settlement transfers).

### Error Responses
- `400`: Invalid payload, malformed message array, or missing user prompt.
- `429`: Rate limit reached.
