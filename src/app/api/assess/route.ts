import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SPHERE_KEYS } from "@/lib/spheres";
import { runScoring, AssureError } from "@/lib/scorer";
import { saveAssessment } from "@/lib/store";
import type { AssessInput } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

const schema = z.object({
  sliders: z.record(z.string(), z.number().int().min(1).max(10)),
  answers: z
    .array(
      z.object({
        dilemmaId: z.string().min(1),
        optionIndex: z.number().int().min(0).max(4),
      })
    )
    .length(8, "Ожидалось ровно 8 ответов на дилеммы"),
});

/** Финал: многоходовой скоринг (слайдеры → веса дилемм → LLM-разбор) */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Некорректный запрос" },
        { status: 400 }
      );
    }

    const sliders = parsed.data.sliders as AssessInput["sliders"];
    for (const key of SPHERE_KEYS) {
      if (typeof sliders[key] !== "number") {
        return NextResponse.json({ error: `Не хватает оценки сферы ${key}` }, { status: 400 });
      }
    }

    const input: AssessInput = { sliders, answers: parsed.data.answers };
    const report = await runScoring(input);
    const id = await saveAssessment(input, report);

    return NextResponse.json({ id, report: { ...report, id } });
  } catch (e) {
    if (e instanceof AssureError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("[assess]", e);
    return NextResponse.json({ error: "Скоринг не пройден" }, { status: 500 });
  }
}
