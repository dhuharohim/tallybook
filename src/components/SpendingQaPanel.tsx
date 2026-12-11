"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Streamdown } from "streamdown";
import { useStickToBottom } from "use-stick-to-bottom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  RefreshCw,
  Square,
  Trash2,
  Wrench,
} from "lucide-react";
import { formatMoney } from "@/lib/fx";
import type { QaCitation, ReceiptRecord } from "@/lib/types";

interface SpendingQaPanelProps {
  receipts: ReceiptRecord[];
  targetCurrency: string;
  members: string[];
  onSelectReceipt: (id: string) => void;
  byokKey: string;
  isActive?: boolean;
}

const SUGGESTED_QUESTIONS = [
  "How much did we spend on Meals in March?",
  "Which receipts have audit flags or policy violations?",
  "Compare our spending by currency with historical FX rates",
  "Who owes whom in our split costs?",
];

const TOOL_LABELS: Record<string, string> = {
  query_receipts: "Query receipts",
  get_spending_summary: "Spending summary",
  get_split_settlement: "Split settlement",
};

function formatToolArgs(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const entries = Object.entries(input as Record<string, unknown>).filter(
    ([, v]) => v !== undefined && v !== null && v !== ""
  );
  if (entries.length === 0) return "all included receipts";
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(", ");
}

function summarizeToolOutput(toolName: string, output: unknown): string {
  if (!output || typeof output !== "object") return "Completed";
  const obj = output as Record<string, unknown>;
  if (toolName === "query_receipts" && typeof obj.count === "number") {
    const cur = typeof obj.targetCurrency === "string" ? obj.targetCurrency : "USD";
    const total =
      typeof obj.totalConverted === "number"
        ? formatMoney(obj.totalConverted, cur)
        : "";
    return `${obj.count} receipt${obj.count === 1 ? "" : "s"}${total ? ` · ${total}` : ""}`;
  }
  if (
    toolName === "get_spending_summary" &&
    typeof obj.includedCount === "number"
  ) {
    const cur = typeof obj.targetCurrency === "string" ? obj.targetCurrency : "USD";
    const total =
      typeof obj.totalConverted === "number"
        ? formatMoney(obj.totalConverted, cur)
        : "";
    return `${obj.includedCount} included${total ? ` · ${total}` : ""}`;
  }
  if (toolName === "get_split_settlement" && Array.isArray(obj.transfers)) {
    return `${obj.transfers.length} transfer${obj.transfers.length === 1 ? "" : "s"}`;
  }
  return "Completed";
}

function ReasoningBlock({
  text,
  isStreaming,
}: {
  text: string;
  isStreaming: boolean;
}) {
  const [open, setOpen] = useState(isStreaming);
  const [elapsed, setElapsed] = useState(1);
  const startRef = useRef<number>(Date.now());

  useEffect(() => {
    if (isStreaming) {
      setOpen(true);
      const id = setInterval(() => {
        setElapsed(Math.max(1, Math.round((Date.now() - startRef.current) / 1000)));
      }, 500);
      return () => clearInterval(id);
    } else {
      setOpen(false);
    }
  }, [isStreaming]);

  if (!text.trim() && !isStreaming) return null;

  return (
    <div className="mb-2.5 rounded-lg border border-[rgba(23,22,20,0.08)] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] text-[#57534E] transition-colors duration-150 hover:text-[#171614]"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          {isStreaming ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin text-[#1B49C8]"
              strokeWidth={1.5}
            />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-[#78716C]" />
          )}
          <span>
            {isStreaming ? `Thinking (${elapsed}s)` : `Thought for ${elapsed}s`}
          </span>
        </span>
        {open ? (
          <ChevronDown className="h-4 w-4 text-[#78716C]" strokeWidth={1.5} />
        ) : (
          <ChevronRight className="h-4 w-4 text-[#78716C]" strokeWidth={1.5} />
        )}
      </button>
      {open && (
        <div className="border-t border-[rgba(23,22,20,0.06)] px-3 py-2.5 font-mono text-[12px] leading-5 text-[#57534E] whitespace-pre-wrap">
          {text}
        </div>
      )}
    </div>
  );
}

interface ToolPartLike {
  type: string;
  toolName?: string;
  toolCallId?: string;
  state?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

function ToolCallStep({ part }: { part: ToolPartLike }) {
  const [expanded, setExpanded] = useState(false);
  const rawName =
    part.toolName ||
    (part.type.startsWith("tool-") ? part.type.slice(5) : "tool");
  const label = TOOL_LABELS[rawName] || rawName;
  const isRunning =
    part.state === "input-streaming" || part.state === "input-available";
  const isError = part.state === "output-error";
  const isDone = part.state === "output-available";

  const argPreview = formatToolArgs(part.input);
  const outSummary = isDone ? summarizeToolOutput(rawName, part.output) : null;

  return (
    <div className="mb-2 rounded-lg border border-[rgba(23,22,20,0.09)] bg-white">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {isRunning ? (
            <Loader2
              className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1B49C8]"
              strokeWidth={1.5}
            />
          ) : (
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                isError ? "bg-[#DC2626]" : "bg-[#15803D]"
              }`}
            />
          )}
          <Wrench
            className="h-3.5 w-3.5 shrink-0 text-[#78716C]"
            strokeWidth={1.5}
          />
          <span className="font-medium text-[#171614]">{label}</span>
          {argPreview && (
            <span className="truncate font-mono text-[11px] text-[#78716C]">
              ({argPreview})
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {outSummary && (
            <span className="hidden font-mono text-[11px] tabular-nums text-[#57534E] sm:inline">
              {outSummary}
            </span>
          )}
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#78716C]" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#78716C]" strokeWidth={1.5} />
          )}
        </div>
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-[rgba(23,22,20,0.06)] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[11px] text-[#57534E]">
          {part.input !== undefined && (
            <div>
              <div className="mb-1 text-[#78716C]">Input</div>
              <pre className="overflow-x-auto whitespace-pre-wrap">
                {JSON.stringify(part.input, null, 2)}
              </pre>
            </div>
          )}
          {isDone && part.output !== undefined && (
            <div>
              <div className="mb-1 text-[#78716C]">Result</div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap">
                {JSON.stringify(part.output, null, 2)}
              </pre>
            </div>
          )}
          {isError && part.errorText && (
            <div className="text-[#DC2626]">{part.errorText}</div>
          )}
        </div>
      )}
    </div>
  );
}

function extractCitationsForMessage(
  msg: UIMessage,
  receipts: ReceiptRecord[],
  targetCurrency: string
): QaCitation[] {
  const idSet = new Set<string>();
  const mentionedIds: string[] = [];

  for (const part of msg.parts) {
    if (part.type === "text") {
      for (const m of part.text.matchAll(/\b(R-\d{2,})\b/g)) {
        mentionedIds.push(m[1]);
      }
    } else if (
      part.type.startsWith("tool-") ||
      part.type === "dynamic-tool"
    ) {
      const p = part as unknown as ToolPartLike;
      if (p.state === "output-available" && p.output && typeof p.output === "object") {
        const out = p.output as { receipts?: Array<{ id?: string }> };
        if (Array.isArray(out.receipts)) {
          for (const row of out.receipts) {
            if (row?.id) idSet.add(row.id);
          }
        }
      }
    }
  }

  const orderedIds =
    mentionedIds.length > 0
      ? Array.from(new Set(mentionedIds))
      : Array.from(idSet);

  return orderedIds
    .map((id) => receipts.find((r) => r.id === id))
    .filter((r): r is ReceiptRecord => Boolean(r))
    .map((r) => ({
      receiptId: r.id,
      merchant: r.merchant || r.fileName,
      date: r.date,
      amountText: r.fx
        ? formatMoney(r.fx.convertedTotal, targetCurrency)
        : r.total !== null
          ? formatMoney(r.total, r.currency)
          : "Missing",
    }));
}

function getMessagePlainText(msg: UIMessage): string {
  return msg.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

export function SpendingQaPanel({
  receipts,
  targetCurrency,
  members,
  onSelectReceipt,
  byokKey,
  isActive = true,
}: SpendingQaPanelProps) {
  const [input, setInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Keep latest context in a ref so the stable transport always sends fresh ledger state
  const contextRef = useRef({ receipts, targetCurrency, members, byokKey });
  useEffect(() => {
    contextRef.current = { receipts, targetCurrency, members, byokKey };
  }, [receipts, targetCurrency, members, byokKey]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/ask",
        headers: () => {
          const k = contextRef.current.byokKey.trim();
          const h: Record<string, string> = {};
          if (k) h["x-openrouter-key"] = k;
          return h;
        },
        body: () => ({
          targetCurrency: contextRef.current.targetCurrency,
          members: contextRef.current.members,
          receipts: contextRef.current.receipts.map((r) => ({
            ...r,
            previewDataUrl: "",
          })),
        }),
      }),
    []
  );

  const {
    messages,
    sendMessage,
    status,
    stop,
    regenerate,
    setMessages,
    error,
  } = useChat({ transport });

  const isStreaming = status === "submitted" || status === "streaming";
  const { scrollRef, contentRef, isAtBottom, scrollToBottom } =
    useStickToBottom({
      resize: "smooth",
      initial: "instant",
    });

  // Auto-resize composer textarea cleanly; guard scrollHeight > 0 so hidden tabs never collapse to 0px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !isActive) return;
    if (!input) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.max(44, Math.min(el.scrollHeight, 140))}px`;
    }
  }, [input, isActive]);

  const handleSubmitText = async (raw: string) => {
    const text = raw.trim();
    if (!text || isStreaming || receipts.length === 0) return;
    setInput("");
    setMentionOpen(false);
    await sendMessage({ text });
  };

  const handleInsertMention = (r: ReceiptRecord) => {
    const token = `${r.id} (${r.merchant || r.fileName})`;
    setInput((prev) => (prev ? `${prev.trimEnd()} ${token} ` : `Tell me about ${token}: `));
    setMentionOpen(false);
    textareaRef.current?.focus();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-[rgba(23,22,20,0.09)] bg-white shadow-[0_1px_2px_rgba(23,22,20,0.04)]">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[rgba(23,22,20,0.08)] px-4 py-3.5 sm:px-5">
        <div>
          <h3 className="text-[15px] font-medium text-[#171614]">
            Spending analyst
          </h3>
          <p className="mt-0.5 text-[12px] text-[#57534E]">
            Live streaming answers backed by deterministic ledger tools and receipt links
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            disabled={isStreaming}
            onClick={() => setMessages([])}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[rgba(23,22,20,0.1)] px-2.5 text-[12px] font-medium text-[#57534E] transition-colors duration-150 hover:bg-[#F6F5F2] hover:text-[#171614] disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Clear
          </button>
        )}
      </div>

      {/* Scrollable Conversation Area (use-stick-to-bottom) */}
      <div className="relative">
        <div
          ref={scrollRef}
          className="h-[380px] overflow-y-auto px-4 py-4 sm:h-[440px] sm:px-5"
        >
          <div ref={contentRef} className="space-y-4">
            {messages.length === 0 ? (
              <div className="flex flex-col items-start justify-center py-6">
                <p className="text-[14px] font-medium text-[#171614]">
                  {receipts.length === 0
                    ? "Load receipts first to start a conversation"
                    : `Ready to query ${receipts.length} receipt${receipts.length === 1 ? "" : "s"} in ${targetCurrency}`}
                </p>
                <p className="mt-1 max-w-md text-[13px] leading-5 text-[#57534E]">
                  {receipts.length === 0
                    ? "Upload receipts or load the 6 samples above, then ask about category totals, flags, FX rates, or cost splits"
                    : "Pick a question below or type your own. Every figure is computed by deterministic tools"}
                </p>

                <div className="mt-4 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isStreaming || receipts.length === 0}
                      onClick={() => handleSubmitText(q)}
                      className="rounded-lg border border-[rgba(23,22,20,0.1)] bg-[#FAF9F6] px-3.5 py-2.5 text-left text-[13px] leading-5 text-[#171614] transition-colors duration-150 hover:border-[#1B49C8]/40 hover:bg-[#1B49C8]/[0.04] disabled:opacity-45"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, msgIdx) => {
                const isUser = msg.role === "user";
                const isLastAssistant =
                  !isUser && msgIdx === messages.length - 1;
                const msgStreaming = isLastAssistant && isStreaming;
                const plainText = getMessagePlainText(msg);
                const citations = !isUser
                  ? extractCitationsForMessage(msg, receipts, targetCurrency)
                  : [];

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#171614] px-4 py-2.5 text-[13px] leading-6 text-white">
                        {plainText}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="space-y-1">
                    <div className="rounded-xl border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] p-4">
                      {/* Render reasoning, tool steps, and streamed markdown in order */}
                      {msg.parts.map((part, pIdx) => {
                        if (part.type === "reasoning") {
                          return (
                            <ReasoningBlock
                              key={`${msg.id}-r-${pIdx}`}
                              text={part.text}
                              isStreaming={part.state === "streaming"}
                            />
                          );
                        }

                        if (
                          part.type.startsWith("tool-") ||
                          part.type === "dynamic-tool"
                        ) {
                          return (
                            <ToolCallStep
                              key={`${msg.id}-t-${pIdx}`}
                              part={part as unknown as ToolPartLike}
                            />
                          );
                        }

                        if (part.type === "text" && part.text) {
                          return (
                            <div
                              key={`${msg.id}-txt-${pIdx}`}
                              className="text-[13px] leading-6 text-[#171614] [&_.sd-table-wrapper]:my-2 [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2.5 [&_strong]:font-semibold [&_table]:w-full [&_table]:text-[12px] [&_td]:border-b [&_td]:border-[rgba(23,22,20,0.08)] [&_td]:px-2 [&_td]:py-1.5 [&_th]:border-b [&_th]:border-[rgba(23,22,20,0.14)] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5"
                            >
                              <Streamdown
                                animated={{
                                  animation: "fadeIn",
                                  duration: 150,
                                  sep: "word",
                                }}
                                isAnimating={msgStreaming}
                                caret={msgStreaming ? "block" : undefined}
                              >
                                {part.text}
                              </Streamdown>
                            </div>
                          );
                        }

                        return null;
                      })}

                      {/* Initial waiting state before first token or tool arrives */}
                      {msgStreaming && msg.parts.length === 0 && (
                        <div className="flex items-center gap-2 text-[13px] text-[#57534E]">
                          <Loader2
                            className="h-4 w-4 animate-spin text-[#1B49C8]"
                            strokeWidth={1.5}
                          />
                          <span>Analyzing ledger…</span>
                        </div>
                      )}

                      {/* Clickable Source Receipt Citations */}
                      {!msgStreaming && citations.length > 0 && (
                        <div className="mt-3 border-t border-[rgba(23,22,20,0.08)] pt-3">
                          <div className="mb-2 text-[12px] text-[#57534E]">
                            Supporting receipts
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {citations.map((c) => (
                              <button
                                key={c.receiptId}
                                type="button"
                                onClick={() => onSelectReceipt(c.receiptId)}
                                className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-md border border-[rgba(23,22,20,0.12)] bg-white px-2.5 text-[12px] font-medium text-[#171614] transition-colors duration-150 hover:border-[#1B49C8] hover:text-[#1B49C8]"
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
                                <ArrowUpRight
                                  className="h-3.5 w-3.5 text-[#78716C]"
                                  strokeWidth={1.5}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Message Action Bar (Copy / Regenerate) */}
                    {!msgStreaming && plainText && (
                      <div className="flex items-center gap-1 pl-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, plainText)}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-[#78716C] transition-colors duration-150 hover:bg-[#F6F5F2] hover:text-[#171614]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.5} />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Copy
                            </>
                          )}
                        </button>

                        {isLastAssistant && (
                          <button
                            type="button"
                            onClick={() => regenerate()}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-[#78716C] transition-colors duration-150 hover:bg-[#F6F5F2] hover:text-[#171614]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Regenerate
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Submitted state before assistant message shell is mounted */}
            {status === "submitted" &&
              messages[messages.length - 1]?.role === "user" && (
                <div className="flex items-center gap-2 rounded-xl border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] px-4 py-3 text-[13px] text-[#57534E]">
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#1B49C8]"
                    strokeWidth={1.5}
                  />
                  <span>Thinking and checking ledger tools…</span>
                </div>
              )}

            {error && (
              <div className="rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#991B1B]">
                {error.message || "Could not complete request"}
              </div>
            )}
          </div>
        </div>

        {/* Floating Stick-to-Bottom Button */}
        {!isAtBottom && messages.length > 0 && (
          <button
            type="button"
            onClick={() => scrollToBottom()}
            aria-label="Scroll to latest message"
            className="absolute bottom-3 left-1/2 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-[rgba(23,22,20,0.14)] bg-white px-3 text-[12px] font-medium text-[#171614] shadow-[0_4px_12px_rgba(23,22,20,0.1)] transition-colors duration-150 hover:bg-[#F6F5F2]"
          >
            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
            Latest
          </button>
        )}
      </div>

      {/* Advanced Prompt Composer */}
      <div className="relative border-t border-[rgba(23,22,20,0.08)] p-3 sm:p-4">
        {/* @ Receipt Quick Mention Popover */}
        {mentionOpen && receipts.length > 0 && (
          <div className="absolute bottom-full left-3 right-3 z-20 mb-2 max-h-52 overflow-y-auto rounded-xl border border-[rgba(23,22,20,0.12)] bg-white p-1.5 shadow-[0_8px_24px_rgba(23,22,20,0.1)] sm:left-4 sm:right-auto sm:w-80">
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#78716C]">
              Reference a receipt
            </div>
            {receipts.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleInsertMention(r)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] transition-colors duration-150 hover:bg-[#F6F5F2]"
              >
                <span className="min-w-0 truncate">
                  <span className="font-mono font-medium text-[#1B49C8]">
                    {r.id}
                  </span>{" "}
                  <span className="text-[#171614]">
                    {r.merchant || r.fileName}
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular-nums text-[#57534E]">
                  {r.fx
                    ? formatMoney(r.fx.convertedTotal, targetCurrency)
                    : "—"}
                </span>
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitText(input);
          }}
          className="rounded-xl border border-[rgba(23,22,20,0.14)] bg-[#FAF9F6] transition-colors duration-150 focus-within:border-[#1B49C8] focus-within:bg-white"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmitText(input);
              }
            }}
            disabled={receipts.length === 0}
            placeholder={
              receipts.length === 0
                ? "Upload receipts first to ask questions"
                : "Ask about totals, categories, flags, or @reference a receipt…"
            }
            className="min-h-[44px] w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-[16px] leading-6 text-[#171614] placeholder:text-[#78716C] focus:outline-none disabled:cursor-not-allowed sm:text-[13px] sm:leading-5"
          />

          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={receipts.length === 0}
                onClick={() => setMentionOpen((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors duration-150 disabled:opacity-45 ${
                  mentionOpen
                    ? "bg-[#171614] text-white"
                    : "text-[#57534E] hover:bg-[#EFECE6] hover:text-[#171614]"
                }`}
                title="Insert a receipt reference"
              >
                <AtSign className="h-3.5 w-3.5" strokeWidth={1.5} />
                Receipt
              </button>

              <span className="hidden font-mono text-[11px] tabular-nums text-[#78716C] sm:inline">
                {receipts.filter((r) => !r.excluded).length} included ·{" "}
                {targetCurrency}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden text-[11px] text-[#78716C] md:inline">
                Enter to send · Shift+Enter for newline
              </span>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => stop()}
                  aria-label="Stop generating"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#171614] px-3 text-[12px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#2E2C28] active:scale-[0.98]"
                >
                  <Square className="h-3 w-3 fill-current" strokeWidth={1.5} />
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || receipts.length === 0}
                  aria-label="Send message"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1B49C8] text-white transition-[background-color,transform] duration-150 hover:bg-[#153BA3] active:scale-[0.98] disabled:bg-[#CFCBC3] disabled:text-white"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
