import { NextRequest, NextResponse } from "next/server";
import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { computeReportSummary, filterReceipts } from "@/lib/analytics";
import { formatMoney, roundCurrency } from "@/lib/fx";
import {
  getChatModelChain,
  resolveOpenRouterClient,
} from "@/lib/openrouter";
import { checkRateLimit } from "@/lib/rate-limit";
import { computeSplitSettlement } from "@/lib/split";
import type { QaCitation, ReceiptRecord } from "@/lib/types";

export const maxDuration = 45;

const AskSchema = z.object({
  question: z.string().min(1).max(600),
  targetCurrency: z.string().default("USD"),
  members: z.array(z.string()).default([]),
  receipts: z.array(z.any()),
});

function buildCitation(r: ReceiptRecord, targetCurrency: string): QaCitation {
  const amt = r.fx
    ? formatMoney(r.fx.convertedTotal, targetCurrency)
    : r.total !== null
      ? formatMoney(r.total, r.currency)
      : "Amount missing";
  return {
    receiptId: r.id,
    merchant: r.merchant || r.fileName,
    date: r.date,
    amountText: amt,
  };
}

function deterministicFallbackAnswer(
  question: string,
  receipts: ReceiptRecord[],
  targetCurrency: string,
  members: string[]
): { answer: string; citations: QaCitation[]; toolsUsed: string[] } {
  const q = question.toLowerCase();
  const summary = computeReportSummary(receipts, targetCurrency);

  // Split / owe query
  if (q.includes("owe") || q.includes("split") || q.includes("settle")) {
    const split = computeSplitSettlement(receipts, members, targetCurrency);
    const lines =
      split.transfers.length > 0
        ? split.transfers
            .map(
              (t) =>
                `- ${t.from} owes ${t.to} ${formatMoney(t.amount, targetCurrency)}`
            )
            .join("\n")
        : "Everyone is already settled up.";
    return {
      answer: `Total shared spending across ${summary.includedCount} included receipts is ${formatMoney(split.totalShared, targetCurrency)}.\n${lines}`,
      citations: receipts
        .filter((r) => !r.excluded && r.fx)
        .map((r) => buildCitation(r, targetCurrency)),
      toolsUsed: ["get_split_settlement (local fallback)"],
    };
  }

  // Flag / duplicate / policy / problem query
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
      return {
        answer: "No flagged issues were found across your current receipts.",
        citations: [],
        toolsUsed: ["query_receipts (local fallback)"],
      };
    }
    const details = flagged
      .map(
        (r) =>
          `- [${r.id}] ${r.merchant || r.fileName}: ${r.flags.map((f) => `${f.code} (${f.message})`).join("; ")}`
      )
      .join("\n");
    return {
      answer: `Found ${flagged.length} receipt(s) with audit or policy flags:\n${details}`,
      citations: flagged.map((r) => buildCitation(r, targetCurrency)),
      toolsUsed: ["query_receipts (local fallback)"],
    };
  }

  // Category or month filter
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
      return {
        answer: `No included receipts matched "${scope}". Total is ${formatMoney(0, targetCurrency)}.`,
        citations: [],
        toolsUsed: ["query_receipts (local fallback)"],
      };
    }
    const list = matched
      .map(
        (r) =>
          `- [${r.id}] ${r.merchant || r.fileName} (${r.date || "no date"}): ${formatMoney(r.fx?.convertedTotal ?? null, targetCurrency)}`
      )
      .join("\n");
    return {
      answer: `Total spending for ${scope} is ${formatMoney(sum, targetCurrency)} across ${matched.length} receipt(s):\n${list}`,
      citations: matched.map((r) => buildCitation(r, targetCurrency)),
      toolsUsed: ["query_receipts (local fallback)"],
    };
  }

  // General summary
  const catSummary = summary.categories
    .map((c) => `${c.category}: ${formatMoney(c.amount, targetCurrency)} (${c.count})`)
    .join(", ");
  return {
    answer: `Across ${summary.includedCount} included receipt(s), total spending is ${formatMoney(summary.totalConverted, targetCurrency)} (tax: ${formatMoney(summary.totalTaxConverted, targetCurrency)}). Breakdown: ${catSummary || "none"}.`,
    citations: receipts
      .filter((r) => !r.excluded)
      .map((r) => buildCitation(r, targetCurrency)),
    toolsUsed: ["get_spending_summary (local fallback)"],
  };
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`ask:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Retry in ${rl.resetInSec}s.` },
      { status: 429 }
    );
  }

  let body: z.infer<typeof AskSchema>;
  try {
    body = AskSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Invalid question payload", details: String(err) },
      { status: 400 }
    );
  }

  const receipts = body.receipts as ReceiptRecord[];
  const targetCurrency = body.targetCurrency.toUpperCase();
  const members = body.members;

  if (receipts.length === 0) {
    return NextResponse.json({
      answer:
        "No receipts are loaded yet. Upload receipts or load the sample pack first, then ask about totals, categories, flags, or cost splits.",
      citations: [],
      toolsUsed: [],
      modelUsed: "local",
    });
  }

  let openrouter;
  try {
    openrouter = resolveOpenRouterClient(req.headers.get("x-openrouter-key"));
  } catch {
    const fallback = deterministicFallbackAnswer(
      body.question,
      receipts,
      targetCurrency,
      members
    );
    return NextResponse.json({ ...fallback, modelUsed: "deterministic-fallback" });
  }

  const citedIds = new Set<string>();
  const toolsUsed = new Set<string>();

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
        toolsUsed.add("query_receipts");
        const matched = filterReceipts(receipts, args);
        for (const r of matched) citedIds.add(r.id);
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
      execute: async () => {
        toolsUsed.add("get_spending_summary");
        const summary = computeReportSummary(receipts, targetCurrency);
        for (const r of receipts) {
          if (!r.excluded) citedIds.add(r.id);
        }
        return summary;
      },
    }),

    get_split_settlement: tool({
      description:
        "Calculate who owes whom across team members based on paidBy and splitAmong assignments.",
      inputSchema: z.object({}),
      execute: async () => {
        toolsUsed.add("get_split_settlement");
        for (const r of receipts) {
          if (!r.excluded && r.fx) citedIds.add(r.id);
        }
        return computeSplitSettlement(receipts, members, targetCurrency);
      },
    }),
  };

  const receiptIndex = receipts
    .map(
      (r) =>
        `${r.id}: ${r.merchant || r.fileName} | date=${r.date || "missing"} | cat=${r.category || "none"} | orig=${r.total ?? "null"} ${r.currency || ""} | conv=${r.fx?.convertedTotal ?? "null"} ${targetCurrency} | excluded=${r.excluded} | flags=${r.flags.map((f) => f.code).join(",") || "none"}`
    )
    .join("\n");

  const systemPrompt = `You are Tallybook's expense analyst. Answer the user's question about their receipts accurately and concisely.
RULES:
1. Always call one of the provided tools to compute sums, filtered lists, flag summaries, or split settlements. NEVER do mental arithmetic when a tool can compute the exact total.
2. Always reference specific receipt IDs in square brackets (e.g. [R-01], [R-03]) for every receipt supporting your answer.
3. If no receipts match the question, state that clearly instead of guessing.
4. Report amounts in ${targetCurrency} (and mention original currency when helpful).
5. Format your answer in concise plain prose and short bullet points; do not use Markdown tables.

Current ledger overview:
${receiptIndex}`;

  const models = getChatModelChain();

  for (const modelId of models) {
    try {
      citedIds.clear();
      toolsUsed.clear();
      const result = await generateText({
        model: openrouter.chat(modelId),
        system: systemPrompt,
        prompt: body.question,
        tools,
        stopWhen: stepCountIs(4),
        temperature: 0,
        maxOutputTokens: 900,
      });

      const answer = result.text.trim();
      if (!answer) continue;

      // Collect receipt IDs explicitly mentioned in the answer (preferred) or returned by tools
      const mentioned = Array.from(answer.matchAll(/\b(R-\d{2,})\b/g)).map(
        (m) => m[1]
      );
      const finalIds =
        mentioned.length > 0 ? Array.from(new Set(mentioned)) : Array.from(citedIds);

      const citations = finalIds
        .map((id) => receipts.find((r) => r.id === id))
        .filter((r): r is ReceiptRecord => Boolean(r))
        .map((r) => buildCitation(r, targetCurrency));

      return NextResponse.json({
        answer,
        citations,
        toolsUsed: Array.from(toolsUsed),
        modelUsed: modelId,
      });
    } catch {
      // Try next model in fallback chain
    }
  }

  // Graceful fallback when all remote models fail or rate-limit
  const fallback = deterministicFallbackAnswer(
    body.question,
    receipts,
    targetCurrency,
    members
  );
  return NextResponse.json({
    ...fallback,
    modelUsed: "deterministic-fallback",
  });
}
