import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Tallybook — Multilingual Receipt & Expense Report Workbench",
  description:
    "Turn photos, PDFs, and screenshots of receipts in any language or currency into an audited, single-currency expense report with historical FX rates, flag checks, source-linked Q&A, cost splitting, and CSV/PDF export.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#F7F8FA] text-[#141923] font-sans antialiased selection:bg-[#1E4FD8]/15 selection:text-[#141923]">
        {children}
      </body>
    </html>
  );
}
