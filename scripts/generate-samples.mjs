import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { jsPDF } from "jspdf";

const outDir = path.resolve("public/samples");
fs.mkdirSync(outDir, { recursive: true });

// Use square 760x760 SVG viewBox so macOS QuickLook preserves 100% of the receipt height with zero cropping
function renderSvgToPng(svgContent, outPngPath) {
  const tmpSvg = outPngPath.replace(/\.png$/, ".svg");
  fs.writeFileSync(tmpSvg, svgContent, "utf8");
  execFileSync("qlmanage", ["-t", "-s", "900", "-o", outDir, tmpSvg], {
    stdio: "pipe",
  });
  const generated = `${tmpSvg}.png`;
  fs.renameSync(generated, outPngPath);
  fs.unlinkSync(tmpSvg);
}

// 1. Japanese thermal receipt (Tokyo Ramen, JPY, 10% tax)
renderSvgToPng(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <rect width="760" height="760" fill="#E6E9EF"/>
  <rect x="130" y="24" width="500" height="712" rx="6" fill="#FCFBF7" stroke="#D5D2C8" stroke-width="1.5"/>
  <g font-family="Hiragino Sans, Menlo, monospace" fill="#1F242D">
    <text x="380" y="78" text-anchor="middle" font-size="25" font-weight="700">ラーメン一風 渋谷店</text>
    <text x="380" y="106" text-anchor="middle" font-size="13" fill="#555">東京都渋谷区宇田川町 21-6</text>
    <text x="380" y="126" text-anchor="middle" font-size="12" fill="#555">TEL: 03-5555-0192  登録番号: T1234567890123</text>
    <line x1="164" y1="148" x2="596" y2="148" stroke="#999" stroke-dasharray="4 4"/>
    <text x="168" y="178" font-size="15">領収書 (RECEIPT)</text>
    <text x="592" y="178" text-anchor="end" font-size="14">2025年03月11日 19:42</text>
    <text x="168" y="202" font-size="13" fill="#555">伝票番号: #JP-0482</text>
    <line x1="164" y1="222" x2="596" y2="222" stroke="#999" stroke-dasharray="4 4"/>

    <text x="168" y="262" font-size="16">特製とんこつラーメン x1</text>
    <text x="592" y="262" text-anchor="end" font-size="16">¥1,350</text>

    <text x="168" y="300" font-size="16">半チャーハンセット x1</text>
    <text x="592" y="300" text-anchor="end" font-size="16">¥850</text>

    <text x="168" y="338" font-size="16">焼き餃子 (6個) x1</text>
    <text x="592" y="338" text-anchor="end" font-size="16">¥520</text>

    <text x="168" y="376" font-size="16">烏龍茶 (Oolong Tea) x1</text>
    <text x="592" y="376" text-anchor="end" font-size="16">¥180</text>

    <line x1="164" y1="412" x2="596" y2="412" stroke="#999" stroke-dasharray="4 4"/>

    <text x="168" y="452" font-size="16">小計 (Subtotal)</text>
    <text x="592" y="452" text-anchor="end" font-size="16">¥2,900</text>

    <text x="168" y="488" font-size="16">消費税 10% (Tax)</text>
    <text x="592" y="488" text-anchor="end" font-size="16">¥290</text>

    <line x1="164" y1="516" x2="596" y2="516" stroke="#1F242D" stroke-width="2"/>

    <text x="168" y="562" font-size="22" font-weight="700">合計 (TOTAL JPY)</text>
    <text x="592" y="562" text-anchor="end" font-size="25" font-weight="700">¥3,190</text>

    <text x="168" y="612" font-size="14" fill="#555">お支払い: クレジットカード (VISA **** 4821)</text>
    <text x="380" y="676" text-anchor="middle" font-size="14" fill="#555">ありがとうございました</text>
    <text x="380" y="704" text-anchor="middle" font-size="11" fill="#888">Synthetic sample receipt for Tallybook testing</text>
  </g>
</svg>`,
  path.join(outDir, "01-tokyo-ramen-jpy.png")
);

// 2. German Hotel PDF Invoice (EUR, MwSt 7%)
{
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(20, 25, 35);
  doc.text("Hotel Mitte Berlin GmbH", 50, 72);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90, 100, 117);
  doc.text("Torstrasse 114, 10119 Berlin, Germany", 50, 92);
  doc.text("USt-IdNr: DE298412091  |  rezeption@hotel-mitte-sample.de", 50, 108);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(20, 25, 35);
  doc.text("RECHNUNG / INVOICE", 50, 155);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text("Rechnungsnummer: HMB-2025-0314", 50, 180);
  doc.text("Rechnungsdatum: 14.03.2025", 50, 198);
  doc.text("Gast: Alex Rivera (Business Trip Berlin)", 50, 216);
  doc.text("Aufenthalt: 12.03.2025 - 14.03.2025 (2 Naechte)", 50, 234);

  doc.setDrawColor(210, 216, 226);
  doc.line(50, 260, 545, 260);

  doc.setFont("helvetica", "bold");
  doc.text("Leistung / Description", 50, 282);
  doc.text("Menge", 370, 282);
  doc.text("Betrag (EUR)", 545, 282, { align: "right" });
  doc.line(50, 292, 545, 292);

  doc.setFont("helvetica", "normal");
  doc.text("Standard Einzelzimmer (2 Naechte x 120,00 EUR)", 50, 320);
  doc.text("2", 380, 320);
  doc.text("240,00 EUR", 545, 320, { align: "right" });

  doc.text("Fruehstuecksbuffet (Breakfast)", 50, 348);
  doc.text("2", 380, 348);
  doc.text("30,00 EUR", 545, 348, { align: "right" });

  doc.line(50, 376, 545, 376);

  doc.text("Zwischensumme Netto (Subtotal)", 320, 405);
  doc.text("270,00 EUR", 545, 405, { align: "right" });

  doc.text("MwSt 7% (VAT)", 320, 428);
  doc.text("18,90 EUR", 545, 428, { align: "right" });

  doc.setDrawColor(20, 25, 35);
  doc.setLineWidth(1.5);
  doc.line(320, 444, 545, 444);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Gesamtbetrag (Total)", 320, 470);
  doc.text("288,90 EUR", 545, 470, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100, 110, 125);
  doc.text("Bezahlt per Firmenkreditkarte am 14.03.2025. Vielen Dank fuer Ihren Aufenthalt.", 50, 540);
  doc.text("Synthetic sample PDF invoice generated for Tallybook testing.", 50, 560);

  const buf = Buffer.from(doc.output("arraybuffer"));
  fs.writeFileSync(path.join(outDir, "02-berlin-hotel-eur.pdf"), buf);
}

// 3. Indonesian Coffee & Lunch Receipt (Jakarta, IDR, PPN 11%)
renderSvgToPng(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <rect width="760" height="760" fill="#E6E9EF"/>
  <rect x="130" y="24" width="500" height="712" rx="6" fill="#FFFFFF" stroke="#D5D8E0" stroke-width="1.5"/>
  <g font-family="Menlo, Monaco, monospace" fill="#181C24">
    <text x="380" y="78" text-anchor="middle" font-size="22" font-weight="700">KOPI NUSANTARA MENTENG</text>
    <text x="380" y="104" text-anchor="middle" font-size="13" fill="#555">Jl. HOS. Cokroaminoto No. 45, Jakarta Pusat</text>
    <text x="380" y="124" text-anchor="middle" font-size="12" fill="#555">NPWP: 02.411.882.1-071.000</text>
    <line x1="164" y1="146" x2="596" y2="146" stroke="#AAA" stroke-dasharray="4 4"/>
    <text x="168" y="176" font-size="14">Struk #KN-88214</text>
    <text x="592" y="176" text-anchor="end" font-size="14">Tanggal: 18/03/2025</text>
    <text x="168" y="200" font-size="13" fill="#555">Kasir: Rina  |  Meja 07</text>
    <line x1="164" y1="220" x2="596" y2="220" stroke="#AAA" stroke-dasharray="4 4"/>

    <text x="168" y="264" font-size="15">2x Es Kopi Susu Gula Aren</text>
    <text x="592" y="264" text-anchor="end" font-size="15">Rp 76.000</text>

    <text x="168" y="304" font-size="15">1x Nasi Goreng Kampung</text>
    <text x="592" y="304" text-anchor="end" font-size="15">Rp 62.000</text>

    <text x="168" y="344" font-size="15">1x Pisang Goreng Keju</text>
    <text x="592" y="344" text-anchor="end" font-size="15">Rp 32.000</text>

    <line x1="164" y1="382" x2="596" y2="382" stroke="#AAA" stroke-dasharray="4 4"/>

    <text x="168" y="424" font-size="15">Subtotal</text>
    <text x="592" y="424" text-anchor="end" font-size="15">Rp 170.000</text>

    <text x="168" y="462" font-size="15">PPN 11% (Pajak)</text>
    <text x="592" y="462" text-anchor="end" font-size="15">Rp 18.700</text>

    <line x1="164" y1="494" x2="596" y2="494" stroke="#181C24" stroke-width="2"/>

    <text x="168" y="540" font-size="21" font-weight="700">TOTAL BAYAR (IDR)</text>
    <text x="592" y="540" text-anchor="end" font-size="23" font-weight="700">Rp 188.700</text>

    <text x="168" y="592" font-size="13" fill="#555">Pembayaran: QRIS (Lunas)</text>
    <text x="380" y="666" text-anchor="middle" font-size="14" fill="#555">Terima Kasih Atas Kunjungan Anda</text>
    <text x="380" y="694" text-anchor="middle" font-size="11" fill="#888">Synthetic sample receipt for Tallybook testing</text>
  </g>
</svg>`,
  path.join(outDir, "03-jakarta-kopi-idr.png")
);

// 4. US Ride-share Screenshot Receipt (San Francisco, USD)
renderSvgToPng(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <rect width="760" height="760" fill="#ECEFF5"/>
  <rect x="115" y="28" width="530" height="704" rx="14" fill="#FFFFFF" stroke="#DCE1EC" stroke-width="1.5"/>
  <rect x="115" y="28" width="530" height="104" rx="14" fill="#141923"/>
  <rect x="115" y="106" width="530" height="26" fill="#141923"/>
  <g font-family="Helvetica Neue, Arial, sans-serif">
    <text x="150" y="78" font-size="26" font-weight="700" fill="#FFFFFF">MetroRide</text>
    <text x="610" y="78" text-anchor="end" font-size="14" fill="#CBD5E1">Trip Receipt</text>
    <text x="150" y="108" font-size="13" fill="#94A3B8">March 20, 2025  |  San Francisco, CA</text>

    <text x="150" y="178" font-size="12" fill="#5A6475">PICKUP</text>
    <text x="150" y="200" font-size="16" font-weight="600" fill="#141923">SFO International Terminal A</text>
    <text x="150" y="240" font-size="12" fill="#5A6475">DROPOFF</text>
    <text x="150" y="262" font-size="16" font-weight="600" fill="#141923">548 Market St, San Francisco, CA</text>

    <line x1="150" y1="294" x2="610" y2="294" stroke="#E2E6EE"/>

    <text x="150" y="336" font-size="15" fill="#141923">Base &amp; Distance Fare (14.2 mi)</text>
    <text x="610" y="336" text-anchor="end" font-size="15" fill="#141923">$36.50</text>

    <text x="150" y="374" font-size="15" fill="#141923">SFO Airport Surcharge</text>
    <text x="610" y="374" text-anchor="end" font-size="15" fill="#141923">$5.50</text>

    <text x="150" y="412" font-size="15" fill="#141923">Driver Tip</text>
    <text x="610" y="412" text-anchor="end" font-size="15" fill="#141923">$3.00</text>

    <line x1="150" y1="446" x2="610" y2="446" stroke="#E2E6EE"/>

    <text x="150" y="484" font-size="15" fill="#5A6475">Subtotal</text>
    <text x="610" y="484" text-anchor="end" font-size="15" fill="#5A6475">$45.00</text>

    <text x="150" y="520" font-size="15" fill="#5A6475">City Transit Tax</text>
    <text x="610" y="520" text-anchor="end" font-size="15" fill="#5A6475">$1.80</text>

    <line x1="150" y1="548" x2="610" y2="548" stroke="#141923" stroke-width="2"/>

    <text x="150" y="594" font-size="22" font-weight="700" fill="#141923">Total Charged (USD)</text>
    <text x="610" y="594" text-anchor="end" font-size="25" font-weight="700" fill="#1E4FD8">$46.80</text>

    <text x="150" y="652" font-size="13" fill="#5A6475">Payment: Corporate Amex ending 3004</text>
    <text x="150" y="688" font-size="11" fill="#8A94A6">Synthetic sample screenshot for Tallybook testing</text>
  </g>
</svg>`,
  path.join(outDir, "04-sf-ride-usd.png")
);

// 5. UK Pub Meal with INTENTIONAL +£5.00 math mismatch AND alcohol policy trigger
renderSvgToPng(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <rect width="760" height="760" fill="#E6E9EF"/>
  <rect x="130" y="24" width="500" height="712" rx="6" fill="#FDFDF9" stroke="#D2D0C7" stroke-width="1.5"/>
  <g font-family="Menlo, Monaco, monospace" fill="#1A1D24">
    <text x="380" y="78" text-anchor="middle" font-size="23" font-weight="700">THE CROWN &amp; ANCHOR</text>
    <text x="380" y="106" text-anchor="middle" font-size="13" fill="#555">14 Fleet Street, London EC4Y 1AA, UK</text>
    <text x="380" y="126" text-anchor="middle" font-size="12" fill="#555">VAT Reg No: GB 748 2910 44</text>
    <line x1="164" y1="148" x2="596" y2="148" stroke="#999" stroke-dasharray="4 4"/>
    <text x="168" y="178" font-size="14">Table 12  |  Server: Oliver</text>
    <text x="592" y="178" text-anchor="end" font-size="14">22 Mar 2025</text>
    <line x1="164" y1="200" x2="596" y2="200" stroke="#999" stroke-dasharray="4 4"/>

    <text x="168" y="246" font-size="15">1x Fish &amp; Chips</text>
    <text x="592" y="246" text-anchor="end" font-size="15">£18.50</text>

    <text x="168" y="288" font-size="15">1x Craft IPA Pint (Beer)</text>
    <text x="592" y="288" text-anchor="end" font-size="15">£7.50</text>

    <text x="168" y="330" font-size="15">1x Sticky Toffee Pudding</text>
    <text x="592" y="330" text-anchor="end" font-size="15">£6.00</text>

    <line x1="164" y1="368" x2="596" y2="368" stroke="#999" stroke-dasharray="4 4"/>

    <text x="168" y="410" font-size="15">Subtotal</text>
    <text x="592" y="410" text-anchor="end" font-size="15">£32.00</text>

    <text x="168" y="448" font-size="15">VAT (20%)</text>
    <text x="592" y="448" text-anchor="end" font-size="15">£6.40</text>

    <line x1="164" y1="480" x2="596" y2="480" stroke="#1A1D24" stroke-width="2"/>

    <text x="168" y="528" font-size="22" font-weight="700">TOTAL (GBP)</text>
    <text x="592" y="528" text-anchor="end" font-size="25" font-weight="700">£43.40</text>

    <text x="168" y="584" font-size="13" fill="#555">Card Payment: Contactless Mastercard</text>
    <text x="380" y="656" text-anchor="middle" font-size="13" fill="#555">Thank you for dining with us</text>
    <text x="380" y="688" text-anchor="middle" font-size="11" fill="#888">Synthetic sample (intentional £5.00 math mismatch + alcohol)</text>
  </g>
</svg>`,
  path.join(outDir, "05-london-pub-mismatch-gbp.png")
);

// 6. Intentionally blurry & cropped receipt (for Judge Test #2)
const sharpTmp = path.join(outDir, "_tmp-blur-source.png");
renderSvgToPng(
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <rect width="600" height="600" fill="#B6BAC2"/>
  <g transform="rotate(-7 300 300)">
    <rect x="60" y="30" width="480" height="540" fill="#DDD9CE"/>
    <g font-family="Menlo, monospace" fill="#77746C" opacity="0.55">
      <text x="100" y="105" font-size="20">C... M..RKET #...</text>
      <text x="100" y="175" font-size="16">ITEM 01 ........ ....</text>
      <text x="100" y="230" font-size="16">ITEM 02 ........ ....</text>
      <text x="100" y="305" font-size="17">SUBT...   .. ..</text>
      <text x="100" y="385" font-size="22">TOT..     $?.??</text>
    </g>
  </g>
</svg>`,
  sharpTmp
);

execFileSync(
  "ffmpeg",
  [
    "-y",
    "-i",
    sharpTmp,
    "-vf",
    "gblur=sigma=12,noise=alls=18:allf=t,crop=iw*0.72:ih*0.72:iw*0.08:ih*0.14,scale=420:-1",
    "-q:v",
    "6",
    path.join(outDir, "06-blurry-cropped-receipt.jpg"),
  ],
  { stdio: "pipe" }
);
fs.unlinkSync(sharpTmp);

// Helper to render crisp thermal/digital receipts for samples 07..25
function makeReceiptSvg({
  merchant,
  address,
  taxId,
  receiptNo,
  dateText,
  items,
  subtotalLabel,
  subtotalText,
  taxLabel,
  taxText,
  totalLabel,
  totalText,
  paymentText,
  footerText,
  accent = "#141311",
  paper = "#FCFBF7",
}) {
  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const itemRows = items
    .map(
      (it, i) => `
    <text x="168" y="${252 + i * 38}" font-size="15">${esc(it.label)}</text>
    <text x="592" y="${252 + i * 38}" text-anchor="end" font-size="15">${esc(it.amount)}</text>`
    )
    .join("");

  const sepY = 252 + items.length * 38 + 10;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="760" height="760" viewBox="0 0 760 760">
  <rect width="760" height="760" fill="#E8E6DF"/>
  <rect x="130" y="24" width="500" height="712" rx="8" fill="${paper}" stroke="#D5D1C5" stroke-width="1.5"/>
  <g font-family="Hiragino Sans, Apple SD Gothic Neo, Menlo, monospace" fill="#181715">
    <text x="380" y="76" text-anchor="middle" font-size="22" font-weight="700" fill="${accent}">${esc(merchant)}</text>
    <text x="380" y="102" text-anchor="middle" font-size="12" fill="#555">${esc(address)}</text>
    <text x="380" y="122" text-anchor="middle" font-size="11" fill="#666">${esc(taxId)}</text>
    <line x1="164" y1="144" x2="596" y2="144" stroke="#A6A298" stroke-dasharray="4 4"/>
    <text x="168" y="174" font-size="13">${esc(receiptNo)}</text>
    <text x="592" y="174" text-anchor="end" font-size="13">${esc(dateText)}</text>
    <line x1="164" y1="196" x2="596" y2="196" stroke="#A6A298" stroke-dasharray="4 4"/>
    ${itemRows}
    <line x1="164" y1="${sepY}" x2="596" y2="${sepY}" stroke="#A6A298" stroke-dasharray="4 4"/>
    <text x="168" y="${sepY + 38}" font-size="15" fill="#444">${esc(subtotalLabel)}</text>
    <text x="592" y="${sepY + 38}" text-anchor="end" font-size="15" fill="#444">${esc(subtotalText)}</text>
    <text x="168" y="${sepY + 74}" font-size="15" fill="#444">${esc(taxLabel)}</text>
    <text x="592" y="${sepY + 74}" text-anchor="end" font-size="15" fill="#444">${esc(taxText)}</text>
    <line x1="164" y1="${sepY + 100}" x2="596" y2="${sepY + 100}" stroke="${accent}" stroke-width="2"/>
    <text x="168" y="${sepY + 144}" font-size="20" font-weight="700">${esc(totalLabel)}</text>
    <text x="592" y="${sepY + 144}" text-anchor="end" font-size="23" font-weight="700" fill="${accent}">${esc(totalText)}</text>
    <text x="168" y="636" font-size="12" fill="#555">${esc(paymentText)}</text>
    <text x="380" y="680" text-anchor="middle" font-size="12" fill="#666">${esc(footerText)}</text>
    <text x="380" y="706" text-anchor="middle" font-size="10" fill="#888">Synthetic sample receipt for Tallybook</text>
  </g>
</svg>`;
}

function makePdfInvoice({
  fileName,
  merchant,
  address,
  taxId,
  invoiceNo,
  dateText,
  billTo,
  items,
  subtotalText,
  taxLabel,
  taxText,
  totalLabel,
  totalText,
  currencyCode,
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(20, 19, 17);
  doc.text(merchant, 50, 72);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90, 88, 82);
  doc.text(address, 50, 92);
  doc.text(taxId, 50, 108);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(13, 92, 70);
  doc.text(`TAX INVOICE (${currencyCode})`, 50, 150);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(20, 19, 17);
  doc.text(`Invoice No: ${invoiceNo}`, 50, 174);
  doc.text(`Invoice Date: ${dateText}`, 50, 192);
  doc.text(`Billed To: ${billTo}`, 50, 210);

  doc.setDrawColor(210, 206, 198);
  doc.line(50, 234, 545, 234);

  doc.setFont("helvetica", "bold");
  doc.text("Description", 50, 256);
  doc.text(`Amount (${currencyCode})`, 545, 256, { align: "right" });
  doc.line(50, 266, 545, 266);

  doc.setFont("helvetica", "normal");
  let y = 294;
  for (const item of items) {
    doc.text(item.label, 50, y);
    doc.text(item.amount, 545, y, { align: "right" });
    y += 28;
  }

  doc.line(50, y + 6, 545, y + 6);
  y += 32;
  doc.text("Subtotal", 320, y);
  doc.text(subtotalText, 545, y, { align: "right" });
  y += 22;
  doc.text(taxLabel, 320, y);
  doc.text(taxText, 545, y, { align: "right" });

  doc.setDrawColor(20, 19, 17);
  doc.setLineWidth(1.4);
  doc.line(320, y + 14, 545, y + 14);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(totalLabel, 320, y + 38);
  doc.text(totalText, 545, y + 38, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(100, 98, 92);
  doc.text("Paid via Corporate Card. Synthetic invoice for Tallybook testing.", 50, y + 95);

  fs.writeFileSync(path.join(outDir, fileName), Buffer.from(doc.output("arraybuffer")));
}

const extraPngSpecs = [
  {
    fileName: "07-singapore-grab-sgd.png",
    defaultPayer: "Alex",
    merchant: "GRAB TRANSPORT SINGAPORE",
    address: "3 Media Close, Singapore 138498",
    taxId: "GST Reg: M90372914X",
    receiptNo: "Booking #SG-90211",
    dateText: "2025-03-09",
    items: [
      { label: "Changi Airport T3 -> Marina Bay", amount: "S$28.40" },
      { label: "ERP Electronic Road Pricing", amount: "S$3.00" },
      { label: "Platform Fee", amount: "S$0.70" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "S$32.10",
    taxLabel: "GST (9%)",
    taxText: "S$2.89",
    totalLabel: "TOTAL (SGD)",
    totalText: "S$34.99",
    paymentText: "Paid with GrabPay Corporate",
    footerText: "Thank you for riding with Grab",
    accent: "#0D5C46",
  },
  {
    fileName: "08-bengaluru-coffee-inr.png",
    defaultPayer: "Sam",
    merchant: "THIRD WAVE COFFEE BENGALURU",
    address: "100 Feet Road, Indiranagar, Bengaluru 560038",
    taxId: "GSTIN: 29AABCT8841L1Z5",
    receiptNo: "Bill #BLR-4410",
    dateText: "15 Mar 2025",
    items: [
      { label: "2x Flat White Coffee", amount: "Rs 520.00" },
      { label: "1x Avocado Sourdough Toast", amount: "Rs 390.00" },
      { label: "1x Almond Croissant", amount: "Rs 240.00" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "Rs 1,150.00",
    taxLabel: "CGST + SGST (5%)",
    taxText: "Rs 57.50",
    totalLabel: "GRAND TOTAL (INR)",
    totalText: "Rs 1,207.50",
    paymentText: "Payment: UPI Corporate",
    footerText: "Brewed fresh in Bengaluru",
  },
  {
    fileName: "09-paris-bistro-eur.png",
    defaultPayer: "Jordan",
    merchant: "BISTRO SAINT-GERMAIN",
    address: "28 Rue de Buci, 75006 Paris, France",
    taxId: "TVA: FR41829304122",
    receiptNo: "Ticket #PAR-1182",
    dateText: "19/03/2025",
    items: [
      { label: "1x Steak Frites Entrecote", amount: "29,50 EUR" },
      { label: "1x Verre de Vin Rouge (Wine)", amount: "9,50 EUR" },
      { label: "1x Creme Brulee", amount: "8,00 EUR" },
    ],
    subtotalLabel: "Sous-total HT",
    subtotalText: "47,00 EUR",
    taxLabel: "TVA 10%",
    taxText: "4,70 EUR",
    totalLabel: "TOTAL TTC (EUR)",
    totalText: "51,70 EUR",
    paymentText: "Carte Bancaire VISA",
    footerText: "Merci et a bientot!",
  },
  {
    fileName: "10-seoul-bbq-krw.png",
    defaultPayer: "Alex",
    merchant: "강남 한우식당 SEOUL",
    address: "서울특별시 강남구 테헤란로 152",
    taxId: "사업자번호: 211-88-40192",
    receiptNo: "영수증 #KR-7731",
    dateText: "2025-03-16",
    items: [
      { label: "한우 불고기 정식 x2", amount: "₩44,000" },
      { label: "김치찌개 x1", amount: "₩11,000" },
      { label: "식혜 음료 x2", amount: "₩5,000" },
    ],
    subtotalLabel: "공급가액 (Subtotal)",
    subtotalText: "₩60,000",
    taxLabel: "부가세 10% (VAT)",
    taxText: "₩6,000",
    totalLabel: "합계 (TOTAL KRW)",
    totalText: "₩66,000",
    paymentText: "법인카드 결제 (Corp Card)",
    footerText: "감사합니다",
  },
  {
    fileName: "14-zurich-train-chf.png",
    defaultPayer: "Jordan",
    merchant: "SBB CFF FFS SWISS RAIL",
    address: "Bahnhofplatz 15, 8001 Zurich, Switzerland",
    taxId: "UID: CHE-102.909.703 MWST",
    receiptNo: "Ticket #SBB-61904",
    dateText: "17.03.2025",
    items: [
      { label: "IC1 Zurich HB -> Geneve 2nd Cl", amount: "CHF 84.00" },
      { label: "Seat Reservation Fee", amount: "CHF 5.00" },
    ],
    subtotalLabel: "Nettobetrag",
    subtotalText: "CHF 89.00",
    taxLabel: "MWST 8.1%",
    taxText: "CHF 7.21",
    totalLabel: "TOTAL (CHF)",
    totalText: "CHF 96.21",
    paymentText: "Paid via SBB Mobile Corporate",
    footerText: "Gute Reise / Bon voyage",
    accent: "#B91C1C",
  },
  {
    fileName: "15-amsterdam-supplies-eur.png",
    defaultPayer: "Sam",
    merchant: "KANTOOR CENTRUM AMSTERDAM",
    address: "Keizersgracht 210, 1016 DX Amsterdam",
    taxId: "BTW: NL819204112B01",
    receiptNo: "Bon #AMS-3304",
    dateText: "13-03-2025",
    items: [
      { label: "USB-C Multiport Hub", amount: "45,00 EUR" },
      { label: "A5 Grid Notebooks (3-pack)", amount: "18,50 EUR" },
      { label: "Whiteboard Marker Set", amount: "9,50 EUR" },
    ],
    subtotalLabel: "Subtotaal",
    subtotalText: "73,00 EUR",
    taxLabel: "BTW 21%",
    taxText: "15,33 EUR",
    totalLabel: "TOTAAL (EUR)",
    totalText: "88,33 EUR",
    paymentText: "PIN Betaling Mastercard",
    footerText: "Bedankt voor uw aankoop",
  },
  {
    fileName: "16-tokyo-shinkansen-jpy.png",
    defaultPayer: "Alex",
    merchant: "JR東海 新幹線 (JR CENTRAL)",
    address: "東京駅 八重洲中央口 Tokyo Station",
    taxId: "登録番号: T9180001018412",
    receiptNo: "領収書 #SHK-2091",
    dateText: "2025-03-12",
    items: [
      { label: "のぞみ指定席 東京→京都", amount: "¥12,882" },
    ],
    subtotalLabel: "本体価格 (Subtotal)",
    subtotalText: "¥12,882",
    taxLabel: "消費税 10% (Tax)",
    taxText: "¥1,288",
    totalLabel: "合計 (TOTAL JPY)",
    totalText: "¥14,170",
    paymentText: "EX-IC Corporate Visa",
    footerText: "ご利用ありがとうございます",
    accent: "#0D5C46",
  },
  {
    fileName: "17-nyc-steakhouse-mismatch-usd.png",
    defaultPayer: "Jordan",
    merchant: "MIDTOWN GRILL NYC",
    address: "420 Lexington Ave, New York, NY 10170",
    taxId: "NY Sales Tax ID: 88-102934",
    receiptNo: "Check #NYC-5501",
    dateText: "2025-03-21",
    items: [
      { label: "1x Grilled Salmon Salad", amount: "$26.00" },
      { label: "1x Club Sandwich & Fries", amount: "$19.00" },
      { label: "2x Sparkling Water", amount: "$9.00" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "$54.00",
    taxLabel: "NY Sales Tax (8.875%)",
    taxText: "$4.79",
    totalLabel: "TOTAL DUE (USD)",
    totalText: "$62.79",
    paymentText: "Corporate Card (intentional +$4.00 mismatch)",
    footerText: "Thank you for dining in Midtown",
  },
  {
    fileName: "20-london-tfl-gbp.png",
    defaultPayer: "Sam",
    merchant: "TRANSPORT FOR LONDON",
    address: "5 Endeavour Square, London E20 1JN",
    taxId: "VAT Exempt Public Transit",
    receiptNo: "Journey #TFL-88120",
    dateText: "23 Mar 2025",
    items: [
      { label: "Elizabeth Line Heathrow -> Paddington", amount: "£13.30" },
      { label: "Zone 1 Underground Cap", amount: "£8.50" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "£21.80",
    taxLabel: "VAT (0%)",
    taxText: "£0.00",
    totalLabel: "TOTAL CHARGED (GBP)",
    totalText: "£21.80",
    paymentText: "Contactless Visa **** 4821",
    footerText: "TfL Daily Contactless Statement",
  },
  {
    fileName: "21-bali-roastery-idr.png",
    defaultPayer: "Sam",
    merchant: "CANGGU ROASTERY BALI",
    address: "Jl. Pantai Batu Bolong No. 88, Badung, Bali",
    taxId: "NPWP: 03.912.441.2-906.000",
    receiptNo: "Struk #CRB-1042",
    dateText: "2025-03-24",
    items: [
      { label: "2x Cold Brew Bali Kintamani", amount: "Rp 90.000" },
      { label: "1x Smoothie Bowl Granola", amount: "Rp 75.000" },
      { label: "1x Sourdough Club", amount: "Rp 85.000" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "Rp 250.000",
    taxLabel: "PB1 10% (Tax)",
    taxText: "Rp 25.000",
    totalLabel: "TOTAL (IDR)",
    totalText: "Rp 275.000",
    paymentText: "Pembayaran: QRIS",
    footerText: "Matur Suksma!",
  },
  {
    fileName: "23-munich-bakery-eur.png",
    defaultPayer: "Alex",
    merchant: "BAECKEREI HOFBRAEU MUENCHEN",
    address: "Tal 19, 80331 Muenchen, Germany",
    taxId: "USt-IdNr: DE192847510",
    receiptNo: "Beleg #MUC-7291",
    dateText: "15.03.2025",
    items: [
      { label: "2x Brezel mit Butter", amount: "5,60 EUR" },
      { label: "2x Cappuccino Gross", amount: "9,40 EUR" },
      { label: "1x Apfelstrudel", amount: "4,80 EUR" },
    ],
    subtotalLabel: "Netto",
    subtotalText: "19,80 EUR",
    taxLabel: "MwSt 7%",
    taxText: "1,39 EUR",
    totalLabel: "SUMME (EUR)",
    totalText: "21,19 EUR",
    paymentText: "EC-Karte Kontaktlos",
    footerText: "Vielen Dank!",
  },
  {
    fileName: "24-singapore-stationery-sgd.png",
    defaultPayer: "Jordan",
    merchant: "POPULAR STATIONERY ORCHARD",
    address: "290 Orchard Rd, Paragon #04-12, Singapore",
    taxId: "GST Reg: 199402819C",
    receiptNo: "Receipt #POP-5519",
    dateText: "2025-03-25",
    items: [
      { label: "1x Presentation Clicker Remote", amount: "S$42.00" },
      { label: "1x Client Gift Card Voucher", amount: "S$50.00" },
    ],
    subtotalLabel: "Subtotal",
    subtotalText: "S$92.00",
    taxLabel: "GST (9%)",
    taxText: "S$8.28",
    totalLabel: "TOTAL (SGD)",
    totalText: "S$100.28",
    paymentText: "Corporate Visa Contactless",
    footerText: "Thank you for shopping at Popular",
  },
  {
    fileName: "25-seoul-ktx-krw.png",
    defaultPayer: "Alex",
    merchant: "KORAIL KTX EXPRESS",
    address: "서울역 405 Hangang-daero, Yongsan-gu, Seoul",
    taxId: "사업자번호: 314-82-10024",
    receiptNo: "승차권 #KTX-88301",
    dateText: "2025-03-26",
    items: [
      { label: "KTX-Sancheon Seoul -> Busan", amount: "₩54,364" },
    ],
    subtotalLabel: "운임 (Subtotal)",
    subtotalText: "₩54,364",
    taxLabel: "부가세 10% (VAT)",
    taxText: "₩5,436",
    totalLabel: "합계 (TOTAL KRW)",
    totalText: "₩59,800",
    paymentText: "KorailTalk Corporate Card",
    footerText: "안전한 여행 되세요",
  },
];

for (const spec of extraPngSpecs) {
  renderSvgToPng(makeReceiptSvg(spec), path.join(outDir, spec.fileName));
}

// 6 Additional PDF Invoices (samples 11, 12, 13, 18, 19, 22)
const extraPdfSpecs = [
  {
    fileName: "11-bangkok-hotel-thb.pdf",
    defaultPayer: "Jordan",
    merchant: "Sukhumvit Suites Hotel Bangkok",
    address: "212 Sukhumvit Road, Khlong Toei, Bangkok 10110, Thailand",
    taxId: "Tax ID: 0105549081234",
    invoiceNo: "BKK-2025-0317",
    dateText: "2025-03-17",
    billTo: "Jordan Lee (Client Workshop Bangkok)",
    items: [
      { label: "Deluxe King Room (1 Night)", amount: "3,400.00 THB" },
      { label: "Hotel Minibar Snacks & Drinks", amount: "450.00 THB" },
    ],
    subtotalText: "3,850.00 THB",
    taxLabel: "VAT 7%",
    taxText: "269.50 THB",
    totalLabel: "Total Amount (THB)",
    totalText: "4,119.50 THB",
    currencyCode: "THB",
  },
  {
    fileName: "12-sydney-cowork-aud.pdf",
    defaultPayer: "Sam",
    merchant: "Harbour Desk Coworking Pty Ltd",
    address: "Level 12, 60 Margaret St, Sydney NSW 2000, Australia",
    taxId: "ABN: 54 619 203 841",
    invoiceNo: "HD-2025-0912",
    dateText: "2025-03-10",
    billTo: "Sam Patel (Remote Sprint)",
    items: [
      { label: "Day Pass Hot Desk (2 Days)", amount: "A$110.00" },
      { label: "Meeting Room Booking (2 hrs)", amount: "A$70.00" },
    ],
    subtotalText: "A$180.00",
    taxLabel: "GST (10%)",
    taxText: "A$18.00",
    totalLabel: "Total Due (AUD)",
    totalText: "A$198.00",
    currencyCode: "AUD",
  },
  {
    fileName: "13-toronto-cloud-cad.pdf",
    defaultPayer: "Alex",
    merchant: "NorthCloud Hosting Inc.",
    address: "181 Bay Street, Suite 2400, Toronto, ON M5J 2T3, Canada",
    taxId: "HST Reg: 849102934 RT0001",
    invoiceNo: "NC-2025-4401",
    dateText: "2025-03-08",
    billTo: "Tallybook Engineering Team",
    items: [
      { label: "Production Postgres Cluster (Monthly)", amount: "C$65.00" },
      { label: "Edge Bandwidth Add-on (200 GB)", amount: "C$20.00" },
    ],
    subtotalText: "C$85.00",
    taxLabel: "Ontario HST (13%)",
    taxText: "C$11.05",
    totalLabel: "Total Paid (CAD)",
    totalText: "C$96.05",
    currencyCode: "CAD",
  },
  {
    fileName: "18-jakarta-hotel-idr.pdf",
    defaultPayer: "Sam",
    merchant: "Hotel Sudirman Suites Jakarta",
    address: "Jl. Jend. Sudirman Kav. 52, Jakarta Selatan 12190",
    taxId: "NPWP: 01.772.991.4-062.000",
    invoiceNo: "HSJ-2025-0321",
    dateText: "2025-03-21",
    billTo: "Sam Patel (Jakarta Partner Visit)",
    items: [
      { label: "Executive Room (1 Night)", amount: "Rp 1.450.000" },
      { label: "Hotel Spa Treatment Massage", amount: "Rp 350.000" },
    ],
    subtotalText: "Rp 1.800.000",
    taxLabel: "PB1 Hotel Tax (10%)",
    taxText: "Rp 180.000",
    totalLabel: "Grand Total (IDR)",
    totalText: "Rp 1.980.000",
    currencyCode: "IDR",
  },
  {
    fileName: "19-mumbai-flight-inr.pdf",
    defaultPayer: "Alex",
    merchant: "IndiSky Airways Domestic",
    address: "Terminal 2, Chhatrapati Shivaji Airport, Mumbai 400099",
    taxId: "GSTIN: 27AAACI9281K1Z8",
    invoiceNo: "ISK-2025-7721",
    dateText: "2025-03-15",
    billTo: "Alex Rivera (BOM -> BLR Flight 6E-412)",
    items: [
      { label: "Base Economy Fare BOM -> BLR", amount: "Rs 4,800.00" },
      { label: "Airport Development & PSF Fee", amount: "Rs 600.00" },
    ],
    subtotalText: "Rs 5,400.00",
    taxLabel: "GST (5%)",
    taxText: "Rs 270.00",
    totalLabel: "Total Paid (INR)",
    totalText: "Rs 5,670.00",
    currencyCode: "INR",
  },
  {
    fileName: "22-sf-saas-usd.pdf",
    defaultPayer: "Jordan",
    merchant: "Linear Orbit Software Inc.",
    address: "548 Market St, San Francisco, CA 94104, USA",
    taxId: "EIN: 84-2910482",
    invoiceNo: "LIN-2025-0301",
    dateText: "2025-03-01",
    billTo: "Tallybook Team (3 Seats)",
    items: [
      { label: "Workspace Pro Plan (3 seats x $12.00)", amount: "$36.00" },
      { label: "Automated Audit Log Add-on", amount: "$14.00" },
    ],
    subtotalText: "$50.00",
    taxLabel: "CA Tax (0%)",
    taxText: "$0.00",
    totalLabel: "Total Charged (USD)",
    totalText: "$50.00",
    currencyCode: "USD",
  },
];

for (const pdfSpec of extraPdfSpecs) {
  makePdfInvoice(pdfSpec);
}

// Write complete 25-item manifest.json sorted cleanly by number prefix
const manifestEntries = [
  { fileName: "01-tokyo-ramen-jpy.png", url: "/samples/01-tokyo-ramen-jpy.png", mimeType: "image/png", defaultPayer: "Alex" },
  { fileName: "02-berlin-hotel-eur.pdf", url: "/samples/02-berlin-hotel-eur.pdf", mimeType: "application/pdf", defaultPayer: "Alex" },
  { fileName: "03-jakarta-kopi-idr.png", url: "/samples/03-jakarta-kopi-idr.png", mimeType: "image/png", defaultPayer: "Sam" },
  { fileName: "04-sf-ride-usd.png", url: "/samples/04-sf-ride-usd.png", mimeType: "image/png", defaultPayer: "Sam" },
  { fileName: "05-london-pub-mismatch-gbp.png", url: "/samples/05-london-pub-mismatch-gbp.png", mimeType: "image/png", defaultPayer: "Jordan" },
  { fileName: "06-blurry-cropped-receipt.jpg", url: "/samples/06-blurry-cropped-receipt.jpg", mimeType: "image/jpeg", defaultPayer: "Jordan" },
  ...extraPngSpecs.map((s) => ({
    fileName: s.fileName,
    url: `/samples/${s.fileName}`,
    mimeType: "image/png",
    defaultPayer: s.defaultPayer,
  })),
  ...extraPdfSpecs.map((s) => ({
    fileName: s.fileName,
    url: `/samples/${s.fileName}`,
    mimeType: "application/pdf",
    defaultPayer: s.defaultPayer,
  })),
].sort((a, b) => a.fileName.localeCompare(b.fileName));

fs.writeFileSync(
  path.join(outDir, "manifest.json"),
  JSON.stringify(manifestEntries, null, 2) + "\n",
  "utf8"
);

console.log(`Generated ${manifestEntries.length} synthetic sample receipts and manifest.json in`, outDir);
