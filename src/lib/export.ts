import { formatMoney } from "./fx";
import type { ReceiptRecord, ReportSummary, SplitSummary } from "./types";

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function escapeCsv(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Neutralize CSV formula injection (CWE-1236) for string cells (preserve negative numeric values)
  if (typeof value === "string" && FORMULA_PREFIX_RE.test(str)) {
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
  ];

  const rows = receipts.map((r) => {
    const validFx = r.fx && r.fx.to.toUpperCase() === target ? r.fx : null;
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
    .replace(/¥/g, "JPY ")
    .replace(/₹/g, "INR ")
    .replace(/₩/g, "KRW ")
    .replace(/₫/g, "VND ")
    .replace(/€/g, "EUR ")
    .replace(/£/g, "GBP ")
    .replace(/[—–]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (replaced.length >= 2) return replaced;
  return fallbackLabel ? `${fallbackLabel} (non-Latin)` : "Non-Latin text";
}

function pdfSafeMoney(amount: number | null, currency: string | null): string {
  if (amount === null) return "Missing";
  return pdfSafeText(formatMoney(amount, currency));
}

export async function downloadPdfReport(
  receipts: ReceiptRecord[],
  summary: ReportSummary,
  split: SplitSummary | null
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
    const validFx = r.fx && r.fx.to.toUpperCase() === target ? r.fx : null;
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
      validFx ? `${validFx.rate.toFixed(4)} (${validFx.rateDate})` : "-",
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
    headStyles: { fillColor: [27, 73, 200], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    didParseCell(hookData) {
      if (
        hookData.section === "body" &&
        hookData.row.index === ledgerBody.length - 1
      ) {
        hookData.cell.styles.fontStyle = "bold";
        hookData.cell.styles.fillColor = [235, 240, 252];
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
      headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 420 },
    });
  }

  doc.save(
    `tallybook-expense-report-${target.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`
  );
}
