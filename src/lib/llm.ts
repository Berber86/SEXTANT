import type { SphereKey } from "./spheres";
import { SPHERE_MAP } from "./spheres";
import type { SphereResult } from "./types";
import type { Selection } from "./scorer";

/**
 * Третий ход: разбор досье Вторым пилотом на LLM (OpenAI GPT-4o-mini).
 * Работает только если задан OPENAI_API_KEY. Любая сетевая ошибка или
 * отсутствие ключа ⇒ null, и скоринг честно падает на эвристику.
 */
export async function llmVerdict(
  active: SphereResult[],
  _selection: Selection
): Promise<Map<SphereKey, string> | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const dossier = active.map((r) => ({
    sphere: SPHERE_MAP[r.sphere].label,
    declared: r.declared,
    slider: r.base,
    dilemma_weights: r.dilemmas.map((d) => ({ q: d.text, a: d.chosenText, w: d.w })),
    corrected: r.adjusted,
  }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Ты — Второй пилот бортовой системы SEXTANT. По досье из слайдеров и весов дилемм дай краткий вердикт по каждой сфере: 1-2 предложения, деловой русский, без морализаторства, без списков. Верни JSON вида {\"verdicts\": {\"SPHERE_KEY\": \"текст\"}}, где ключи — ровно те, что есть в досье.",
          },
          { role: "user", content: JSON.stringify(dossier) },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content);
    const map = new Map<SphereKey, string>();
    for (const r of active) {
      const v = parsed?.verdicts?.[r.sphere];
      if (typeof v === "string" && v.trim()) map.set(r.sphere, v.trim());
    }
    return map.size > 0 ? map : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
