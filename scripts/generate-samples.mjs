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

console.log("Generated 6 uncropped synthetic sample receipts in", outDir);
