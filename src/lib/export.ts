import { formatMoney, roundCurrency } from "./fx";
import type { ReceiptRecord, ReportSummary, SplitSummary } from "./types";

function escapeCsv(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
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

  const rows = receipts.map((r) => [
    r.id,
    r.excluded ? "Excluded" : "Included",
    r.date ?? "",
    r.merchant ?? "",
    r.category ?? "",
    r.currency ?? "",
    r.total ?? "",
    r.tax ?? "",
    r.fx ? r.fx.rate.toFixed(6) : "",
    r.fx?.rateDate ?? "",
    r.fx?.source ?? "",
    r.fx ? r.fx.convertedTotal : "",
    r.fx?.convertedTax ?? "",
    r.paidBy,
    r.flags.map((f) => `${f.code}: ${f.message}`).join(" | "),
    r.fileName,
  ]);

  // Deterministic total verification row (sum of Included converted rows)
  const verifiedTotal = roundCurrency(
    receipts
      .filter((r) => !r.excluded && r.fx)
      .reduce((sum, r) => sum + (r.fx?.convertedTotal ?? 0), 0),
    target
  );
  const verifiedTax = roundCurrency(
    receipts
      .filter((r) => !r.excluded && r.fx?.convertedTax !== null)
      .reduce((sum, r) => sum + (r.fx?.convertedTax ?? 0), 0),
    target
  );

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
    verifiedTotal,
    verifiedTax,
    "",
    "",
    "",
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\r\n");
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
  doc.setTextColor(20, 25, 35);
  doc.text("Tallybook Expense Report", 40, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90, 100, 117);
  doc.text(
    `Generated ${generatedAt} UTC  |  Report Currency: ${target}  |  Included Receipts: ${summary.includedCount} (${summary.excludedCount} excluded)`,
    40,
    62
  );

  // Summary bar
  const verifiedTotal = roundCurrency(
    receipts
      .filter((r) => !r.excluded && r.fx)
      .reduce((sum, r) => sum + (r.fx?.convertedTotal ?? 0), 0),
    target
  );
  const verifiedTax = roundCurrency(
    receipts
      .filter((r) => !r.excluded && r.fx?.convertedTax !== null)
      .reduce((sum, r) => sum + (r.fx?.convertedTax ?? 0), 0),
    target
  );

  autoTable(doc, {
    startY: 76,
    head: [["Total Spend", "Total Tax", "Included Receipts", "Audit Flags", "Policy Violations"]],
    body: [
      [
        formatMoney(verifiedTotal, target),
        formatMoney(verifiedTax, target),
        String(summary.includedCount),
        `${summary.errorFlagCount} errors / ${summary.warningFlagCount} warnings`,
        String(summary.policyViolationCount),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [20, 25, 35], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 10, fontStyle: "bold" },
    margin: { left: 40, right: 40 },
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 130;

  // Main itemized ledger
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(20, 25, 35);
  doc.text("Itemized Expense Ledger", 40, afterSummaryY + 24);

  const ledgerBody = receipts.map((r) => [
    r.id,
    r.excluded ? "Excluded" : "Included",
    r.date ?? "Missing",
    r.merchant ?? "Unreadable",
    r.category ?? "Uncategorized",
    r.total !== null ? formatMoney(r.total, r.currency) : "Missing",
    r.fx ? `${r.fx.rate.toFixed(4)} (${r.fx.rateDate})` : "—",
    r.fx ? formatMoney(r.fx.convertedTotal, target) : "—",
    r.flags.length > 0 ? r.flags.map((f) => f.code).join(", ") : "OK",
  ]);

  ledgerBody.push([
    "TOTAL",
    `${summary.includedCount} items`,
    "",
    "Verified Sum (Included Only)",
    "",
    "",
    "",
    formatMoney(verifiedTotal, target),
    "",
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
    headStyles: { fillColor: [30, 79, 216], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    didParseCell(hookData) {
      if (hookData.row.index === ledgerBody.length - 1) {
        hookData.cell.styles.fontStyle = "bold";
        hookData.cell.styles.fillColor = [235, 240, 252];
      }
    },
    margin: { left: 40, right: 40 },
  });

  const afterLedgerY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 360;

  // Category breakdown + optional Split Settlement
  if (summary.categories.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Category Breakdown", 40, afterLedgerY + 24);

    autoTable(doc, {
      startY: afterLedgerY + 32,
      head: [["Category", "Receipts", `Converted Total (${target})`, "Share"]],
      body: summary.categories.map((c) => [
        c.category,
        String(c.count),
        formatMoney(c.amount, target),
        `${c.sharePct}%`,
      ]),
      theme: "grid",
      headStyles: { fillColor: [20, 25, 35], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 420 },
    });
  }

  if (split && split.transfers.length > 0) {
    const afterCatY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY ?? afterLedgerY + 120;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Cost Split Settlement", 40, afterCatY + 24);

    autoTable(doc, {
      startY: afterCatY + 32,
      head: [["From", "Pays To", `Amount (${target})`]],
      body: split.transfers.map((t) => [
        t.from,
        t.to,
        formatMoney(t.amount, target),
      ]),
      theme: "grid",
      headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      margin: { left: 40, right: 420 },
    });
  }

  doc.save(`tallybook-expense-report-${target.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
