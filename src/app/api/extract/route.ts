import { NextRequest, NextResponse } from "next/server";
import { generateText } from "ai";
import { z } from "zod";
import { convertReceiptAmount } from "@/lib/fx";
import {
  ExtractedReceiptSchema,
  extractJsonFromText,
  getVisionModelChain,
  resolveOpenRouterClient,
} from "@/lib/openrouter";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

const RequestBodySchema = z.object({
  imageDataUrl: z.string().min(30),
  fileName: z.string().default("receipt.png"),
  targetCurrency: z.string().default("USD"),
  ocrTextHint: z.string().optional(),
});

const EXTRACTION_SYSTEM_PROMPT = `You are a meticulous financial receipt extraction engine.
Read the uploaded receipt image (which may be in any language, currency, date format, or tax system, including paper photos, PDF renders, or screenshots) and return ONLY a single valid JSON object matching this exact schema:

{
  "isReadable": boolean,
  "readabilityScore": number (0.0 to 1.0),
  "readabilityNote": string | null,
  "sourceLanguage": string | null (e.g. "English", "Japanese", "German", "Indonesian"),
  "merchant": string | null,
  "date": string | null (ISO YYYY-MM-DD ONLY; null if unclear or missing),
  "total": number | null (printed final total in original currency, numeric only),
  "subtotal": number | null (printed subtotal before tax if shown, else null),
  "tax": number | null (printed tax / VAT / GST / MwSt / PPN / 消費税 amount if shown, else null),
  "currency": string | null (3-letter ISO 4217 uppercase code such as USD, EUR, JPY, IDR, GBP, INR, SGD; null if ambiguous),
  "category": "Meals" | "Travel" | "Lodging" | "Transport" | "Supplies" | "Software" | "Utilities" | "Other" | null,
  "lineItems": [
    { "description": string, "quantity": number | null, "amount": number | null }
  ],
  "confidence": {
    "merchant": number (0.0 to 1.0),
    "date": number (0.0 to 1.0),
    "total": number (0.0 to 1.0),
    "currency": number (0.0 to 1.0),
    "tax": number (0.0 to 1.0),
    "category": number (0.0 to 1.0)
  }
}

CRITICAL GUARDRAILS:
1. NEVER invent, estimate, or guess any number, date, or merchant name. If a field is blurry, cut off, obscured, or missing, return null for that field and set its confidence to 0.
2. If the image is heavily blurred, cropped so key totals/merchant are illegible, or is not a receipt at all, set "isReadable": false, "readabilityScore" below 0.4, leave unreadable fields as null, and explain why in "readabilityNote".
3. Copy line item amounts and the printed total EXACTLY as printed on the receipt. Do NOT fix arithmetic mistakes on the receipt — downstream audit code verifies line-item math.
4. Do NOT convert currencies. Extract amounts strictly in the receipt's original currency.
5. Interpret local number formatting carefully (e.g. European "184,50 €" -> 184.50; Indonesian "Rp 145.000" -> 145000; Japanese "¥3,200" -> 3200).
6. Output ONLY raw JSON with no markdown commentary.`;

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`extract:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Retry in ${rl.resetInSec}s.` },
      { status: 429 }
    );
  }

  let parsedBody: z.infer<typeof RequestBodySchema>;
  try {
    parsedBody = RequestBodySchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Invalid request payload", details: String(err) },
      { status: 400 }
    );
  }

  let openrouter;
  try {
    openrouter = resolveOpenRouterClient(req.headers.get("x-openrouter-key"));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Missing OpenRouter API key" },
      { status: 500 }
    );
  }

  const models = getVisionModelChain();
  const attemptedModels: Array<{ model: string; error?: string }> = [];
  let extraction = null;
  let modelUsed = "";

  const userPrompt = parsedBody.ocrTextHint
    ? `Extract structured receipt data from this image (file: ${parsedBody.fileName}). Auxiliary OCR text hint (verify against the image, do not trust blindly):\n${parsedBody.ocrTextHint.slice(0, 1500)}`
    : `Extract structured receipt data from this image (file: ${parsedBody.fileName}). Return ONLY the JSON object.`;

  for (const modelId of models) {
    try {
      const result = await generateText({
        model: openrouter.chat(modelId),
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              { type: "image", image: parsedBody.imageDataUrl },
            ],
          },
        ],
        temperature: 0,
        maxOutputTokens: 1600,
      });

      const rawJson = extractJsonFromText(result.text);
      const validated = ExtractedReceiptSchema.parse(rawJson);
      extraction = validated;
      modelUsed = modelId;
      attemptedModels.push({ model: modelId });
      break;
    } catch (err) {
      attemptedModels.push({
        model: modelId,
        error: err instanceof Error ? err.message.slice(0, 160) : String(err),
      });
    }
  }

  if (!extraction) {
    return NextResponse.json(
      {
        error: "All OpenRouter vision models failed or were rate-limited.",
        attemptedModels,
      },
      { status: 502 }
    );
  }

  // Deterministic historical FX conversion in code (never by LLM)
  let fx = null;
  let fxError: string | null = null;
  if (extraction.total !== null && extraction.currency) {
    try {
      fx = await convertReceiptAmount({
        total: extraction.total,
        tax: extraction.tax,
        from: extraction.currency,
        to: parsedBody.targetCurrency,
        date: extraction.date,
      });
    } catch (err) {
      fxError =
        err instanceof Error ? err.message : "Failed to fetch exchange rate";
    }
  }

  return NextResponse.json({
    extraction,
    fx,
    fxError,
    modelUsed,
    attemptedModels,
  });
}
