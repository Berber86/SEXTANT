/* E2E-проверка Стадии 1: экспресс-срез → допрос → скоринг → чтение отчёта */
const BASE = process.env.BASE ?? "http://localhost:3000";

const sliders = {
  BODY: 7, MONEY: 8, INFO: 3, HOME: 6, JOY: 4, ROUTINE: 7,
  RELATIONS: 5, SEX_CRISIS: 6, PURPOSE: 8, CAREER: 4, TRIBE: 5, SOLITUDE: 6,
};

let failed = 0;
function check(name, cond, extra = "") {
  if (cond) console.log(`  ✓ ${name}`);
  else { failed++; console.log(`  ✗ ${name} ${extra}`); }
}

async function main() {
  // 1. страницы
  for (const p of ["/", "/onboarding", "/dashboard"]) {
    const r = await fetch(BASE + p);
    check(`GET ${p} → 200`, r.status === 200, `got ${r.status}`);
  }

  // 2. Этап А: подсчёт выборки + выдача 8 дилемм
  const selRes = await fetch(`${BASE}/api/selection`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sliders }),
  });
  check("POST /api/selection → 200", selRes.status === 200);
  const sel = await selRes.json();
  console.log("  selection:", JSON.stringify(sel.selection));
  check("топ-2 сильные = MONEY, PURPOSE",
    JSON.stringify(sel.selection.strengths) === JSON.stringify(["MONEY", "PURPOSE"]));
  check("топ-2 ямы = INFO, JOY",
    JSON.stringify(sel.selection.bottlenecks) === JSON.stringify(["INFO", "JOY"]));
  check("выдано ровно 8 дилемм", sel.dilemmas.length === 8, `got ${sel.dilemmas.length}`);
  check("у каждой дилеммы 5 вариантов", sel.dilemmas.every((d) => d.options.length === 5));
  check("по 2 дилеммы на сферу", new Set(sel.dilemmas.map((d) => d.sphere)).size === 4 &&
    sel.dilemmas.every((d) => sel.dilemmas.filter((x) => x.sphere === d.sphere).length === 2));

  const byId = Object.fromEntries(sel.dilemmas.map((d) => [d.dilemmaId, d]));

  // 3. валидация: неполный набор ответов
  const badRes = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sliders, answers: sel.dilemmas.slice(0, 7).map((d) => ({ dilemmaId: d.dilemmaId, optionIndex: 0 })) }),
  });
  check("7 ответов → 400", badRes.status === 400);

  // чужая дилемма → 400
  const wrongRes = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sliders,
      answers: sel.dilemmas.map((d, i) => ({ dilemmaId: i === 0 ? "BODY-high-1" : d.dilemmaId, optionIndex: 0 })),
    }),
  });
  check("чужая дилемма → 400", wrongRes.status === 400);

  // 4. реальный скоринг
  const picks = {
    "MONEY-high-1": 4,     // w -1.3 (иллюзия)
    "MONEY-high-2": 2,     // w -0.9
    "PURPOSE-high-1": 2,   // w -1.1
    "PURPOSE-high-2": 0,   // w +0.5
    "INFO-bottleneck-1": 0,  // w +1.2 (опора)
    "INFO-bottleneck-2": 0,  // w +1.0
    "JOY-bottleneck-1": 0,   // w +1.3
    "JOY-bottleneck-2": 1,   // w -0.3
  };
  const answers = sel.dilemmas.map((d) => ({ dilemmaId: d.dilemmaId, optionIndex: picks[d.dilemmaId] ?? 0 }));
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/assess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sliders, answers }),
  });
  check("POST /api/assess → 200", res.status === 200, `got ${res.status}`);
  const body = await res.json();
  const R = body.report;
  console.log(`  scoring took ${Date.now() - t0}ms, id=${body.id}`);

  check("4 активные сферы", R.spheres.length === 4);
  check("8 locked сфер", R.locked.length === 8 && R.locked.every((l) => l.status === "locked"));
  check("все 12 сфер покрыты",
    new Set([...R.spheres.map((s) => s.sphere), ...R.locked.map((l) => l.sphere)]).size === 12);

  const money = R.spheres.find((s) => s.sphere === "MONEY");
  check("MONEY: слайдер 8 → скорр. 5.8 (дельта -2.2)",
    money.base === 8 && money.adjusted === 5.8 && money.delta === -2.2,
    JSON.stringify({ base: money.base, delta: money.delta, adjusted: money.adjusted }));
  check("MONEY: иллюзия вскрыта", money.finding === "illusion");
  check("MONEY: score100 = 58, статус yellow", money.score100 === 58 && money.status === "yellow");

  const purpose = R.spheres.find((s) => s.sphere === "PURPOSE");
  check("PURPOSE: 8 → 7.4 (дельта -0.6)", purpose.adjusted === 7.4 && purpose.delta === -0.6);
  check("PURPOSE: зелёный >70", purpose.score100 === 74 && purpose.status === "green");

  const info = R.spheres.find((s) => s.sphere === "INFO");
  check("INFO: скрытая опора, 3 → 5.2", info.finding === "anchor" && info.adjusted === 5.2);

  const joy = R.spheres.find((s) => s.sphere === "JOY");
  check("JOY: опора, 4 → 5.0", joy.finding === "anchor" && joy.adjusted === 5.0);

  check("коррекция в десятых (float целый до 0.1)",
    R.spheres.every((s) => Math.abs(s.adjusted * 10 - Math.round(s.adjusted * 10)) < 1e-9));

  check("индекс достоверности 0-100", R.spheres.every((s) => s.confidence >= 0 && s.confidence <= 100));
  check("фрикшн 0-100", R.spheres.every((s) => s.friction >= 0 && s.friction <= 100));
  check("вердикты заполнены", R.spheres.every((s) => (s.verdict ?? "").length > 20));
  check("иллюзии в сводке", R.summary.illusions.length === 2, JSON.stringify(R.summary.illusions));
  check("опоры в сводке", R.summary.supports.length === 2, JSON.stringify(R.summary.supports));
  check("«Очная ставка с эго» заполнена", R.summary.egoStakes.length > 80);
  check("engine = heuristic (без OPENAI_API_KEY)", R.summary.engine === "heuristic");

  // 5. чтение сохранённого отчёта
  const getRes = await fetch(`${BASE}/api/report/${body.id}`);
  check("GET /api/report/:id → 200", getRes.status === 200);
  const stored = await getRes.json();
  check("отчёт восстановился из БД", stored.report?.summary?.egoStakes === R.summary.egoStakes);

  const miss = await fetch(`${BASE}/api/report/does-not-exist`);
  check("GET несуществующего → 404", miss.status === 404);

  console.log(failed === 0 ? "\nALL CHECKS PASSED" : `\n${failed} CHECKS FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
