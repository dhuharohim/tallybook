"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  History,
  Search,
  UserCheck,
} from "lucide-react";
import {
  Badge,
  Input,
  Select,
  TallyCard,
} from "@/components/ui/primitives";
import { formatAuditTimestamp } from "@/lib/changelog";
import type { DocumentChangeAction, DocumentChangeLog } from "@/lib/types";

interface AuditLogPanelProps {
  logs: DocumentChangeLog[];
  activeUser: string;
  members: string[];
  existingReceiptIds: Set<string>;
  onChangeActiveUser: (name: string) => void;
  onSelectReceipt: (id: string) => void;
}

const ACTION_META: Record<
  DocumentChangeAction,
  {
    label: string;
    variant: "brand" | "success" | "warning" | "danger" | "neutral";
  }
> = {
  extracted: { label: "Extracted", variant: "brand" },
  edited: { label: "Edited", variant: "warning" },
  excluded: { label: "Excluded", variant: "neutral" },
  included: { label: "Included", variant: "success" },
  split_updated: { label: "Split updated", variant: "brand" },
  deleted: { label: "Deleted", variant: "danger" },
  fx_agreed: { label: "FX rate", variant: "warning" },
  policy_updated: { label: "Policy", variant: "neutral" },
};

export function AuditLogPanel({
  logs,
  activeUser,
  members,
  existingReceiptIds,
  onChangeActiveUser,
  onSelectReceipt,
}: AuditLogPanelProps) {
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [customActorDraft, setCustomActorDraft] = useState(activeUser);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== "all" && log.action !== actionFilter) return false;
      if (q) {
        const diffText = (log.changes ?? [])
          .map((c) => `${c.field} ${c.before} ${c.after}`)
          .join(" ");
        const hay =
          `${log.receiptId || ""} ${log.documentLabel} ${log.byUser} ${log.summary} ${diffText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, actionFilter, search]);

  return (
    <TallyCard variant="default" pattern="ledger-grid">
      {/* Top Reviewer Attribution Bar */}
      <div className="flex flex-col gap-3 border-b border-[rgba(20,19,17,0.08)] bg-[#FAF8F4]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#0D5C46]/20 bg-[#EBF6F2] text-[#0D5C46]">
            <History className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[13.5px] font-semibold text-[#141311]">
                Document change log
              </h3>
              <Badge variant="mono">{logs.length}</Badge>
            </div>
            <p className="text-[11.5px] text-[#524E48]">
              Timestamped audit trail of every extraction, field edit, exclusion, split, and deletion
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#524E48]">
            <UserCheck className="h-3.5 w-3.5 text-[#0D5C46]" strokeWidth={1.7} />
            Acting as
          </span>
          <div className="w-40">
            <Input
              type="text"
              value={customActorDraft}
              onChange={(e) => {
                setCustomActorDraft(e.target.value);
                if (e.target.value.trim()) {
                  onChangeActiveUser(e.target.value.trim());
                }
              }}
              onBlur={() => {
                const cleaned = customActorDraft.trim() || members[0] || "Alex";
                setCustomActorDraft(cleaned);
                onChangeActiveUser(cleaned);
              }}
              aria-label="Active reviewer name"
              placeholder="Reviewer name"
              className="h-8 text-[12px]"
            />
          </div>
          {members.length > 0 && (
            <div className="flex items-center gap-1">
              {members.slice(0, 4).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setCustomActorDraft(m);
                    onChangeActiveUser(m);
                  }}
                  className={`h-7 cursor-pointer rounded-md border px-2 text-[11px] font-medium transition-colors ${
                    activeUser === m
                      ? "border-[#0D5C46]/30 bg-[#EBF6F2] text-[#0D5C46]"
                      : "border-[rgba(20,19,17,0.1)] bg-white text-[#524E48] hover:text-[#141311]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2 border-b border-[rgba(20,19,17,0.08)] bg-white/85 px-4 py-2.5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by receipt ID, user, field, or detail..."
            leadingIcon={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
          />
        </div>
        <div className="w-full sm:w-44">
          <Select
            aria-label="Filter by action type"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="all">All actions</option>
            <option value="edited">Edited</option>
            <option value="extracted">Extracted</option>
            <option value="excluded">Excluded</option>
            <option value="included">Included</option>
            <option value="split_updated">Split updated</option>
            <option value="deleted">Deleted</option>
            <option value="fx_agreed">FX rate</option>
            <option value="policy_updated">Policy</option>
          </Select>
        </div>
      </div>

      {/* Chronological Event List */}
      {filtered.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-[13.5px] font-semibold text-[#141311]">
            {logs.length === 0
              ? "No document activity recorded yet"
              : "No log entries match this filter"}
          </p>
          <p className="mt-1 text-[12.5px] text-[#524E48]">
            Upload receipts or edit any document to record timestamped changes with user attribution.
          </p>
        </div>
      ) : (
        <div className="max-h-[520px] divide-y divide-[rgba(20,19,17,0.07)] overflow-y-auto bg-white/90">
          {filtered.map((log) => {
            const meta = ACTION_META[log.action] ?? {
              label: log.action,
              variant: "neutral" as const,
            };
            const canOpen = Boolean(
              log.receiptId && existingReceiptIds.has(log.receiptId)
            );

            return (
              <div
                key={log.id}
                className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-[#FAF8F4]/80 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={meta.variant} dot>
                      {meta.label}
                    </Badge>
                    {log.receiptId &&
                      (canOpen ? (
                        <button
                          type="button"
                          onClick={() => onSelectReceipt(log.receiptId!)}
                          className="cursor-pointer font-mono text-[11.5px] font-semibold text-[#0D5C46] hover:underline"
                        >
                          {log.receiptId}
                        </button>
                      ) : (
                        <span className="font-mono text-[11.5px] font-semibold text-[#7C766E] line-through">
                          {log.receiptId}
                        </span>
                      ))}
                    <span className="truncate text-[13px] font-medium text-[#141311]">
                      {log.documentLabel}
                    </span>
                  </div>

                  <p className="text-[12.5px] text-[#524E48]">{log.summary}</p>

                  {log.changes && log.changes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {log.changes.map((diff, idx) => (
                        <span
                          key={`${log.id}-d-${idx}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[rgba(20,19,17,0.09)] bg-[#FAF8F4] px-2 py-0.5 font-mono text-[11px] text-[#141311]"
                        >
                          <span className="font-sans font-medium text-[#524E48]">
                            {diff.field}:
                          </span>
                          <span className="text-[#7C766E] line-through">
                            {diff.before}
                          </span>
                          <ArrowRight className="h-2.5 w-2.5 text-[#0D5C46]" />
                          <span className="font-semibold text-[#0D5C46]">
                            {diff.after}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-row items-center justify-between gap-3 text-[11px] text-[#7C766E] sm:flex-col sm:items-end sm:justify-start sm:gap-1">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#F4F2EC] px-2 py-0.5 font-medium text-[#141311]">
                    {log.byUser}
                  </span>
                  <span
                    title={log.timestamp}
                    className="inline-flex items-center gap-1 font-mono tabular-nums"
                  >
                    <Clock className="h-3 w-3" strokeWidth={1.65} />
                    {formatAuditTimestamp(log.timestamp)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </TallyCard>
  );
}
