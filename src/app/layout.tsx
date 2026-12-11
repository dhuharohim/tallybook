import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tallybook — Receipt audit and expense reports",
  description:
    "Turn photos, PDFs, and screenshots of receipts in any language or currency into an audited single-currency expense report with historical FX rates, flag checks, source-linked Q&A, cost splitting, and CSV/PDF export.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F4F2EC",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F4F2EC] text-[#141311] font-sans antialiased selection:bg-[#0D5C46]/15 selection:text-[#141311]">
        {children}
      </body>
    </html>
  );
}
