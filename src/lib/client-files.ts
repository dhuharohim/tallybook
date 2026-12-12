"use client";

import { isValidIsoDate } from "./fx";
import { parseLocaleNumber, type ExtractedReceiptPayload } from "./openrouter";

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
  quality = 0.86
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
        if (dataUrl.length > 3_500_000) {
          reject(new Error("Image is too large to process in this browser"));
          return;
        }
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      let out = canvas.toDataURL("image/jpeg", quality);
      // Ensure payload fits comfortably inside Vercel's 4.5MB serverless request body limit
      if (out.length > 3_500_000) {
        out = canvas.toDataURL("image/jpeg", 0.65);
      }
      resolve(out);
    };
    img.onerror = () =>
      reject(
        new Error(
          "Unsupported image format (use JPG, PNG, WebP, or PDF; convert HEIC to JPG first)"
        )
      );
    img.src = dataUrl;
  });
}

/**
 * Generates a small (~12-20KB) thumbnail for localStorage persistence so storing
 * 30+ receipts never hits the 5MB browser quota or causes typing lag.
 */
export async function makeCompactThumbnail(dataUrl: string): Promise<string> {
  if (!dataUrl || dataUrl.length < 25_000) return dataUrl;
  try {
    return await resizeImageDataUrl(dataUrl, 360, 0.58);
  } catch {
    return "";
  }
}

async function renderPdfToPngAndText(
  buffer: ArrayBuffer
): Promise<{ imageDataUrl: string; extractedText: string }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  try {
    const pageCount = Math.min(pdf.numPages, 2);
    const renderedCanvases: HTMLCanvasElement[] = [];
    const textParts: string[] = [];

    for (let p = 1; p <= pageCount; p++) {
      const page = await pdf.getPage(p);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const maxBase = Math.max(baseViewport.width, baseViewport.height, 1);
        const safeScale = Math.min(1.5, 1800 / maxBase);
        const viewport = page.getViewport({ scale: safeScale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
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
          // Scanned PDF without text layer — vision model reads the rendered PNG
        }
      } finally {
        page.cleanup();
      }
    }

    if (renderedCanvases.length === 0) {
      throw new Error("Could not render PDF pages");
    }

    const totalHeight = renderedCanvases.reduce((s, c) => s + c.height, 0);
    const maxWidth = Math.max(...renderedCanvases.map((c) => c.width));
    const combined = document.createElement("canvas");
    combined.width = maxWidth;
    combined.height = totalHeight;
    const ctx = combined.getContext("2d");

    if (!ctx) {
      // Fallback to first page if combined canvas exceeds browser pixel cap
      const firstUrl = renderedCanvases[0].toDataURL("image/jpeg", 0.84);
      const resized = await resizeImageDataUrl(firstUrl, 1400, 0.84);
      return { imageDataUrl: resized, extractedText: textParts.join("\n") };
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, maxWidth, totalHeight);
    let yOffset = 0;
    for (const c of renderedCanvases) {
      ctx.drawImage(c, 0, yOffset);
      yOffset += c.height;
    }

    const rawDataUrl = combined.toDataURL("image/jpeg", 0.85);
    const resized = await resizeImageDataUrl(rawDataUrl, 1400, 0.85);
    return { imageDataUrl: resized, extractedText: textParts.join("\n") };
  } finally {
    await pdf.destroy();
  }
}

export interface PreparedReceiptFile {
  fileName: string;
  fileType: string;
  fileHash: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  textHint?: string;
}

function detectMimeFromBytes(
  buffer: ArrayBuffer
): "application/pdf" | "image/jpeg" | "image/png" | "image/gif" | "image/webp" | null {
  const b = new Uint8Array(buffer.slice(0, 12));
  if (b.length < 4) return null;
  // PDF: %PDF-
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) {
    return "application/pdf";
  }
  // JPEG: FF D8 FF
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return "image/png";
  }
  // GIF: GIF8
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function prepareReceiptFile(
  file: File
): Promise<PreparedReceiptFile> {
  if (file.size === 0) {
    throw new Error("File is empty");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("File exceeds 15MB limit");
  }

  const buffer = await file.arrayBuffer();
  const detectedMime = detectMimeFromBytes(buffer);
  if (!detectedMime) {
    throw new Error(
      "Unsupported file signature (only valid JPG, PNG, WebP, GIF, or PDF receipts are accepted)"
    );
  }

  const fileHash = await sha256Buffer(buffer);
  const isPdf = detectedMime === "application/pdf";

  if (isPdf) {
    const { imageDataUrl, extractedText } = await renderPdfToPngAndText(buffer);
    const thumbnailDataUrl = await makeCompactThumbnail(imageDataUrl);
    return {
      fileName: file.name,
      fileType: "application/pdf",
      fileHash,
      imageDataUrl,
      thumbnailDataUrl,
      textHint: extractedText || undefined,
    };
  }

  // Wrap in typed Blob so extensionless image files get a valid data:image/* prefix
  const typedBlob = new Blob([buffer], { type: detectedMime });
  const rawDataUrl = await fileToDataUrl(typedBlob);
  const imageDataUrl = await resizeImageDataUrl(rawDataUrl, 1400, 0.86);
  const thumbnailDataUrl = await makeCompactThumbnail(imageDataUrl);
  return {
    fileName: file.name,
    fileType: detectedMime,
    fileHash,
    imageDataUrl,
    thumbnailDataUrl,
  };
}

function parsePlainTextReceipt(
  text: string,
  conf: number,
  note: string
): ExtractedReceiptPayload {
  const cleaned = text.trim();
  if (cleaned.length < 15 || conf < 0.35) {
    return {
      isReadable: false,
      readabilityScore: Math.min(0.35, conf),
      readabilityNote:
        "Fallback OCR could not reliably read this image. No values were guessed; enter fields manually or upload a clearer photo.",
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

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const merchant = lines[0]?.slice(0, 60) || null;

  // Match YYYY-MM-DD or DD.MM.YYYY / MM/DD/YYYY with strict calendar validation
  let date: string | null = null;
  const isoDate = cleaned.match(/\b(20\d{2}[-/]\d{2}[-/]\d{2})\b/);
  const slashDate = cleaned.match(/\b(\d{2})[./](\d{2})[./](20\d{2})\b/);
  if (isoDate) {
    const candidate = isoDate[1].replace(/\//g, "-");
    if (isValidIsoDate(candidate)) date = candidate;
  } else if (slashDate) {
    const first = slashDate[1];
    const second = slashDate[2];
    const year = slashDate[3];
    const euCandidate = `${year}-${second}-${first}`;
    const usCandidate = `${year}-${first}-${second}`;
    if (isValidIsoDate(euCandidate)) {
      date = euCandidate;
    } else if (isValidIsoDate(usCandidate)) {
      date = usCandidate;
    }
  }

  const currencyMatch = cleaned.match(
    /\b(USD|EUR|GBP|JPY|IDR|INR|SGD|AUD|CAD|CHF|KRW|THB|VND|MYR|PHP)\b/
  );
  let currency: string | null = currencyMatch ? currencyMatch[1] : null;
  if (!currency) {
    if (cleaned.includes("€")) currency = "EUR";
    else if (cleaned.includes("£")) currency = "GBP";
    else if (cleaned.includes("¥")) currency = "JPY";
    else if (cleaned.includes("₩")) currency = "KRW";
    else if (cleaned.includes("฿")) currency = "THB";
    else if (/\bRp\b/i.test(cleaned)) currency = "IDR";
    else if (cleaned.includes("$")) currency = "USD";
  }

  // Word boundary \b prevents matching "Subtotal" before "Total"
  const totalMatches = Array.from(
    cleaned.matchAll(
      /\b(?:grand\s+total|total\s+charged|total\s+bayar|gesamtbetrag|total)\b[^0-9\n]{0,20}([0-9][0-9.,]*)/gi
    )
  );
  const lastTotalRaw = totalMatches[totalMatches.length - 1]?.[1] ?? null;
  const total = lastTotalRaw ? parseLocaleNumber(lastTotalRaw) : null;

  return {
    isReadable: true,
    readabilityScore: Math.min(0.65, conf),
    readabilityNote: note,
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

/**
 * Browser-side fallback used only if every remote vision model fails or is rate-limited.
 * Prefers PDF embedded text layer when available before invoking Tesseract.js.
 */
export async function runTesseractFallback(
  imageDataUrl: string,
  textHint?: string
): Promise<ExtractedReceiptPayload> {
  if (textHint && textHint.trim().length >= 30) {
    return parsePlainTextReceipt(
      textHint,
      0.62,
      "Extracted from embedded PDF text layer while remote vision API was unavailable. Verify all fields."
    );
  }

  const Tesseract = await import("tesseract.js");
  const { data } = await Tesseract.recognize(imageDataUrl, "eng");
  return parsePlainTextReceipt(
    data.text || "",
    (data.confidence || 0) / 100,
    "Extracted with local Tesseract.js fallback while remote vision API was unavailable. Verify all fields."
  );
}
