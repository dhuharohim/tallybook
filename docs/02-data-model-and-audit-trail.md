# 02. Data Model & Audit Trail

All domain types live in [`src/lib/types.ts`](../src/lib/types.ts). Tallybook runs fully client-persisted (`localStorage` + `IndexedDB`) with zero external database setup required for reviewers or solo users.

## Core Entities

```mermaid
erDiagram
  RECEIPT_RECORD ||--o{ LINE_ITEM : contains
  RECEIPT_RECORD ||--o| FX_CONVERSION : converts_via
  RECEIPT_RECORD ||--o{ AUDIT_FLAG : flagged_by
  RECEIPT_RECORD ||--o{ DOCUMENT_CHANGE_LOG : tracked_by
  DOCUMENT_CHANGE_LOG ||--o{ FIELD_CHANGE_DIFF : records

  RECEIPT_RECORD {
    string id PK "e.g. R-01"
    string fileName
    string fileHash "SHA-256 hex"
    boolean isReadable
    number readabilityScore "0..1"
    string merchant "nullable"
    string date "YYYY-MM-DD nullable"
    number total "nullable"
    number subtotal "nullable"
    number tax "nullable"
    string currency "ISO 4217 nullable"
    string category "ExpenseCategory nullable"
    boolean excluded
    string paidBy
    string createdAt "ISO 8601 UTC"
  }

  FX_CONVERSION {
    string from "ISO 4217"
    string to "ISO 4217"
    number rate "active multiplier"
    number dailyRate "historical ECB/API rate"
    number agreedRate "optional corporate override"
    string rateMode "daily | agreed"
    string rateDate "YYYY-MM-DD"
    number convertedTotal
    number convertedTax "nullable"
    string source "frankfurter | currency-api | same-currency | agreed-rate"
  }

  AUDIT_FLAG {
    string id PK
    string code "UNREADABLE | MISSING_FIELD | LOW_CONFIDENCE | TOTAL_MISMATCH | EXACT_DUPLICATE | LIKELY_DUPLICATE | POLICY_VIOLATION | FX_UNAVAILABLE"
    string severity "error | warning"
    string message
    string relatedReceiptId "optional"
  }

  DOCUMENT_CHANGE_LOG {
    string id PK
    string timestamp "ISO 8601 UTC"
    string byUser "Reviewer name or Vision AI"
    string action "extracted | edited | excluded | included | split_updated | deleted | fx_agreed | policy_updated"
    string receiptId "optional"
    string documentLabel
    string summary
  }

  FIELD_CHANGE_DIFF {
    string field
    string before
    string after
  }
```

## Persistence Strategy

### 1. Workspace State (`localStorage`, key: `tallybook_state_v1`)
Stores:
- `receipts`: `ReceiptRecord[]` with compact `360px` JPEG thumbnails (`~12-20 KB` each via `makeCompactThumbnail`) so 30+ receipts stay well within the 5 MB browser quota.
- `targetCurrency`: active 3-letter ISO 4217 report currency.
- `agreedRates`: `Record<string, number>` keyed as `"FROM->TO"` storing full floating-point forward multipliers (`1 FROM = rate TO`).
- `policy` & `policyCustomized`: `SpendingPolicy` limits, alcohol rule, and `customFlagKeywords`.
- `members`: team member list for cost splitting.
- `activeUser`: current reviewer name (`Acting as`) stamped on all manual document changes.
- `changeLogs`: workspace-wide chronological log (capped at newest `500` entries).

If `localStorage` throws `QuotaExceededError`, Tallybook automatically retries without thumbnails and warns the user via banner to export CSV/PDF. On hydration, stored receipts are validated with `isValidHydratedReceipt` so malformed storage never crashes the UI.

### 2. Pending Extraction Queue (`IndexedDB`, DB: `tallybook_jobs_db`, Store: `pending_jobs`)
Stores in-flight `PersistedPendingJob` objects (`imageDataUrl`, `thumbnailDataUrl`, `fileHash`, `textHint`, or `sampleUrl`) with a 6-hour TTL:
- Incremental writes happen per file during batch preparation.
- Completed or permanently failed jobs are removed immediately.
- Expired (>6h) records are actively deleted during `loadPendingJobs` to prevent blob accumulation.

## Document Change Audit Trail

Every mutation writes a `DocumentChangeLog` entry via [`src/lib/changelog.ts`](../src/lib/changelog.ts):

| Action | Trigger | Recorded Diffs | Visible In |
| --- | --- | --- | --- |
| `extracted` | Vision AI / OCR extraction or duplicate test upload | Model used + uploader attribution | Inspector, Audit log tab, CSV, PDF |
| `edited` | Manual field or line-item save in `ReceiptInspector` | Exact `before -> after` per changed scalar/line-item field | Inspector, Audit log tab, CSV, PDF |
| `excluded` / `included` | Toggle include/exclude in Ledger or Inspector | `Status: Included -> Excluded` (or reverse) | Inspector, Audit log tab, CSV, PDF |
| `split_updated` | Single or bulk payer / participant update in Split Costs | `Paid by` and/or `Split among` diff | Inspector, Audit log tab, CSV, PDF |
| `deleted` | Confirmed receipt deletion | Preserves deleted receipt ID & label | Audit log tab, PDF |
| `fx_agreed` | Set or reset corporate agreed FX rate | `PAIR: Daily -> rate` (or reset) | Audit log tab, PDF |
| `policy_updated` | Policy cap, toggle, or custom keyword change | Changed rule fields | Audit log tab, PDF |
