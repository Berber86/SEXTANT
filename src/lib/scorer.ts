import { SPHERES, SPHERE_MAP, statusFromScore, type SphereKey, type Polarity } from "./spheres";
import { DILEMMA_BANK } from "./dilemmas";
import type {
  AssessInput,
  AnswerInput,
  DilemmaResult,
  Report,
  ReportSummary,
  SphereResult,
  LockedNodeState,
} from "./types";
import { llmVerdict } from "./llm";

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export interface Selection {
  strengths: SphereKey[];
  bottlenecks: SphereKey[];
}

/** Этап А: топ-2 максимальных и топ-2 минимальных балла (первая заявка выигрывает тай-брейк) */
export function computeSelection(sliders: Record<string, number>): Selection {
  const entries = SPHERES.map((s) => ({ key: s.key, v: sliders[s.key] ?? 5 }));
  const byDesc = [...entries].sort((a, b) => b.v - a.v || SPHERES.findIndex((s) => s.key === a.key) - SPHERES.findIndex((s) => s.key === b.key));
  const byAsc = [...entries].sort((a, b) => a.v - b.v || SPHERES.findIndex((s) => s.key === a.key) - SPHERES.findIndex((s) => s.key === b.key));
  return {
    strengths: byDesc.slice(0, 2).map((e) => e.key),
    bottlenecks: byAsc.slice(0, 2).map((e) => e.key),
  };
}

/** Этап Б: ожидаемые 8 дилемм (2 на сферу) из банка по полярности оценки */
export function buildDilemmaSet(selection: Selection) {
  const set: {
    sphere: SphereKey;
    polarity: Polarity;
    dilemmaId: string;
    text: string;
    options: { text: string }[];
  }[] = [];
  const push = (sphere: SphereKey, polarity: Polarity, dm: (typeof DILEMMA_BANK)[SphereKey]["high"][number]) =>
    set.push({
      sphere,
      polarity,
      dilemmaId: dm.id,
      text: dm.text,
      // клиент получает только тексты — веса остаются на сервере
      options: dm.options.map((o) => ({ text: o.text })),
    });
  for (const s of selection.strengths) for (const dm of DILEMMA_BANK[s].high) push(s, "high", dm);
  for (const b of selection.bottlenecks) for (const dm of DILEMMA_BANK[b].bottleneck) push(b, "bottleneck", dm);
  return set;
}

export class AssureError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Валидация ответов: ровно 8, без дублей, все из ожидаемого набора */
export function validateAnswers(selection: Selection, answers: AnswerInput[]): Map<string, number> {
  const expected = buildDilemmaSet(selection);
  const expectedIds = new Set(expected.map((e) => e.dilemmaId));
  const map = new Map<string, number>();
  for (const a of answers) {
    if (!expectedIds.has(a.dilemmaId)) {
      throw new AssureError(`Дилемма «${a.dilemmaId}» не входит в допрос для этой комбинации сфер`);
    }
    if (map.has(a.dilemmaId)) throw new AssureError(`Дилемма «${a.dilemmaId}» отвечена дважды`);
    if (!Number.isInteger(a.optionIndex) || a.optionIndex < 0 || a.optionIndex > 4) {
      throw new AssureError("Вариант ответа вне диапазона 0-4");
    }
    map.set(a.dilemmaId, a.optionIndex);
  }
  if (map.size !== 8) throw new AssureError(`Ожидалось 8 ответов на дилеммы, получено ${map.size}`);
  return map;
}

function buildSphereResult(
  sphere: SphereKey,
  polarity: Polarity,
  base: number,
  answers: AnswerInput[]
): SphereResult {
  const dilemmas = DILEMMA_BANK[sphere][polarity];
  const results: DilemmaResult[] = [];
  let delta = 0;

  for (const dm of dilemmas) {
    const a = answers.find((x) => x.dilemmaId === dm.id)!;
    const opt = dm.options[a.optionIndex];
    delta += opt.w;
    results.push({
      dilemmaId: dm.id,
      text: dm.text,
      chosenIndex: a.optionIndex,
      chosenText: opt.text,
      w: opt.w,
      ...(opt.tag ? { tag: opt.tag } : {}),
    });
  }

  delta = round1(delta);
  const adjusted = round1(clamp(base + delta, 1, 10));
  const score100 = Math.round(adjusted * 10);
  const status = statusFromScore(score100);

  // Фрикшн: разрыв между «как я себя оценил» и «что показали дилеммы» + противоречие между ответами
  const shift = Math.abs(delta);
  const inconsistency = Math.abs(results[0].w - results[1].w) / 4; // 0..1
  const friction = Math.round(100 * clamp(0.6 * Math.min(1, shift / 2.5) + 0.4 * inconsistency, 0, 1));

  // Индекс достоверности: согласованность ответов + устойчивость самооценки
  const consistency = 1 - inconsistency;
  const conviction = 1 - Math.min(1, shift / 3);
  const confidence = Math.round(100 * clamp(0.6 * consistency + 0.4 * conviction, 0, 1));

  const declared: "strength" | "bottleneck" = polarity === "high" ? "strength" : "bottleneck";
  let finding: SphereResult["finding"];
  if (polarity === "high") finding = delta <= -0.5 ? "illusion" : "confirmed-strength";
  else finding = delta >= 0.5 ? "anchor" : "confirmed-bottleneck";

  return {
    sphere,
    polarity,
    declared,
    base: round1(base),
    delta,
    adjusted,
    score100,
    status,
    friction,
    confidence,
    finding,
    verdict: "", // заполняется на третьем ходу (LLM или эвристика)
    dilemmas: results,
  };
}

/** Третий ход: эвристический «Второй пилот», если LLM недоступна */
function heuristicVerdict(r: SphereResult): string {
  const name = SPHERE_MAP[r.sphere].label;
  const deltaStr = `${r.delta > 0 ? "+" : ""}${r.delta.toFixed(1)}`;
  if (r.finding === "illusion") {
    return `Иллюзия вскрыта: в сфере «${name}» вы поставили ${r.base.toFixed(1)}, но дилеммы показали ${r.adjusted.toFixed(1)} (${deltaStr}). Заявленная сила держалась на самообмане.`;
  }
  if (r.finding === "confirmed-strength") {
    return `Сила «${name}» подтверждена: слайдер ${r.base.toFixed(1)}, скорректированный ${r.adjusted.toFixed(1)} (${deltaStr}). Эго говорит правду.`;
  }
  if (r.finding === "anchor") {
    return `Скрытая точка опоры: в сфере «${name}» вы поставили ${r.base.toFixed(1)}, но выбор в дилеммах поднял до ${r.adjusted.toFixed(1)} (${deltaStr}). Яма мельче, чем кажется.`;
  }
  return `Яма подтверждена: «${name}» ${r.base.toFixed(1)} → ${r.adjusted.toFixed(1)} (${deltaStr}). Ресурс пока не найден.`;
}

function heuristicSummary(active: SphereResult[], selection: Selection, engine: ReportSummary["engine"]): ReportSummary {
  const illusions = active.filter((r) => r.finding === "illusion").map((r) => `${SPHERE_MAP[r.sphere].label}: ${r.base.toFixed(1)} → ${r.adjusted.toFixed(1)}`);
  const supports = active.filter((r) => r.finding === "anchor").map((r) => `${SPHERE_MAP[r.sphere].label}: ${r.base.toFixed(1)} → ${r.adjusted.toFixed(1)}`);

  const avgDeclared = Math.round((active.reduce((s, r) => s + r.base * 10, 0) / active.length));
  const avgAdjusted = Math.round(active.reduce((s, r) => s + r.score100, 0) / active.length);

  const parts: string[] = [];
  parts.push(
    `Очная ставка с эго: заявленные сильные — ${selection.strengths.map((k) => SPHERE_MAP[k].label).join(", ")}; заявленные ямы — ${selection.bottlenecks.map((k) => SPHERE_MAP[k].label).join(", ")}.`
  );
  if (illusions.length) parts.push(`Вскрыто иллюзий в «сильных»: ${illusions.length} (${illusions.join("; ")}).`);
  else parts.push("Иллюзий в заявленных силах не найдено — самооценка выдержала допрос.");
  if (supports.length) parts.push(`Найдено скрытых точек опоры в «слабых»: ${supports.length} (${supports.join("; ")}).`);
  else parts.push("Скрытых опор в ямах не найдено — депрессия подтверждается данными.");
  parts.push(`Средний балл активных сфер: ${avgDeclared} → ${avgAdjusted} из 100.`);

  return {
    egoStakes: parts.join(" "),
    illusions,
    supports,
    avgDeclared,
    avgAdjusted,
    engine,
  };
}

/** Многоходовой скоринг: Pass1 слайдеры → Pass2 веса дилемм → Pass3 LLM-разбор */
export async function runScoring(input: AssessInput): Promise<Report> {
  const selection = computeSelection(input.sliders);
  validateAnswers(selection, input.answers); // сервер не доверяет клиенту: ровно 8 своих дилемм

  const active: SphereResult[] = [];
  for (const s of selection.strengths) {
    active.push(buildSphereResult(s, "high", input.sliders[s], input.answers));
  }
  for (const b of selection.bottlenecks) {
    active.push(buildSphereResult(b, "bottleneck", input.sliders[b], input.answers));
  }

  // Pass 3: LLM (если задан OPENAI_API_KEY) с гарантированным fallback на эвристику
  let engine: ReportSummary["engine"] = "heuristic";
  const verdicts = await llmVerdict(active, selection);
  if (verdicts) {
    engine = "llm";
    for (const r of active) {
      const v = verdicts.get(r.sphere);
      if (v) r.verdict = v;
    }
  }
  for (const r of active) if (!r.verdict) r.verdict = heuristicVerdict(r);

  const summary = heuristicSummary(active, selection, engine);

  const locked: LockedNodeState[] = SPHERES.filter(
    (s) => !selection.strengths.includes(s.key) && !selection.bottlenecks.includes(s.key)
  ).map((s) => ({ sphere: s.key, status: "locked" as const, score100: null }));

  return {
    id: "",
    createdAt: new Date().toISOString(),
    selection,
    spheres: active,
    locked,
    summary,
  };
}
