interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 1000;
const buckets = new Map<string, Bucket>();

function pruneExpired(now: number) {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [k, v] of buckets) {
    if (now >= v.resetAt) buckets.delete(k);
  }
  // If still full, evict oldest non-saturated bucket first so blocked IPs cannot be evicted by spoof bursts
  if (buckets.size >= MAX_BUCKETS) {
    let victim: string | undefined;
    for (const [k, v] of buckets) {
      if (v.count < 20) {
        victim = k;
        break;
      }
    }
    const keyToDelete = victim ?? buckets.keys().next().value;
    if (keyToDelete) buckets.delete(keyToDelete);
  }
}

export function getClientIp(req: Request): string {
  // On Vercel, trust ONLY platform-managed x-vercel-forwarded-for (cannot be spoofed by clients)
  if (process.env.VERCEL === "1") {
    const vercelIp = req.headers
      .get("x-vercel-forwarded-for")
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .pop();
    return vercelIp || "vercel-unknown";
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  // Use rightmost hop of XFF (proxy-appended) rather than client-spoofable leftmost entry
  const xffParts = req.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return xffParts?.[xffParts.length - 1] || "local";
}

export function checkRateLimit(
  key: string,
  maxRequests = 40,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetInSec: number } {
  const now = Date.now();
  pruneExpired(now);

  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: maxRequests - 1,
      resetInSec: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetInSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: maxRequests - existing.count,
    resetInSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
