import type { FxConversion } from "./types";

const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "IDR", "KRW", "VND", "CLP", "HUF"]);
const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

export function isZeroDecimalCurrency(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase());
}

export function roundCurrency(amount: number, currency: string): number {
  const decimals = isZeroDecimalCurrency(currency) ? 0 : 2;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(amount * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Formats an FX rate with adaptive precision so small rates (e.g. IDR -> USD ~0.000061)
 * never collapse to 0.0001, while normal rates stay compact.
 */
export function formatFxRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return "—";
  if (rate < 0.001) return rate.toFixed(6);
  if (rate < 0.1) return rate.toFixed(5);
  if (rate >= 100) return rate.toFixed(2);
  return rate.toFixed(4);
}

/**
 * Converts a user-entered FX rate (either direct `1 FROM = x TO` or reversed `1 TO = x FROM`)
 * into a full-precision forward multiplier (`1 FROM = forward TO`) with zero premature rounding.
 */
export function resolveForwardFxRate(
  enteredRate: number,
  isReversed: boolean
): number | null {
  if (!Number.isFinite(enteredRate) || enteredRate <= 0) return null;
  return isReversed ? 1 / enteredRate : enteredRate;
}

export function invertFxRate(rate: number): number | null {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return 1 / rate;
}

export function formatMoney(amount: number | null, currency: string | null): string {
  if (amount === null || Number.isNaN(amount)) return "—";
  const code = (currency || "USD").toUpperCase();
  const decimals = isZeroDecimalCurrency(code) ? 0 : 2;
  const safe = Object.is(amount, -0) ? 0 : amount;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(safe);
  } catch {
    return `${code} ${safe.toFixed(decimals)}`;
  }
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeDateForFx(dateStr: string | null): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!dateStr || !isValidIsoDate(dateStr)) {
    return today;
  }
  if (dateStr > today) return today;
  if (dateStr < "1999-01-04") return "1999-01-04";
  return dateStr;
}

interface CachedRate {
  rate: number;
  rateDate: string;
  source: "frankfurter" | "currency-api" | "same-currency";
  isLatestFallback?: boolean;
}

const MAX_CACHE_SIZE = 500;
const rateCache = new Map<string, CachedRate>();
const pendingLookups = new Map<string, Promise<CachedRate>>();

function setCache(key: string, value: CachedRate) {
  if (rateCache.size >= MAX_CACHE_SIZE) {
    const oldest = rateCache.keys().next().value;
    if (oldest) rateCache.delete(oldest);
  }
  rateCache.set(key, value);
}

export function clearFxCache(): void {
  rateCache.clear();
  pendingLookups.clear();
}

export async function fetchHistoricalRate(
  fromRaw: string,
  toRaw: string,
  requestedDateRaw: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<CachedRate> {
  const from = fromRaw.trim().toUpperCase();
  const to = toRaw.trim().toUpperCase();

  if (!ISO_CURRENCY_RE.test(from) || !ISO_CURRENCY_RE.test(to)) {
    throw new Error(`Invalid currency code: ${fromRaw} -> ${toRaw}`);
  }

  const requestedDate = normalizeDateForFx(requestedDateRaw);
  if (from === to) {
    return { rate: 1, rateDate: requestedDate, source: "same-currency" };
  }

  const cacheKey = `${requestedDate}:${from}:${to}`;
  const cached = rateCache.get(cacheKey);
  if (cached) return cached;

  const inFlight = pendingLookups.get(cacheKey);
  if (inFlight && fetchImpl === fetch) return inFlight;

  const lookupPromise = (async (): Promise<CachedRate> => {
    // 1. Primary: Frankfurter (ECB historical rates, free, no key)
    try {
      const url = `https://api.frankfurter.dev/v1/${requestedDate}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;
      const res = await fetchImpl(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          date?: string;
          rates?: Record<string, number>;
        };
        const rate = data.rates?.[to];
        if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
          const result: CachedRate = {
            rate,
            rateDate: data.date || requestedDate,
            source: "frankfurter",
          };
          setCache(cacheKey, result);
          return result;
        }
      }
    } catch {
      // Fall through to secondary provider
    }

    // 2. Fallback: fawazahmed0/currency-api on jsDelivr (150+ currencies)
    const fromLower = from.toLowerCase();
    const toLower = to.toLowerCase();

    for (const tag of [requestedDate, "latest"] as const) {
      try {
        const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${encodeURIComponent(tag)}/v1/currencies/${encodeURIComponent(fromLower)}.json`;
        const res = await fetchImpl(url, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(7000),
        });
        if (res.ok) {
          const data = (await res.json()) as Record<string, unknown>;
          const map = data[fromLower] as Record<string, number> | undefined;
          const rate = map?.[toLower];
          if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
            const isLatestFallback = tag === "latest";
            const result: CachedRate = {
              rate,
              rateDate: typeof data.date === "string" ? data.date : requestedDate,
              source: "currency-api",
              isLatestFallback,
            };
            // Only cache true historical rates under requestedDate
            if (!isLatestFallback) {
              setCache(cacheKey, result);
            }
            return result;
          }
        }
      } catch {
        // Try next tag
      }
    }

    throw new Error(
      `Exchange rate unavailable for ${from} to ${to} on ${requestedDate}`
    );
  })();

  if (fetchImpl === fetch) {
    pendingLookups.set(cacheKey, lookupPromise);
  }
  try {
    return await lookupPromise;
  } finally {
    if (fetchImpl === fetch) {
      pendingLookups.delete(cacheKey);
    }
  }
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
  const { rate, rateDate, source, isLatestFallback } =
    await fetchHistoricalRate(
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
    isLatestFallback,
  };
}
