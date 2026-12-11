import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { convertReceiptAmount } from "@/lib/fx";

const FxBatchSchema = z.object({
  targetCurrency: z.string().min(3).max(3),
  items: z.array(
    z.object({
      id: z.string(),
      total: z.number().nullable(),
      tax: z.number().nullable(),
      from: z.string().nullable(),
      date: z.string().nullable(),
    })
  ),
});

export async function POST(req: NextRequest) {
  let body: z.infer<typeof FxBatchSchema>;
  try {
    body = FxBatchSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: "Invalid FX request", details: String(err) },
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
      } catch (err) {
        return [
          item.id,
          {
            fx: null,
            fxError:
              err instanceof Error ? err.message : "Exchange rate lookup failed",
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
