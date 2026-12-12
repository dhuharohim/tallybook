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
  Maximize2,
  Minimize2,
  RefreshCw,
  Square,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { Badge, Button, ConfirmModal, TallyMark } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/fx";
import type { QaCitation, ReceiptRecord } from "@/lib/types";

interface SpendingQaPanelProps {
  receipts: ReceiptRecord[];
  targetCurrency: string;
  members: string[];
  onSelectReceipt: (id: string) => void;
  isActive: boolean;
  resetKey?: number;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onClose?: () => void;
  onStreamingChange?: (streaming: boolean) => void;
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
  if (entries.length === 0) return "all included";
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(", ");
}

function summarizeToolOutput(toolName: string, output: unknown): string {
  if (!output || typeof output !== "object") return "Done";
  const obj = output as Record<string, unknown>;
  if (toolName === "query_receipts" && typeof obj.count === "number") {
    const cur =
      typeof obj.targetCurrency === "string" ? obj.targetCurrency : "USD";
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
    const cur =
      typeof obj.targetCurrency === "string" ? obj.targetCurrency : "USD";
    const total =
      typeof obj.totalConverted === "number"
        ? formatMoney(obj.totalConverted, cur)
        : "";
    return `${obj.includedCount} included${total ? ` · ${total}` : ""}`;
  }
  if (toolName === "get_split_settlement" && Array.isArray(obj.transfers)) {
    return `${obj.transfers.length} transfer${obj.transfers.length === 1 ? "" : "s"}`;
  }
  return "Done";
}

function AnalysisSummary({
  toolParts,
  isStreaming,
  hasText,
}: {
  toolParts: ToolPartLike[];
  isStreaming: boolean;
  hasText: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [elapsed, setElapsed] = useState(1);
  const startRef = useRef<number>(Date.now());

  const isWaitingForAnswer = isStreaming && !hasText;

  useEffect(() => {
    if (!isWaitingForAnswer) return;
    startRef.current = Date.now();
    setElapsed(1);
    const id = setInterval(() => {
      setElapsed(
        Math.max(1, Math.round((Date.now() - startRef.current) / 1000))
      );
    }, 500);
    return () => clearInterval(id);
  }, [isWaitingForAnswer]);

  const runningTool = toolParts.find(
    (p) => p.state === "input-streaming" || p.state === "input-available"
  );

  if (toolParts.length === 0) {
    if (!isWaitingForAnswer) return null;
    return (
      <div className="mb-2 flex items-center gap-2 text-[12px] text-[#57534E]">
        <Loader2
          className="h-3.5 w-3.5 animate-spin text-[#0D5C46]"
          strokeWidth={1.75}
        />
        <span>Analyzing ledger ({elapsed}s)…</span>
      </div>
    );
  }

  const primary = toolParts[0];
  const primaryName =
    primary.toolName ||
    (primary.type.startsWith("tool-") ? primary.type.slice(5) : "tool");
  const primaryLabel = TOOL_LABELS[primaryName] || primaryName;
  const primarySummary =
    primary.state === "output-available"
      ? summarizeToolOutput(primaryName, primary.output)
      : null;

  const runningName = runningTool
    ? TOOL_LABELS[
        runningTool.toolName ||
          (runningTool.type.startsWith("tool-")
            ? runningTool.type.slice(5)
            : "tool")
      ] || "ledger lookup"
    : null;

  const headline = runningName
    ? `Checking ${runningName.toLowerCase()}…`
    : toolParts.length === 1
      ? `${primaryLabel}${primarySummary ? ` · ${primarySummary}` : ""}`
      : `Checked ${toolParts.length} ledger lookups`;

  const hasError = toolParts.some((p) => p.state === "output-error");

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[rgba(23,22,20,0.08)] bg-white px-3 py-2 text-left text-[12px] text-[#57534E] transition-colors duration-150 hover:text-[#171614]"
      >
        <span className="flex min-w-0 items-center gap-2">
          {runningTool || isWaitingForAnswer ? (
            <Loader2
              className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0D5C46]"
              strokeWidth={1.75}
            />
          ) : (
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                hasError ? "bg-[#C82829]" : "bg-[#117A4B]"
              }`}
            />
          )}
          <span className="truncate font-medium text-[#171614]">
            {headline}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[#78716C]">
          <span>{open ? "Hide" : "Details"}</span>
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
        </span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1.5">
          {toolParts.map((part, idx) => (
            <ToolCallStep key={part.toolCallId || `tool-${idx}`} part={part} />
          ))}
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
              className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0D5C46]"
              strokeWidth={1.75}
            />
          ) : (
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                isError ? "bg-[#C82829]" : "bg-[#117A4B]"
              }`}
            />
          )}
          <Wrench
            className="h-3.5 w-3.5 shrink-0 text-[#78716C]"
            strokeWidth={1.5}
          />
          <span className="shrink-0 font-medium text-[#171614]">{label}</span>
          {argPreview && (
            <span className="truncate font-mono text-[11px] text-[#78716C]">
              ({argPreview})
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {outSummary && (
            <span className="font-mono text-[11px] tabular-nums text-[#57534E]">
              {outSummary}
            </span>
          )}
          {expanded ? (
            <ChevronDown
              className="h-3.5 w-3.5 text-[#78716C]"
              strokeWidth={1.5}
            />
          ) : (
            <ChevronRight
              className="h-3.5 w-3.5 text-[#78716C]"
              strokeWidth={1.5}
            />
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
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap">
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

// Match ASCII hyphen AND Unicode non-breaking/en/em/minus hyphens (e.g. R‑01, R–02)
const RECEIPT_ID_RE = /\bR[\u2010-\u2015\u2212-](\d{2,})\b/g;

function extractCitationsForMessage(
  msg: UIMessage,
  receipts: ReceiptRecord[],
  targetCurrency: string
): QaCitation[] {
  const idSet = new Set<string>();
  const mentionedIds: string[] = [];

  for (const part of msg.parts) {
    if (part.type === "text") {
      for (const m of part.text.matchAll(RECEIPT_ID_RE)) {
        mentionedIds.push(`R-${m[1]}`);
      }
    } else if (part.type.startsWith("tool-") || part.type === "dynamic-tool") {
      const p = part as unknown as ToolPartLike;
      if (
        p.state === "output-available" &&
        p.output &&
        typeof p.output === "object"
      ) {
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
      amountText:
        r.fx && r.fx.to.toUpperCase() === targetCurrency.toUpperCase()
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
  isActive,
  resetKey = 0,
  isExpanded = false,
  onToggleExpand,
  onClose,
  onStreamingChange,
}: SpendingQaPanelProps) {
  const [input, setInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mentionContainerRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contextRef = useRef({ receipts, targetCurrency, members });
  useEffect(() => {
    contextRef.current = { receipts, targetCurrency, members };
  }, [receipts, targetCurrency, members]);

  // Project lean receipt payload (including lineItems) and bound message history so long chats never HTTP 400
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/ask",
        prepareSendMessagesRequest: ({ messages, body, headers }) => ({
          headers,
          body: {
            ...body,
            messages: messages.slice(-30),
            targetCurrency: contextRef.current.targetCurrency,
            members: contextRef.current.members,
            receipts: contextRef.current.receipts.slice(0, 120).map((r) => ({
              id: r.id,
              fileName: r.fileName,
              merchant: r.merchant,
              date: r.date,
              category: r.category,
              total: r.total,
              tax: r.tax,
              currency: r.currency,
              excluded: r.excluded,
              paidBy: r.paidBy,
              splitAmong: r.splitAmong,
              lineItems: r.lineItems.slice(0, 20),
              fx: r.fx,
              flags: r.flags,
            })),
          },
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

  useEffect(() => {
    if (resetKey === 0) return;
    stop();
    setMessages([]);
    setInput("");
    setMentionOpen(false);
  }, [resetKey, stop, setMessages]);

  const isStreaming = status === "submitted" || status === "streaming";

  useEffect(() => {
    onStreamingChange?.(isStreaming);
  }, [isStreaming, onStreamingChange]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const { scrollRef, contentRef, isAtBottom, scrollToBottom } =
    useStickToBottom({
      resize: "smooth",
      initial: "instant",
    });

  // Safe auto-resize: only measure when drawer is visible so scrollHeight is never 0
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !isActive) return;
    if (!input) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.max(44, Math.min(el.scrollHeight, 132))}px`;
    }
  }, [input, isActive]);

  const handleSubmitText = async (raw: string) => {
    const text = raw.trim();
    if (!text || isStreaming || receipts.length === 0) return;
    setInput("");
    setMentionOpen(false);
    try {
      await sendMessage({ text });
    } catch {
      // Restore draft if send fails before streaming begins
      setInput(text);
    }
  };

  useEffect(() => {
    if (!mentionOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (!mentionContainerRef.current?.contains(e.target as Node)) {
        setMentionOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setMentionOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [mentionOpen]);

  const mentionQuery = useMemo(() => {
    const m = input.match(/(?:^|\s)@([^\s]*)$/);
    return m ? m[1].toLowerCase() : "";
  }, [input]);

  const filteredMentionReceipts = useMemo(() => {
    if (!mentionQuery) return receipts;
    return receipts.filter((r) =>
      `${r.id} ${r.merchant || ""} ${r.fileName} ${r.category || ""}`
        .toLowerCase()
        .includes(mentionQuery)
    );
  }, [receipts, mentionQuery]);

  const handleInputChange = (val: string) => {
    setInput(val);
    if (/(?:^|\s)@[^\s]*$/.test(val) && receipts.length > 0) {
      setMentionOpen(true);
    } else if (mentionOpen && !val.includes("@")) {
      setMentionOpen(false);
    }
  };

  const handleInsertMention = (r: ReceiptRecord) => {
    const token = `${r.id} (${r.merchant || r.fileName})`;
    setInput((prev) => {
      const stripped = prev.replace(/(^|\s)@[^\s]*$/, "$1").trimEnd();
      return stripped ? `${stripped} ${token} ` : `Tell me about ${token}: `;
    });
    setMentionOpen(false);
    textareaRef.current?.focus();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Drawer Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4] px-3.5 py-3 sm:px-4 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <TallyMark className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h2 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[#141311]">
                Tally AI<span className="hidden sm:inline"> Analyst</span>
              </h2>
              <Badge variant="brand" className="shrink-0">
                <span className="sm:hidden">Verified</span>
                <span className="hidden sm:inline">Tool-verified</span>
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#524E48]">
              Deterministic ledger lookups linked to receipts
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={isStreaming}
              onClick={() => setConfirmClearOpen(true)}
              aria-label="Clear chat history"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          )}
          {onToggleExpand && (
            <span className="hidden lg:inline-flex">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onToggleExpand}
                aria-label={isExpanded ? "Restore chat size" : "Expand chat"}
                className="h-8 w-8"
              >
                {isExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                )}
              </Button>
            </span>
          )}
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close spending analyst"
              className="h-8 w-8"
            >
              <X className="h-4 w-4" strokeWidth={1.65} />
            </Button>
          )}
        </div>
      </div>

      {/* Fluid Scrollable Conversation Area */}
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="h-full overflow-y-auto px-4 py-4">
          <div ref={contentRef} className="space-y-4">
            {messages.length === 0 ? (
              <div className="py-4">
                <p className="text-[14px] font-medium text-[#171614]">
                  {receipts.length === 0
                    ? "Load receipts first to ask questions"
                    : `Ask about ${receipts.length} receipt${receipts.length === 1 ? "" : "s"} in ${targetCurrency}`}
                </p>
                <p className="mt-1 text-[13px] leading-5 text-[#57534E]">
                  {receipts.length === 0
                    ? "Upload receipts or click Load 25 samples, then ask about totals, flags, FX rates, or cost splits"
                    : "Click any citation chip in an answer to inspect that receipt"}
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={isStreaming || receipts.length === 0}
                      onClick={() => handleSubmitText(q)}
                      className="cursor-pointer rounded-xl border border-[rgba(20,19,17,0.1)] bg-[#FAF8F4] px-3.5 py-2.5 text-left text-[13px] leading-5 text-[#141311] transition-colors duration-150 hover:border-[#0D5C46]/40 hover:bg-[#EBF6F2]/60 disabled:cursor-not-allowed disabled:opacity-45"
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
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#171614] px-3.5 py-2.5 text-[13px] leading-6 text-white">
                        {plainText}
                      </div>
                    </div>
                  );
                }

                const toolParts = msg.parts.filter(
                  (p) => p.type.startsWith("tool-") || p.type === "dynamic-tool"
                ) as unknown as ToolPartLike[];
                const textParts = msg.parts.filter(
                  (p): p is { type: "text"; text: string } =>
                    p.type === "text" && Boolean(p.text)
                );

                return (
                  <div key={msg.id} className="space-y-1">
                    <div className="rounded-xl border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] p-3.5">
                      <AnalysisSummary
                        toolParts={toolParts}
                        isStreaming={msgStreaming}
                        hasText={textParts.length > 0}
                      />

                      {textParts.map((part, pIdx) => (
                        <div
                          key={`${msg.id}-txt-${pIdx}`}
                          className="overflow-x-auto text-[13px] leading-6 text-[#171614] [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2.5 [&_strong]:font-semibold [&_table]:my-2 [&_table]:w-full [&_table]:text-[12px] [&_td]:border-b [&_td]:border-[rgba(23,22,20,0.08)] [&_td]:px-2 [&_td]:py-1.5 [&_th]:border-b [&_th]:border-[rgba(23,22,20,0.14)] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5"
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
                      ))}

                      {!msgStreaming && citations.length > 0 && (
                        <div className="mt-3 border-t border-[rgba(23,22,20,0.08)] pt-3">
                          <div className="mb-2 text-[12px] text-[#57534E]">
                            Supporting receipts
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {citations.map((c) => (
                              <button
                                key={c.receiptId}
                                type="button"
                                onClick={() => onSelectReceipt(c.receiptId)}
                                className="inline-flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-[rgba(20,19,17,0.12)] bg-white px-2.5 text-[12px] font-medium text-[#141311] shadow-[0_1px_1px_rgba(20,19,17,0.03)] transition-colors duration-150 hover:border-[#0D5C46] hover:bg-[#EBF6F2]/50 hover:text-[#0D5C46]"
                              >
                                <span className="shrink-0 font-mono font-semibold text-[#0D5C46]">
                                  {c.receiptId}
                                </span>
                                <span className="min-w-0 truncate">
                                  {c.merchant}
                                </span>
                                <span className="shrink-0 font-mono tabular-nums text-[#57534E]">
                                  {c.amountText}
                                </span>
                                <ArrowUpRight
                                  className="h-3.5 w-3.5 shrink-0 text-[#78716C]"
                                  strokeWidth={1.5}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {!msgStreaming && plainText && (
                      <div className="flex items-center gap-1 pl-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, plainText)}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-[#78716C] transition-colors duration-150 hover:bg-[#F6F5F2] hover:text-[#171614]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check
                                className="h-3.5 w-3.5 text-[#15803D]"
                                strokeWidth={1.5}
                              />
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
                            <RefreshCw
                              className="h-3.5 w-3.5"
                              strokeWidth={1.5}
                            />
                            Regenerate
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {status === "submitted" &&
              messages[messages.length - 1]?.role === "user" && (
                <div className="flex items-center gap-2 rounded-xl border border-[rgba(23,22,20,0.08)] bg-[#FAF9F6] px-4 py-3 text-[13px] text-[#57534E]">
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#0D5C46]"
                    strokeWidth={1.75}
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

      {/* Advanced Composer (safe-area padded on mobile) */}
      <div
        ref={mentionContainerRef}
        className="relative shrink-0 border-t border-[rgba(23,22,20,0.08)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        {mentionOpen && receipts.length > 0 && (
          <div className="absolute bottom-full left-3 right-3 z-20 mb-2 max-h-48 overflow-y-auto rounded-xl border border-[rgba(23,22,20,0.12)] bg-white p-1.5 shadow-[0_8px_24px_rgba(23,22,20,0.12)]">
            <div className="px-2.5 py-1 text-[11px] font-medium text-[#78716C]">
              Insert receipt reference
            </div>
            {filteredMentionReceipts.length === 0 ? (
              <div className="px-2.5 py-3 text-center text-[12px] text-[#78716C]">
                No matching receipts
              </div>
            ) : (
              filteredMentionReceipts.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleInsertMention(r)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] transition-colors duration-150 hover:bg-[#F6F5F2]"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono font-semibold text-[#0D5C46]">
                      {r.id}
                    </span>{" "}
                    <span className="text-[#171614]">
                      {r.merchant || r.fileName}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[#57534E]">
                    {r.fx &&
                    r.fx.to.toUpperCase() === targetCurrency.toUpperCase()
                      ? formatMoney(r.fx.convertedTotal, targetCurrency)
                      : "—"}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitText(input);
          }}
          className="rounded-xl border border-[rgba(20,19,17,0.14)] bg-[#FAF8F4] shadow-[0_1px_2px_rgba(20,19,17,0.03)] transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-[#0D5C46] focus-within:bg-white focus-within:ring-[3px] focus-within:ring-[#0D5C46]/12"
        >
          <textarea
            ref={textareaRef}
            rows={2}
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmitText(input);
              }
            }}
            disabled={receipts.length === 0}
            placeholder={
              receipts.length === 0
                ? "Upload receipts first to ask questions"
                : "Ask about spending, flags, or @receipt..."
            }
            className="block min-h-[52px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1.5 text-[15px] leading-5 text-[#171614] placeholder:text-[#78716C] focus:outline-none disabled:cursor-not-allowed sm:min-h-[46px] sm:text-[13px] sm:leading-5"
          />

          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={receipts.length === 0}
                onClick={() => setMentionOpen((v) => !v)}
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-[12px] font-medium transition-colors duration-150 disabled:opacity-45 ${
                  mentionOpen
                    ? "bg-[#171614] text-white"
                    : "text-[#57534E] hover:bg-[#EFECE6] hover:text-[#171614]"
                }`}
              >
                <AtSign className="h-3.5 w-3.5" strokeWidth={1.5} />
                Receipt
              </button>

              <span className="rounded-md bg-[rgba(20,19,17,0.05)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#524E48]">
                {receipts.filter((r) => !r.excluded).length} rec · {targetCurrency}
              </span>
            </div>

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
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-[#0D5C46] text-white shadow-[0_1px_2px_rgba(13,92,70,0.22)] transition-[background-color,transform] duration-150 hover:bg-[#084736] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#CFCBC3] disabled:text-white disabled:shadow-none"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </form>
      </div>

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear conversation?"
        description="This removes all messages from the current Tally AI chat session."
        confirmLabel="Clear chat"
        onConfirm={() => setMessages([])}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
