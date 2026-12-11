import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600"],
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Tallybook — Receipt audit and expense reports",
  description:
    "Turn photos, PDFs, and screenshots of receipts in any language or currency into an audited single-currency expense report with historical FX rates, flag checks, source-linked Q&A, cost splitting, and CSV/PDF export.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F6F5F2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-screen bg-[#F6F5F2] text-[#171614] font-sans antialiased selection:bg-[#1B49C8]/15 selection:text-[#171614]">
        {children}
      </body>
    </html>
  );
}
