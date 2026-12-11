import { roundCurrency } from "./fx";
import type {
  MemberBalance,
  ReceiptRecord,
  SettlementTransfer,
  SplitSummary,
} from "./types";

export function computeSplitSettlement(
  receipts: ReceiptRecord[],
  members: string[],
  targetCurrency: string
): SplitSummary {
  const cleanedMembers = Array.from(
    new Set(members.map((m) => m.trim()).filter(Boolean))
  );

  if (cleanedMembers.length === 0) {
    return {
      currency: targetCurrency,
      totalShared: 0,
      balances: [],
      transfers: [],
    };
  }

  const paidMap = new Map<string, number>();
  const shareMap = new Map<string, number>();
  for (const m of cleanedMembers) {
    paidMap.set(m, 0);
    shareMap.set(m, 0);
  }

  let totalShared = 0;

  for (const r of receipts) {
    if (r.excluded || !r.fx) continue;
    const amount = r.fx.convertedTotal;
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const payer = cleanedMembers.includes(r.paidBy)
      ? r.paidBy
      : cleanedMembers[0];
    const participants =
      r.splitAmong.length > 0
        ? r.splitAmong.filter((p) => cleanedMembers.includes(p))
        : cleanedMembers;
    const effectiveParticipants =
      participants.length > 0 ? participants : cleanedMembers;

    totalShared += amount;
    paidMap.set(payer, (paidMap.get(payer) ?? 0) + amount);

    const perPerson = amount / effectiveParticipants.length;
    for (const p of effectiveParticipants) {
      shareMap.set(p, (shareMap.get(p) ?? 0) + perPerson);
    }
  }

  const balances: MemberBalance[] = cleanedMembers.map((member) => {
    const paid = roundCurrency(paidMap.get(member) ?? 0, targetCurrency);
    const share = roundCurrency(shareMap.get(member) ?? 0, targetCurrency);
    const net = roundCurrency(paid - share, targetCurrency);
    return { member, paid, share, net };
  });

  // Greedy minimum-transfers algorithm
  const debtors = balances
    .filter((b) => b.net < -0.005)
    .map((b) => ({ member: b.member, remaining: -b.net }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => b.net > 0.005)
    .map((b) => ({ member: b.member, remaining: b.net }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transferAmt = roundCurrency(
      Math.min(d.remaining, c.remaining),
      targetCurrency
    );
    if (transferAmt > 0) {
      transfers.push({
        from: d.member,
        to: c.member,
        amount: transferAmt,
      });
    }
    d.remaining -= transferAmt;
    c.remaining -= transferAmt;
    if (d.remaining <= 0.005) i++;
    if (c.remaining <= 0.005) j++;
  }

  return {
    currency: targetCurrency,
    totalShared: roundCurrency(totalShared, targetCurrency),
    balances,
    transfers,
  };
}
