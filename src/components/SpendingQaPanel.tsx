"use client";

import { useState } from "react";
import { ArrowUpRight, Loader2, Send, Wrench } from "lucide-react";
import type { QaMessage, ReceiptRecord } from "@/lib/types";

interface SpendingQaPanelProps {
  receipts: ReceiptRecord[];
  targetCurrency: string;
  members: string[];
  messages: QaMessage[];
  onAddMessage: (msg: QaMessage) => void;
  onSelectReceipt: (id: string) => void;
  byokKey: string;
}

const SUGGESTED_QUESTIONS = [
  "How much did we spend on Meals in March?",
  "Which receipts have audit flags or policy violations?",
  "What was our single largest expense and in what currency?",
  "Who owes whom in our split costs?",
];

export function SpendingQaPanel({
  receipts,
  targetCurrency,
  members,
  messages,
  onAddMessage,
  onSelectReceipt,
  byokKey,
}: SpendingQaPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const askQuestion = async (raw: string) => {
    const q = raw.trim();
    if (!q || loading) return;
    setError(null);
    setQuestion("");

    const userMsg: QaMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
      createdAt: new Date().toISOString(),
    };
    onAddMessage(userMsg);
    setLoading(true);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (byokKey.trim()) headers["x-openrouter-key"] = byokKey.trim();

      const compactReceipts = receipts.map((r) => ({
        ...r,
        previewDataUrl: "",
      }));

      const res = await fetch("/api/ask", {
        method: "POST",
        headers,
        body: JSON.stringify({
          question: q,
          targetCurrency,
          members,
          receipts: compactReceipts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to answer question");
      }

      const assistantMsg: QaMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        citations: data.citations || [],
        toolsUsed: data.toolsUsed || [],
        modelUsed: data.modelUsed,
        createdAt: new Date().toISOString(),
      };
      onAddMessage(assistantMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach Q&A API");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
      <div className="border-b border-[rgba(23,22,20,0.08)] p-4 sm:p-5">
        <h3 className="text-[15px] font-medium text-[#171614]">
          Ask about this report
        </h3>
        <p className="mt-1 text-[13px] text-[#57534E]">
          Queries run deterministic calculations over your ledger and link each answer to the receipts behind it
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading || receipts.length === 0}
              onClick={() => askQuestion(q)}
              className="rounded-lg border border-[rgba(23,22,20,0.1)] bg-[#F6F5F2] px-3 py-1.5 text-left text-[12px] text-[#171614] transition-colors duration-150 hover:border-[#1B49C8]/40 hover:bg-[#1B49C8]/[0.05] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[420px] min-h-[220px] space-y-3 overflow-y-auto p-4 sm:p-5">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#57534E]">
            {receipts.length === 0
              ? "Load the 6 samples or upload receipts to start asking questions"
              : "Pick a suggested question above or type your own below"}
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg p-3.5 text-[13px] ${
                m.role === "user"
                  ? "ml-6 bg-[#171614] text-white sm:ml-12"
                  : "mr-2 border border-[rgba(23,22,20,0.09)] bg-[#FAF9F6] text-[#171614] sm:mr-8"
              }`}
            >
              <div className="whitespace-pre-wrap leading-6">{m.content}</div>

              {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                <div className="mt-3 border-t border-[rgba(23,22,20,0.08)] pt-3">
                  <div className="mb-2 text-[12px] text-[#57534E]">
                    Supporting receipts
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {m.citations.map((c) => (
                      <button
                        key={c.receiptId}
                        type="button"
                        onClick={() => onSelectReceipt(c.receiptId)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[rgba(23,22,20,0.12)] bg-white px-2.5 text-[12px] font-medium text-[#171614] transition-colors duration-150 hover:border-[#1B49C8] hover:text-[#1B49C8]"
                      >
                        <span className="font-mono text-[#1B49C8]">
                          {c.receiptId}
                        </span>
                        <span className="max-w-[140px] truncate">
                          {c.merchant}
                        </span>
                        <span className="font-mono tabular-nums text-[#57534E]">
                          {c.amountText}
                        </span>
                        <ArrowUpRight className="h-4 w-4 text-[#78716C]" strokeWidth={1.5} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {m.role === "assistant" &&
                ((m.toolsUsed && m.toolsUsed.length > 0) || m.modelUsed) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#78716C]">
                    {m.toolsUsed && m.toolsUsed.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {m.toolsUsed.join(", ")}
                      </span>
                    )}
                    {m.modelUsed && <span>{m.modelUsed}</span>}
                  </div>
                )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-[13px] text-[#57534E]">
            <Loader2
              className="h-4 w-4 animate-spin text-[#1B49C8]"
              strokeWidth={1.5}
            />
            Querying ledger totals
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] px-3 py-2 text-[13px] text-[#991B1B]">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex items-center gap-2 border-t border-[rgba(23,22,20,0.08)] p-3 sm:p-4"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={loading || receipts.length === 0}
          placeholder="Ask about spending by category, date, or flags"
          className="h-10 flex-1 rounded-lg border border-[rgba(23,22,20,0.14)] bg-white px-3 text-[13px] text-[#171614] placeholder:text-[#78716C] focus:border-[#1B49C8] focus:outline-none disabled:bg-[#F6F5F2] sm:h-9"
        />
        <button
          type="submit"
          disabled={loading || !question.trim() || receipts.length === 0}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1B49C8] px-4 text-[13px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#153BA3] active:scale-[0.98] disabled:opacity-50 sm:h-9"
        >
          <Send className="h-4 w-4" strokeWidth={1.5} />
          Ask
        </button>
      </form>
    </div>
  );
}
