import type {
  DocumentChangeAction,
  DocumentChangeLog,
  FieldChangeDiff,
  ReceiptRecord,
} from "./types";

let logSeq = 0;

function formatFieldVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "Empty";
  if (Array.isArray(val)) return val.join(", ") || "Empty";
  return String(val);
}

/**
 * Computes exact before -> after field diffs between an existing receipt
 * and a user-submitted edit patch.
 */
export function computeReceiptFieldDiffs(
  before: ReceiptRecord,
  patch: Partial<ReceiptRecord>
): FieldChangeDiff[] {
  const diffs: FieldChangeDiff[] = [];

  const scalarFields: Array<{
    key: keyof Pick<
      ReceiptRecord,
      "merchant" | "date" | "category" | "total" | "currency" | "tax" | "paidBy"
    >;
    label: string;
  }> = [
    { key: "merchant", label: "Merchant" },
    { key: "date", label: "Date" },
    { key: "category", label: "Category" },
    { key: "total", label: "Total" },
    { key: "currency", label: "Currency" },
    { key: "tax", label: "Tax" },
    { key: "paidBy", label: "Paid by" },
  ];

  for (const { key, label } of scalarFields) {
    if (!(key in patch)) continue;
    const prevVal = before[key];
    const nextVal = patch[key];
    if (prevVal !== nextVal) {
      diffs.push({
        field: label,
        before: formatFieldVal(prevVal),
        after: formatFieldVal(nextVal),
      });
    }
  }

  if (patch.splitAmong !== undefined) {
    const prevSplit = [...before.splitAmong].sort().join(", ");
    const nextSplit = [...patch.splitAmong].sort().join(", ");
    if (prevSplit !== nextSplit) {
      diffs.push({
        field: "Split among",
        before: prevSplit || "None",
        after: nextSplit || "None",
      });
    }
  }

  if (patch.lineItems !== undefined) {
    const prevJson = JSON.stringify(before.lineItems);
    const nextJson = JSON.stringify(patch.lineItems);
    if (prevJson !== nextJson) {
      const prevSum = before.lineItems.reduce(
        (s, i) => s + (typeof i.amount === "number" ? i.amount : 0),
        0
      );
      const nextSum = patch.lineItems.reduce(
        (s, i) => s + (typeof i.amount === "number" ? i.amount : 0),
        0
      );
      diffs.push({
        field: "Line items",
        before: `${before.lineItems.length} item${before.lineItems.length === 1 ? "" : "s"} (${prevSum.toFixed(2)})`,
        after: `${patch.lineItems.length} item${patch.lineItems.length === 1 ? "" : "s"} (${nextSum.toFixed(2)})`,
      });
    }
  }

  return diffs;
}

export function createChangeLogEntry(params: {
  byUser: string;
  action: DocumentChangeAction;
  receiptId?: string;
  documentLabel: string;
  summary: string;
  changes?: FieldChangeDiff[];
  timestamp?: string;
}): DocumentChangeLog {
  logSeq += 1;
  return {
    id: `log-${Date.now()}-${logSeq}`,
    timestamp: params.timestamp || new Date().toISOString(),
    byUser: params.byUser.trim() || "Reviewer",
    action: params.action,
    ...(params.receiptId ? { receiptId: params.receiptId } : {}),
    documentLabel: params.documentLabel,
    summary: params.summary,
    ...(params.changes && params.changes.length > 0
      ? { changes: params.changes }
      : {}),
  };
}

export function formatAuditTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}
