"use client";

import type { ExtractedReceiptPayload } from "./openrouter";

export async function sha256Buffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function resizeImageDataUrl(
  dataUrl: string,
  maxDimension = 1400,
  quality = 0.88
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("Unsupported or corrupted image file"));
    img.src = dataUrl;
  });
}

async function renderPdfToPngAndText(
  buffer: ArrayBuffer
): Promise<{ imageDataUrl: string; extractedText: string }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageCount = Math.min(pdf.numPages, 2);

  const renderedCanvases: HTMLCanvasElement[] = [];
  const textParts: string[] = [];

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.7 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      renderedCanvases.push(canvas);
    }
    try {
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((it) => ("str" in it ? it.str : ""))
        .join(" ")
        .trim();
      if (pageText) textParts.push(pageText);
    } catch {
      // Scanned PDF without text layer is fine; vision model reads the rendered PNG
    }
  }

  if (renderedCanvases.length === 0) {
    throw new Error("Could not render PDF pages");
  }

  // Stitch up to 2 pages vertically into a single crisp image
  const totalHeight = renderedCanvases.reduce((s, c) => s + c.height, 0);
  const maxWidth = Math.max(...renderedCanvases.map((c) => c.width));
  const combined = document.createElement("canvas");
  combined.width = maxWidth;
  combined.height = totalHeight;
  const ctx = combined.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, maxWidth, totalHeight);

  let yOffset = 0;
  for (const c of renderedCanvases) {
    ctx.drawImage(c, 0, yOffset);
    yOffset += c.height;
  }

  const rawDataUrl = combined.toDataURL("image/jpeg", 0.88);
  const resized = await resizeImageDataUrl(rawDataUrl, 1500, 0.88);
  return { imageDataUrl: resized, extractedText: textParts.join("\n") };
}

export interface PreparedReceiptFile {
  fileName: string;
  fileType: string;
  fileHash: string;
  imageDataUrl: string;
  textHint?: string;
}

export async function prepareReceiptFile(file: File): Promise<PreparedReceiptFile> {
  const buffer = await file.arrayBuffer();
  const fileHash = await sha256Buffer(buffer);
  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    const { imageDataUrl, extractedText } = await renderPdfToPngAndText(buffer);
    return {
      fileName: file.name,
      fileType: "application/pdf",
      fileHash,
      imageDataUrl,
      textHint: extractedText || undefined,
    };
  }

  const rawDataUrl = await fileToDataUrl(file);
  const imageDataUrl = await resizeImageDataUrl(rawDataUrl, 1400, 0.88);
  return {
    fileName: file.name,
    fileType: file.type || "image/png",
    fileHash,
    imageDataUrl,
  };
}

/**
 * Browser-side Tesseract.js fallback used only if every remote vision model
 * fails or is rate-limited. Never invents fields it cannot parse.
 */
export async function runTesseractFallback(
  imageDataUrl: string
): Promise<ExtractedReceiptPayload> {
  const Tesseract = await import("tesseract.js");
  const { data } = await Tesseract.recognize(imageDataUrl, "eng");
  const text = (data.text || "").trim();
  const conf = (data.confidence || 0) / 100;

  if (text.length < 15 || conf < 0.35) {
    return {
      isReadable: false,
      readabilityScore: Math.min(0.35, conf),
      readabilityNote:
        "Fallback OCR could not reliably read this image. Please upload a clearer photo or enter fields manually.",
      sourceLanguage: null,
      merchant: null,
      date: null,
      total: null,
      subtotal: null,
      tax: null,
      currency: null,
      category: null,
      lineItems: [],
      confidence: {
        merchant: 0,
        date: 0,
        total: 0,
        currency: 0,
        tax: 0,
        category: 0,
      },
    };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const merchant = lines[0]?.slice(0, 60) || null;

  const isoDate = text.match(/\b(20\d{2}[-/]\d{2}[-/]\d{2})\b/);
  const date = isoDate ? isoDate[1].replace(/\//g, "-") : null;

  const currencyMatch = text.match(/\b(USD|EUR|GBP|JPY|IDR|INR|SGD|AUD|CAD)\b/);
  let currency: string | null = currencyMatch ? currencyMatch[1] : null;
  if (!currency) {
    if (text.includes("€")) currency = "EUR";
    else if (text.includes("£")) currency = "GBP";
    else if (text.includes("¥")) currency = "JPY";
    else if (/\bRp\b/i.test(text)) currency = "IDR";
    else if (text.includes("$")) currency = "USD";
  }

  const totalMatch = text.match(/total[^0-9]*([0-9][0-9.,]*)/i);
  let total: number | null = null;
  if (totalMatch) {
    const num = Number(totalMatch[1].replace(/,/g, ""));
    if (Number.isFinite(num) && num > 0) total = num;
  }

  return {
    isReadable: true,
    readabilityScore: Math.min(0.65, conf),
    readabilityNote:
      "Extracted with local Tesseract.js fallback while remote vision API was unavailable. Verify all fields.",
    sourceLanguage: "Unknown",
    merchant,
    date,
    total,
    subtotal: null,
    tax: null,
    currency,
    category: "Other",
    lineItems: [],
    confidence: {
      merchant: merchant ? 0.5 : 0,
      date: date ? 0.5 : 0,
      total: total !== null ? 0.5 : 0,
      currency: currency ? 0.5 : 0,
      tax: 0,
      category: 0.3,
    },
  };
}
