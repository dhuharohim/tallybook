import type { FxConversion } from "./types";

const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "IDR", "KRW", "VND", "CLP", "HUF"]);

export function isZeroDecimalCurrency(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase());
}

export function roundCurrency(amount: number, currency: string): number {
  const decimals = isZeroDecimalCurrency(currency) ? 0 : 2;
  const factor = Math.pow(10, decimals);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function formatMoney(amount: number | null, currency: string | null): string {
  if (amount === null || Number.isNaN(amount)) return "—";
  const code = (currency || "USD").toUpperCase();
  const decimals = isZeroDecimalCurrency(code) ? 0 : 2;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(decimals)}`;
  }
}

export function normalizeDateForFx(dateStr: string | null): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return today;
  }
  // Historical APIs cannot look up future dates or dates prior to 1999-01-04
  if (dateStr > today) return today;
  if (dateStr < "1999-01-04") return "1999-01-04";
  return dateStr;
}

interface CachedRate {
  rate: number;
  rateDate: string;
  source: "frankfurter" | "currency-api" | "same-currency";
}

const rateCache = new Map<string, CachedRate>();

export function clearFxCache(): void {
  rateCache.clear();
}

export async function fetchHistoricalRate(
  fromRaw: string,
  toRaw: string,
  requestedDateRaw: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<CachedRate> {
  const from = fromRaw.trim().toUpperCase();
  const to = toRaw.trim().toUpperCase();
  const requestedDate = normalizeDateForFx(requestedDateRaw);

  if (from === to) {
    return { rate: 1, rateDate: requestedDate, source: "same-currency" };
  }

  const cacheKey = `${requestedDate}:${from}:${to}`;
  const cached = rateCache.get(cacheKey);
  if (cached) return cached;

  // 1. Primary: Frankfurter (ECB historical rates, free, no key)
  try {
    const url = `https://api.frankfurter.dev/v1/${requestedDate}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;
    const res = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as { date?: string; rates?: Record<string, number> };
      const rate = data.rates?.[to];
      if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
        const result: CachedRate = {
          rate,
          rateDate: data.date || requestedDate,
          source: "frankfurter",
        };
        rateCache.set(cacheKey, result);
        return result;
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // 2. Fallback: fawazahmed0/currency-api on jsDelivr (supports 150+ currencies including VND, AED, PKR, NGN)
  const fromLower = from.toLowerCase();
  const toLower = to.toLowerCase();
  const candidateTags = [requestedDate, "latest"];

  for (const tag of candidateTags) {
    try {
      const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/${fromLower}.json`;
      const res = await fetchImpl(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const map = data[fromLower] as Record<string, number> | undefined;
        const rate = map?.[toLower];
        if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
          const result: CachedRate = {
            rate,
            rateDate: typeof data.date === "string" ? data.date : requestedDate,
            source: "currency-api",
          };
          rateCache.set(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Try next tag
    }
  }

  throw new Error(`Exchange rate unavailable for ${from} -> ${to} on ${requestedDate}`);
}

export async function convertReceiptAmount(params: {
  total: number;
  tax: number | null;
  from: string;
  to: string;
  date: string | null;
  fetchImpl?: typeof fetch;
}): Promise<FxConversion> {
  const requestedDate = normalizeDateForFx(params.date);
  const { rate, rateDate, source } = await fetchHistoricalRate(
    params.from,
    params.to,
    requestedDate,
    params.fetchImpl
  );

  const convertedTotal = roundCurrency(params.total * rate, params.to);
  const convertedTax =
    params.tax !== null ? roundCurrency(params.tax * rate, params.to) : null;

  return {
    from: params.from.toUpperCase(),
    to: params.to.toUpperCase(),
    rate,
    rateDate,
    requestedDate,
    convertedTotal,
    convertedTax,
    source,
  };
}
