import { NextRequest, NextResponse } from "next/server";
import { getAssessment } from "@/lib/store";

export const runtime = "nodejs";

/** Забрать сохранённый отчёт (для восстановления Dual-View после перезагрузки) */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const record = await getAssessment(id);
    if (!record) {
      return NextResponse.json({ error: "Отчёт не найден" }, { status: 404 });
    }
    return NextResponse.json(record);
  } catch (e) {
    console.error("[report]", e);
    return NextResponse.json({ error: "Ошибка чтения" }, { status: 500 });
  }
}
