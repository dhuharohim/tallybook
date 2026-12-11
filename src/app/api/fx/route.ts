import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { convertReceiptAmount } from "@/lib/fx";
import { checkRateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

const ISO_RE = /^[A-Za-z]{3}$/;

const FxBatchSchema = z.object({
  targetCurrency: z.string().regex(ISO_RE),
  items: z
    .array(
      z.object({
        id: z.string().max(40),
        total: z.number().finite().nullable(),
        tax: z.number().finite().nullable(),
        from: z.string().regex(ISO_RE).nullable(),
        date: z.string().max(20).nullable(),
      })
    )
    .max(50),
});

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local";
  const rl = checkRateLimit(`fx:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit reached. Retry in ${rl.resetInSec}s.` },
      { status: 429 }
    );
  }

  let body: z.infer<typeof FxBatchSchema>;
  try {
    body = FxBatchSchema.parse(await req.json());
  } catch {
    return NextResponse.json(
      { error: "Invalid exchange-rate request payload." },
      { status: 400 }
    );
  }

  const target = body.targetCurrency.toUpperCase();
  const entries = await Promise.all(
    body.items.map(async (item) => {
      if (item.total === null || !item.from) {
        return [item.id, { fx: null, fxError: null }] as const;
      }
      try {
        const fx = await convertReceiptAmount({
          total: item.total,
          tax: item.tax,
          from: item.from,
          to: target,
          date: item.date,
        });
        return [item.id, { fx, fxError: null }] as const;
      } catch {
        return [
          item.id,
          {
            fx: null,
            fxError: `Exchange rate unavailable for ${item.from.toUpperCase()} to ${target}.`,
          },
        ] as const;
      }
    })
  );

  return NextResponse.json({
    targetCurrency: target,
    results: Object.fromEntries(entries),
  });
}
