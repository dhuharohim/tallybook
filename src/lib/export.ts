import { formatFxRate, getCurrencyDecimals, getMatchingFx } from "./fx";
import type {
  DocumentChangeLog,
  ReceiptRecord,
  ReportSummary,
  SplitSummary,
} from "./types";

const FORMULA_PREFIX_RE = /^[\s\t\r\n]*[=+\-@|]/;

function escapeCsv(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Neutralize CSV formula injection (CWE-1236) including leading whitespace/newlines/pipes
  if (typeof value === "string" && (FORMULA_PREFIX_RE.test(str) || /^[\t\r]/.test(str))) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvReport(
  receipts: ReceiptRecord[],
  summary: ReportSummary
): string {
  const target = summary.targetCurrency;
  const headers = [
    "Receipt ID",
    "Status",
    "Date",
    "Merchant",
    "Category",
    "Original Currency",
    "Original Total",
    "Original Tax",
    `FX Rate (to ${target})`,
    "FX Rate Date",
    "FX Source",
    `Converted Total (${target})`,
    `Converted Tax (${target})`,
    "Paid By",
    "Flags",
    "File Name",
    "Last Modified (UTC)",
    "Modified By",
  ];

  const rows = receipts.map((r) => {
    const validFx = getMatchingFx(r, target);
    const latestLog =
      r.changeLog && r.changeLog.length > 0
        ? r.changeLog[r.changeLog.length - 1]
        : null;
    return [
      r.id,
      r.excluded ? "Excluded" : "Included",
      r.date ?? "",
      r.merchant ?? "",
      r.category ?? "",
      r.currency ?? "",
      r.total ?? "",
      r.tax ?? "",
      validFx ? validFx.rate.toFixed(6) : "",
      validFx?.rateDate ?? "",
      validFx?.source ?? "",
      validFx ? validFx.convertedTotal : "",
      validFx?.convertedTax ?? "",
      r.paidBy,
      r.flags.map((f) => `${f.code}: ${f.message}`).join(" | "),
      r.fileName,
      latestLog?.timestamp ?? r.createdAt ?? "",
      latestLog?.byUser ?? r.extractionModel ?? "",
    ];
  });

  rows.push([
    "TOTAL",
    `${summary.includedCount} included`,
    "",
    "Verified Report Total",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    summary.totalConverted,
    summary.totalTaxConverted,
    "",
    summary.unconvertedIncludedCount > 0
      ? `${summary.unconvertedIncludedCount} receipt(s) missing FX`
      : "",
    "",
    "",
    "",
  ]);

  // Prepend UTF-8 BOM so Excel renders Japanese/European Unicode cleanly
  return (
    "\uFEFF" +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\r\n")
  );
}

/**
 * jsPDF standard Helvetica supports WinAnsi/Latin-1 only. Replace unsupported currency glyphs
 * and non-Latin scripts cleanly so exported PDFs never show corrupted mojibake.
 */
function pdfSafeText(input: string, fallbackLabel?: string): string {
  const replaced = input
    .replace(/CN¥/g, "CNY ")
    .replace(/¥/g, "JPY ")
    .replace(/₹/g, "INR ")
    .replace(/₩/g, "KRW ")
    .replace(/₫/g, "VND ")
    .replace(/฿/g, "THB ")
    .replace(/₱/g, "PHP ")
    .replace(/₺/g, "TRY ")
    .replace(/₪/g, "ILS ")
    .replace(/₦/g, "NGN ")
    .replace(/€/g, "EUR ")
    .replace(/£/g, "GBP ")
    .replace(/[—–]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (replaced.length >= 1) return replaced;
  if (fallbackLabel) {
    const cleanFallback = fallbackLabel
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (cleanFallback.length >= 1) return `${cleanFallback} (non-Latin)`;
  }
  return "Non-Latin text";
}

function pdfSafeMoney(amount: number | null, currency: string | null): string {
  if (amount === null || !Number.isFinite(amount)) return "Missing";
  const code = (currency || "USD").toUpperCase();
  const decimals = getCurrencyDecimals(code);
  const safe = Object.is(amount, -0) ? 0 : amount;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "decimal",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  return `${code} ${formatted}`;
}

export async function downloadPdfReport(
  receipts: ReceiptRecord[],
  summary: ReportSummary,
  split: SplitSummary | null,
  changeLogs?: DocumentChangeLog[]
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const autoTableModule = await import("jspdf-autotable");
  const autoTable = autoTableModule.default;

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const target = summary.targetCurrency;
  const generatedAt = new Date().toISOString().slice(0, 16).replace("T", " ");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(23, 22, 20);
  doc.text("Tallybook Expense Report", 40, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(87, 83, 78);
  doc.text(
    `Generated ${generatedAt} UTC  |  Report Currency: ${target}  |  Included: ${summary.includedCount} (${summary.excludedCount} excluded)`,
    40,
    62
  );

  autoTable(doc, {
    startY: 76,
    head: [
      [
        "Total Spend",
        "Total Tax",
        "Included Receipts",
        "Audit Flags",
        "Policy Violations",
      ],
    ],
    body: [
      [
        pdfSafeMoney(summary.totalConverted, target),
        pdfSafeMoney(summary.totalTaxConverted, target),
        String(summary.includedCount),
        `${summary.errorFlagCount} errors / ${summary.warningFlagCount} warnings`,
        String(summary.policyViolationCount),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [23, 22, 20], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 10, fontStyle: "bold" },
    margin: { left: 40, right: 40 },
  });

  const getLastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 130;

  const afterSummaryY = getLastY();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(23, 22, 20);
  doc.text("Itemized Expense Ledger", 40, afterSummaryY + 24);

  const ledgerBody = receipts.map((r) => {
    const validFx = getMatchingFx(r, target);
    const merchantLabel = r.merchant
      ? pdfSafeText(r.merchant, r.fileName.replace(/\.[^.]+$/, ""))
      : "Unreadable";

    return [
      r.id,
      r.excluded ? "Excluded" : "Included",
      r.date ?? "Missing",
      merchantLabel,
      r.category ?? "Uncategorized",
      pdfSafeMoney(r.total, r.currency),
      validFx ? `${formatFxRate(validFx.rate)} (${validFx.rateDate})` : "-",
      validFx ? pdfSafeMoney(validFx.convertedTotal, target) : "-",
      r.flags.length > 0 ? r.flags.map((f) => f.code).join(", ") : "OK",
    ];
  });

  ledgerBody.push([
    "TOTAL",
    `${summary.includedCount} items`,
    "",
    "Verified Sum (Included Only)",
    "",
    "",
    "",
    pdfSafeMoney(summary.totalConverted, target),
    summary.unconvertedIncludedCount > 0
      ? `${summary.unconvertedIncludedCount} missing FX`
      : "",
  ]);

  autoTable(doc, {
    startY: afterSummaryY + 32,
    head: [
      [
        "ID",
        "Status",
        "Date",
        "Merchant",
        "Category",
        "Original",
        `FX Rate -> ${target}`,
        `Converted (${target})`,
        "Audit",
      ],
    ],
    body: ledgerBody,
    theme: "striped",
    headStyles: { fillColor: [13, 92, 70], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    didParseCell(hookData) {
      if (
        hookData.section === "body" &&
        hookData.row.index === ledgerBody.length - 1
      ) {
        hookData.cell.styles.fontStyle = "bold";
        hookData.cell.styles.fillColor = [235, 246, 242];
      }
    },
    margin: { left: 40, right: 40 },
  });

  if (summary.categories.length > 0) {
    let y = getLastY() + 26;
    if (y > 495) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(23, 22, 20);
    doc.text("Category Breakdown", 40, y);

    autoTable(doc, {
      startY: y + 8,
      head: [["Category", "Receipts", `Converted Total (${target})`, "Share"]],
      body: summary.categories.map((c) => [
        c.category,
        String(c.count),
        pdfSafeMoney(c.amount, target),
        `${c.sharePct}%`,
      ]),
      theme: "grid",
      headStyles: { fillColor: [23, 22, 20], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 420 },
    });
  }

  if (split && split.transfers.length > 0) {
    let y = getLastY() + 26;
    if (y > 495) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(23, 22, 20);
    doc.text("Cost Split Settlement", 40, y);

    autoTable(doc, {
      startY: y + 8,
      head: [["From", "Pays To", `Amount (${target})`]],
      body: split.transfers.map((t) => [
        pdfSafeText(t.from),
        pdfSafeText(t.to),
        pdfSafeMoney(t.amount, target),
      ]),
      theme: "grid",
      headStyles: { fillColor: [13, 92, 70], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 420 },
    });
  }

  if (changeLogs && changeLogs.length > 0) {
    let y = getLastY() + 26;
    if (y > 475) {
      doc.addPage();
      y = 48;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(23, 22, 20);
    doc.text(
      `Document Change Log (${changeLogs.length} event${changeLogs.length === 1 ? "" : "s"})`,
      40,
      y
    );

    autoTable(doc, {
      startY: y + 8,
      head: [["Timestamp (UTC)", "User", "Document", "Action", "Details"]],
      body: changeLogs.slice(0, 60).map((log) => [
        log.timestamp.slice(0, 19).replace("T", " "),
        pdfSafeText(log.byUser),
        pdfSafeText(log.receiptId ? `${log.receiptId} ${log.documentLabel}` : log.documentLabel),
        log.action.replace(/_/g, " "),
        pdfSafeText(
          log.changes && log.changes.length > 0
            ? log.changes
                .map((c) => `${c.field}: ${c.before} -> ${c.after}`)
                .join("; ")
            : log.summary
        ),
      ]),
      theme: "striped",
      headStyles: { fillColor: [23, 22, 20], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
      margin: { left: 40, right: 40 },
    });
  }

  doc.save(
    `tallybook-expense-report-${target.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`
  );
}
