import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SPHERE_KEYS } from "@/lib/spheres";
import { computeSelection, buildDilemmaSet, AssureError } from "@/lib/scorer";

export const runtime = "nodejs";

const schema = z.object({
  sliders: z.record(z.string(), z.number()),
});

/** Этап А завершён: бэкенд считает топ-2 сильные и топ-2 ямы и отдаёт 8 дилемм */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Некорректные данные слайдеров" }, { status: 400 });
    }
    const sliders = parsed.data.sliders;
    for (const key of SPHERE_KEYS) {
      const v = sliders[key];
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 10) {
        return NextResponse.json({ error: `Сфера ${key}: оценка должна быть целым числом 1-10` }, { status: 400 });
      }
    }

    const selection = computeSelection(sliders);
    const dilemmas = buildDilemmaSet(selection);

    return NextResponse.json({ selection, dilemmas });
  } catch (e) {
    if (e instanceof AssureError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Внутренняя ошибка" }, { status: 500 });
  }
}
