import { getCurrencyDecimals, getMatchingFx, roundCurrency } from "./fx";
import type {
  MemberBalance,
  ReceiptRecord,
  SettlementTransfer,
  SplitSummary,
} from "./types";

/**
 * Computes member balances and minimum settlement transfers in exact minor units
 * (cents / yen / fils) using largest-remainder allocation so sum(shares) === totalShared
 * and sum(net) === 0 with zero penny-drift.
 */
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

  const decimals = getCurrencyDecimals(targetCurrency);
  const unitFactor = Math.pow(10, decimals);
  const toMinor = (val: number) =>
    Math.round((val + Number.EPSILON * Math.sign(val)) * unitFactor);
  const fromMinor = (units: number) => roundCurrency(units / unitFactor, targetCurrency);

  const paidUnits = new Map<string, number>();
  const shareUnits = new Map<string, number>();
  for (const m of cleanedMembers) {
    paidUnits.set(m, 0);
    shareUnits.set(m, 0);
  }

  let totalUnits = 0;

  for (const r of receipts) {
    if (r.excluded) continue;
    const validFx = getMatchingFx(r, targetCurrency);
    if (!validFx) continue;
    const amount = validFx.convertedTotal;
    if (!Number.isFinite(amount) || amount === 0) continue;

    const amountUnits = toMinor(amount);
    if (amountUnits === 0) continue;

    const trimmedPayer = (r.paidBy || "").trim();
    const payer = cleanedMembers.includes(trimmedPayer)
      ? trimmedPayer
      : cleanedMembers[0];

    const trimmedSplit = Array.from(
      new Set(
        (r.splitAmong || [])
          .map((p) => p.trim())
          .filter((p) => cleanedMembers.includes(p))
      )
    );
    const effectiveParticipants =
      trimmedSplit.length > 0 ? trimmedSplit : cleanedMembers;

    totalUnits += amountUnits;
    paidUnits.set(payer, (paidUnits.get(payer) ?? 0) + amountUnits);

    // Exact integer division with deterministic remainder distribution (preserves zero-sum)
    const count = effectiveParticipants.length;
    const sign = amountUnits < 0 ? -1 : 1;
    const absUnits = Math.abs(amountUnits);
    const base = Math.floor(absUnits / count);
    const rem = absUnits % count;

    for (let idx = 0; idx < count; idx++) {
      const p = effectiveParticipants[idx];
      const alloc = sign * (base + (idx < rem ? 1 : 0));
      shareUnits.set(p, (shareUnits.get(p) ?? 0) + alloc);
    }
  }

  const balances: MemberBalance[] = cleanedMembers.map((member) => {
    const pUnits = paidUnits.get(member) ?? 0;
    const sUnits = shareUnits.get(member) ?? 0;
    const nUnits = pUnits - sUnits;
    return {
      member,
      paid: fromMinor(pUnits),
      share: fromMinor(sUnits),
      net: fromMinor(nUnits),
    };
  });

  // Greedy minimum-transfers algorithm in exact minor units
  const debtors = cleanedMembers
    .map((m) => ({
      member: m,
      remaining: (shareUnits.get(m) ?? 0) - (paidUnits.get(m) ?? 0),
    }))
    .filter((d) => d.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = cleanedMembers
    .map((m) => ({
      member: m,
      remaining: (paidUnits.get(m) ?? 0) - (shareUnits.get(m) ?? 0),
    }))
    .filter((c) => c.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transferUnits = Math.min(d.remaining, c.remaining);
    if (transferUnits > 0) {
      transfers.push({
        from: d.member,
        to: c.member,
        amount: fromMinor(transferUnits),
      });
    }
    d.remaining -= transferUnits;
    c.remaining -= transferUnits;
    if (d.remaining <= 0) i++;
    if (c.remaining <= 0) j++;
  }

  return {
    currency: targetCurrency,
    totalShared: fromMinor(totalUnits),
    balances,
    transfers,
  };
}
