import { NextRequest } from "next/server";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  stepCountIs,
  streamText,
  tool,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { computeReportSummary, filterReceipts } from "@/lib/analytics";
import { formatMoney, roundCurrency } from "@/lib/fx";
import {
  getChatModelChain,
  resolveOpenRouterClient,
} from "@/lib/openrouter";
import { checkRateLimit } from "@/lib/rate-limit";
import { computeSplitSettlement } from "@/lib/split";
import type { ReceiptRecord } from "@/lib/types";

export const maxDuration = 60;

const AskBodySchema = z.object({
  messages: z.array(z.any()).optional(),
  question: z.string().optional(),
  targetCurrency: z.string().default("USD"),
  members: z.array(z.string()).default([]),
  receipts: z.array(z.any()).default([]),
});

function deterministicFallbackAnswer(
  question: string,
  receipts: ReceiptRecord[],
  targetCurrency: string,
  members: string[]
): string {
  const q = question.toLowerCase();
  const summary = computeReportSummary(receipts, targetCurrency);

  if (q.includes("owe") || q.includes("split") || q.includes("settle")) {
    const split = computeSplitSettlement(receipts, members, targetCurrency);
    const lines =
      split.transfers.length > 0
        ? split.transfers
            .map(
              (t) =>
                `- **${t.from}** owes **${t.to}** ${formatMoney(t.amount, targetCurrency)}`
            )
            .join("\n")
        : "Everyone is already settled up.";
    return `Total shared spending across ${summary.includedCount} included receipts is **${formatMoney(split.totalShared, targetCurrency)}**.\n\n${lines}`;
  }

  if (
    q.includes("flag") ||
    q.includes("problem") ||
    q.includes("issue") ||
    q.includes("duplicate") ||
    q.includes("policy") ||
    q.includes("alcohol") ||
    q.includes("blur") ||
    q.includes("mismatch")
  ) {
    const flagged = receipts.filter((r) => r.flags.length > 0);
    if (flagged.length === 0) {
      return "No audit or policy flags were found across your current receipts.";
    }
    const details = flagged
      .map(
        (r) =>
          `- **[${r.id}]** ${r.merchant || r.fileName}: ${r.flags.map((f) => `${f.code} (${f.message})`).join("; ")}`
      )
      .join("\n");
    return `Found **${flagged.length}** receipt(s) with audit or policy flags:\n\n${details}`;
  }

  const categories = [
    "meals",
    "travel",
    "lodging",
    "transport",
    "supplies",
    "software",
    "utilities",
    "other",
  ];
  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  const matchedCat = categories.find((c) => q.includes(c));
  const matchedMonth = months.find((m) => q.includes(m));

  const matched = filterReceipts(receipts, {
    category: matchedCat,
    month: matchedMonth,
  });
  const sum = roundCurrency(
    matched.reduce((acc, r) => acc + (r.fx?.convertedTotal ?? 0), 0),
    targetCurrency
  );

  if (matchedCat || matchedMonth) {
    const scope = [matchedCat, matchedMonth].filter(Boolean).join(" in ");
    if (matched.length === 0) {
      return `No included receipts matched **${scope}**. Total is **${formatMoney(0, targetCurrency)}**.`;
    }
    const list = matched
      .map(
        (r) =>
          `- **[${r.id}]** ${r.merchant || r.fileName} (${r.date || "no date"}): **${formatMoney(r.fx?.convertedTotal ?? null, targetCurrency)}**`
      )
      .join("\n");
    return `Total spending for **${scope}** is **${formatMoney(sum, targetCurrency)}** across ${matched.length} receipt(s):\n\n${list}`;
  }

  const catSummary = summary.categories
    .map(
      (c) =>
        `- **${c.category}:** ${formatMoney(c.amount, targetCurrency)} (${c.count} receipts, ${c.sharePct}%)`
    )
    .join("\n");

  return `Across **${summary.includedCount}** included receipt(s), total spending is **${formatMoney(summary.totalConverted, targetCurrency)}** (tax: ${formatMoney(summary.totalTaxConverted, targetCurrency)}).\n\n${catSummary}`;
}

function extractLastUserText(messages: UIMessage[], fallbackQuestion?: string): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== "user") continue;
    if (Array.isArray(m.parts)) {
      const text = m.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join(" ")
        .trim();
      if (text) return text;
    }
  }
  return fallbackQuestion?.trim() || "";
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`ask:${ip}`, 45, 60_000);
  if (!rl.allowed) {
    return new Response(
      JSON.stringify({
        error: `Rate limit reached. Retry in ${rl.resetInSec}s.`,
      }),
      { status: 429, headers: { "Content-Type": "application/json" } }
    );
  }

  let body: z.infer<typeof AskBodySchema>;
  try {
    body = AskBodySchema.parse(await req.json());
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Invalid request body", details: String(err) }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const receipts = body.receipts as ReceiptRecord[];
  const targetCurrency = body.targetCurrency.toUpperCase();
  const members = body.members;

  const uiMessages: UIMessage[] =
    body.messages && body.messages.length > 0
      ? (body.messages as UIMessage[])
      : body.question
        ? [
            {
              id: "q-1",
              role: "user",
              parts: [{ type: "text", text: body.question }],
            },
          ]
        : [];

  const lastQuestion = extractLastUserText(uiMessages, body.question);

  if (receipts.length === 0) {
    const stream = createUIMessageStream({
      execute: ({ writer }) => {
        const id = "empty-1";
        writer.write({ type: "text-start", id });
        writer.write({
          type: "text-delta",
          id,
          delta:
            "No receipts are loaded yet. Upload receipts or click **Load 6 samples** first, then ask about totals, categories, flags, or cost splits.",
        });
        writer.write({ type: "text-end", id });
      },
    });
    return createUIMessageStreamResponse({ stream });
  }

  const tools = {
    query_receipts: tool({
      description:
        "Filter receipts by category, month, currency, merchant name, flag code, or payer and return exact converted totals with receipt IDs.",
      inputSchema: z.object({
        category: z.string().optional(),
        month: z
          .string()
          .optional()
          .describe("YYYY-MM or English month name like 'March'"),
        currency: z.string().optional(),
        merchantContains: z.string().optional(),
        flagCode: z
          .string()
          .optional()
          .describe(
            "e.g. UNREADABLE, TOTAL_MISMATCH, EXACT_DUPLICATE, LIKELY_DUPLICATE, POLICY_VIOLATION, MISSING_FIELD"
          ),
        paidBy: z.string().optional(),
        includeExcluded: z.boolean().optional(),
      }),
      execute: async (args) => {
        const matched = filterReceipts(receipts, args);
        const totalConverted = roundCurrency(
          matched.reduce((s, r) => s + (r.fx?.convertedTotal ?? 0), 0),
          targetCurrency
        );
        const totalTax = roundCurrency(
          matched.reduce((s, r) => s + (r.fx?.convertedTax ?? 0), 0),
          targetCurrency
        );
        return {
          targetCurrency,
          count: matched.length,
          totalConverted,
          totalTax,
          receipts: matched.map((r) => ({
            id: r.id,
            merchant: r.merchant,
            date: r.date,
            category: r.category,
            originalTotal: r.total,
            originalCurrency: r.currency,
            convertedTotal: r.fx?.convertedTotal ?? null,
            fxRate: r.fx?.rate ?? null,
            fxRateDate: r.fx?.rateDate ?? null,
            paidBy: r.paidBy,
            excluded: r.excluded,
            flags: r.flags.map((f) => `${f.code}: ${f.message}`),
          })),
        };
      },
    }),

    get_spending_summary: tool({
      description:
        "Get exact overall spending totals, category breakdown, weekly totals, and audit flag counts.",
      inputSchema: z.object({}),
      execute: async () => computeReportSummary(receipts, targetCurrency),
    }),

    get_split_settlement: tool({
      description:
        "Calculate who owes whom across team members based on paidBy and splitAmong assignments.",
      inputSchema: z.object({}),
      execute: async () =>
        computeSplitSettlement(receipts, members, targetCurrency),
    }),
  };

  const receiptIndex = receipts
    .map(
      (r) =>
        `${r.id}: ${r.merchant || r.fileName} | date=${r.date || "missing"} | cat=${r.category || "none"} | orig=${r.total ?? "null"} ${r.currency || ""} | conv=${r.fx?.convertedTotal ?? "null"} ${targetCurrency} | paidBy=${r.paidBy} | excluded=${r.excluded} | flags=${r.flags.map((f) => f.code).join(",") || "none"}`
    )
    .join("\n");

  const systemPrompt = `You are Tallybook's expense analyst. Answer the user's questions about their receipts accurately and concisely using Markdown (short paragraphs, bullet lists, or compact tables when comparing items).

RULES:
1. Always call one of the provided tools to compute sums, filtered lists, flag summaries, or split settlements. Never do mental arithmetic when a tool can compute the exact total.
2. Always reference specific receipt IDs in square brackets (e.g. [R-01], [R-03]) for every receipt supporting your answer.
3. If no receipts match the question, say so clearly instead of guessing.
4. Report converted amounts in ${targetCurrency} and mention original currency + FX date when helpful.

Current ledger overview:
${receiptIndex}`;

  const modelMessages = await convertToModelMessages(uiMessages);

  let openrouter: ReturnType<typeof resolveOpenRouterClient> | null = null;
  try {
    openrouter = resolveOpenRouterClient(req.headers.get("x-openrouter-key"));
  } catch {
    openrouter = null;
  }

  const stream = createUIMessageStream({
    originalMessages: uiMessages,
    execute: async ({ writer }) => {
      if (openrouter) {
        const models = getChatModelChain();

        for (const modelId of models) {
          try {
            const result = streamText({
              model: openrouter.chat(modelId),
              system: systemPrompt,
              messages: modelMessages,
              tools,
              stopWhen: stepCountIs(5),
              temperature: 0,
              maxOutputTokens: 1200,
            });

            const uiStream = result.toUIMessageStream({
              sendReasoning: true,
              sendStart: false,
            });
            const reader = uiStream.getReader();
            let emittedAnyContent = false;
            let failedBeforeContent = false;

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value.type === "error") {
                if (!emittedAnyContent) {
                  failedBeforeContent = true;
                  break;
                }
              }
              if (
                value.type === "text-delta" ||
                value.type === "reasoning-delta" ||
                value.type === "tool-input-start" ||
                value.type === "tool-input-available"
              ) {
                emittedAnyContent = true;
              }
              writer.write(value);
            }

            if (emittedAnyContent && !failedBeforeContent) {
              return;
            }
          } catch {
            // Try next model in OpenRouter fallback chain
          }
        }
      }

      // Deterministic local fallback if every remote model is rate-limited or offline
      const fallbackText = deterministicFallbackAnswer(
        lastQuestion,
        receipts,
        targetCurrency,
        members
      );
      const id = `fallback-${Date.now()}`;
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: fallbackText });
      writer.write({ type: "text-end", id });
    },
  });

  return createUIMessageStreamResponse({ stream });
}
