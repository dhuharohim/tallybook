"use client";

import { useState } from "react";
import { ArrowUpRight, Loader2, MessageSquareText, Send, Wrench } from "lucide-react";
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

      // Strip previewDataUrl before posting to keep payload tiny and fast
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
    <div className="flex flex-col rounded-xl border border-[#E2E6EE] bg-white">
      <div className="border-b border-[#E2E6EE] px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[#1E4FD8]" />
          <h3 className="text-sm font-semibold text-[#141923]">
            Ask about your spending
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-[#5A6475]">
          Answers use deterministic query tools over your ledger and link every claim back to the source receipt.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading || receipts.length === 0}
              onClick={() => askQuestion(q)}
              className="rounded-md border border-[#E2E6EE] bg-[#F7F8FA] px-2.5 py-1 text-left text-[11px] text-[#141923] transition hover:border-[#1E4FD8]/40 hover:bg-[#1E4FD8]/[0.05] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[420px] min-h-[220px] space-y-3 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#5A6475]">
            {receipts.length === 0
              ? "Load the sample pack or upload receipts to start asking questions."
              : "Pick a suggested question above or type your own below."}
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg p-3 text-xs ${
                m.role === "user"
                  ? "ml-8 bg-[#141923] text-white"
                  : "mr-4 border border-[#E2E6EE] bg-[#F9FAFC] text-[#141923]"
              }`}
            >
              <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>

              {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                <div className="mt-2.5 border-t border-[#E2E6EE] pt-2">
                  <div className="mb-1.5 text-[10px] font-medium text-[#5A6475]">
                    Supporting receipts (click to inspect):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.citations.map((c) => (
                      <button
                        key={c.receiptId}
                        type="button"
                        onClick={() => onSelectReceipt(c.receiptId)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#1E4FD8]/25 bg-white px-2 py-1 text-[11px] font-medium text-[#1E4FD8] transition hover:bg-[#1E4FD8] hover:text-white"
                      >
                        <span className="font-mono">{c.receiptId}</span>
                        <span className="max-w-[140px] truncate">{c.merchant}</span>
                        <span className="font-mono tabular-nums opacity-80">
                          {c.amountText}
                        </span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {m.role === "assistant" &&
                ((m.toolsUsed && m.toolsUsed.length > 0) || m.modelUsed) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[#8A94A6]">
                    {m.toolsUsed && m.toolsUsed.length > 0 && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Wrench className="h-2.5 w-2.5" />
                        {m.toolsUsed.join(", ")}
                      </span>
                    )}
                    {m.modelUsed && (
                      <span className="font-mono">{m.modelUsed}</span>
                    )}
                  </div>
                )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-[#5A6475]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E4FD8]" />
            Running ledger query tools…
          </div>
        )}
        {error && (
          <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="flex items-center gap-2 border-t border-[#E2E6EE] p-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={loading || receipts.length === 0}
          placeholder='Ask e.g. "How much did we spend on Meals in March?"'
          className="flex-1 rounded-lg border border-[#D4DAE5] px-3 py-2 text-xs text-[#141923] placeholder:text-[#8A94A6] focus:border-[#1E4FD8] focus:outline-none disabled:bg-[#F7F8FA]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim() || receipts.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4FD8] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#1942B8] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Ask
        </button>
      </form>
    </div>
  );
}
