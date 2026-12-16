"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, Radar, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { SPHERES, SPHERE_MAP, type SphereKey, type Polarity } from "@/lib/spheres";
import { SphereIcon } from "@/components/sphere-icon";
import { cn } from "@/lib/utils";

type Phase = "A" | "B" | "RUN";

interface DilemmaDto {
  sphere: SphereKey;
  polarity: Polarity;
  dilemmaId: string;
  text: string;
  options: { text: string }[];
}

interface AnswerDto {
  dilemmaId: string;
  optionIndex: number;
}

const OPTION_LETTERS = ["А", "Б", "В", "Г", "Д"];

const PASSES = [
  "PASS 1 · сбор досье: слайдеры 1-10",
  "PASS 2 · веса дилемм: коррекция до десятых",
  "PASS 3 · Второй пилот: разбор иллюзий",
];

export default function OnboardingPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("A");
  const [sliders, setSliders] = useState<Record<string, number>>(
    Object.fromEntries(SPHERES.map((s) => [s.key, 5]))
  );
  const [dilemmas, setDilemmas] = useState<DilemmaDto[]>([]);
  const [answers, setAnswers] = useState<AnswerDto[]>([]);
  const [cursor, setCursor] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [passIdx, setPassIdx] = useState(0);

  const filled = useMemo(() => SPHERES.every((s) => typeof sliders[s.key] === "number"), [sliders]);

  async function startStageB() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/selection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sliders }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ошибка");
      setDilemmas(data.dilemmas);
      setAnswers([]);
      setCursor(0);
      setPhase("B");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function answer(optionIndex: number) {
    const current = dilemmas[cursor];
    // собираем финальный список локально: setState асинхронен, а последний
    // ответ должен уйти в /api/assess сразу же
    const next = [
      ...answers.filter((a) => a.dilemmaId !== current.dilemmaId),
      { dilemmaId: current.dilemmaId, optionIndex },
    ];
    setAnswers(next);
    if (cursor + 1 < dilemmas.length) {
      setCursor(cursor + 1);
    } else {
      void runScoring(next);
    }
  }

  async function runScoring(finalAnswers: AnswerDto[] = answers) {
    setPhase("RUN");
    setError(null);
    setPassIdx(0);
    const timer = setInterval(() => setPassIdx((i) => Math.min(i + 1, PASSES.length - 1)), 1400);
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sliders, answers: finalAnswers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Скоринг не пройден");
      clearInterval(timer);
      setPassIdx(PASSES.length - 1);
      try {
        localStorage.setItem("sextant:report", JSON.stringify(data.report));
        localStorage.setItem("sextant:reportId", data.id);
      } catch {
        /* приватный режим — отчёт уедет по ссылке */
      }
      setTimeout(() => router.push(`/dashboard?id=${data.id}`), 500);
    } catch (e) {
      clearInterval(timer);
      setError((e as Error).message);
      setPhase("B");
    }
  }

  /* ─────────────────────────── ЭТАП А ─────────────────────────── */
  if (phase === "A") {
    return (
      <OnboardingShell step="ЭТАП А · ЭКСПРЕСС-СРЕЗ" title="Оцени честно своё текущее ощущение по каждой теме" subtitle="12 слайдеров, от 1 до 10. Без «надо бы» — только как есть прямо сейчас.">
        <div className="grid gap-3 lg:grid-cols-2">
          {SPHERES.map((s, i) => (
            <Card key={s.key} className="bg-card/70 backdrop-blur">
              <CardContent className="flex items-center gap-4 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border bg-secondary">
                  <SphereIcon name={s.icon} className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="truncate text-sm font-medium">
                      <span className="mr-2 font-mono text-[10px] text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                      {s.label}
                    </div>
                    <span className="font-mono text-sm font-bold tabular-nums text-accent">{sliders[s.key]}</span>
                  </div>
                  <p className="mb-2 truncate text-xs text-muted-foreground">{s.desc}</p>
                  <Slider
                    value={[sliders[s.key]]}
                    min={1}
                    max={10}
                    step={1}
                    onValueChange={([v]) => setSliders((prev) => ({ ...prev, [s.key]: v }))}
                    aria-label={`Оценка сферы ${s.label}`}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

        <div className="sticky bottom-0 mt-6 flex items-center justify-between gap-4 border-t bg-background/90 py-4 backdrop-blur">
          <p className="font-mono text-xs text-muted-foreground">
            {filled ? "СРЕЗ ЗАПИСАН · СИСТЕМА ВЫЧИСЛИТ ТОП-2 СИЛЬНЫЕ И ТОП-2 ЯМЫ" : "ЗАПОЛНИ ВСЕ 12 ПОЛЕЙ"}
          </p>
          <Button size="lg" onClick={startStageB} disabled={!filled || loading}>
            {loading ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            Допрос Батискафа
          </Button>
        </div>
      </OnboardingShell>
    );
  }

  /* ─────────────────────────── ЭТАП Б ─────────────────────────── */
  if (phase === "B" && dilemmas.length > 0) {
    const current = dilemmas[cursor];
    const meta = SPHERE_MAP[current.sphere];
    const isStrength = current.polarity === "high";
    const progress = Math.round(((cursor + (answers.length > cursor ? 1 : 0)) / dilemmas.length) * 100);

    return (
      <OnboardingShell
        step={`ЭТАП Б · ДОПРОС БАТИСКАФА · ${cursor + 1}/8`}
        title="Дилемма без правильного ответа"
        subtitle="Выбери вариант, который ближе к тому, что ты бы реально сделал(а). Вес ответа поправит твою самооценку."
      >
        <div className="mx-auto max-w-3xl">
          <div className="mb-5 flex items-center gap-3">
            <Badge variant={isStrength ? "cyan" : "amber"} className="font-mono text-[10px] tracking-widest">
              {isStrength ? "ЗАЯВЛЕННАЯ СИЛА" : "ЗАЯВЛЕННАЯ ЯМА"}
            </Badge>
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <SphereIcon name={meta.icon} className="h-4 w-4" />
              {meta.label}
            </div>
            <div className="ml-auto font-mono text-xs text-muted-foreground">
              {answers.length}/{dilemmas.length} ОТВЕТОВ
            </div>
          </div>
          <Progress value={progress} className="mb-6" />

          <Card className="animate-fade-up bg-card/80 backdrop-blur">
            <CardContent className="p-6 sm:p-8">
              <div className="mb-4 flex items-center gap-2 font-mono text-[11px] tracking-widest text-accent">
                <ShieldAlert className="h-3.5 w-3.5" /> ВОПРОС {String(cursor + 1).padStart(2, "0")}
              </div>
              <p className="mb-6 text-lg font-medium leading-relaxed sm:text-xl">{current.text}</p>
              <div className="grid gap-2.5">
                {current.options.map((opt, idx) => (
                  <button
                    key={idx}
                    onClick={() => answer(idx)}
                    className="group flex w-full items-center gap-3 rounded-md border bg-secondary/40 px-4 py-3 text-left text-sm transition-all hover:border-primary/60 hover:bg-primary/10 hover:shadow-[0_0_24px_hsl(var(--primary)/0.15)] focus-visible:outline-none focus-visible:ring-1 ring-ring"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border font-mono text-xs text-muted-foreground transition-colors group-hover:border-primary/60 group-hover:text-primary">
                      {OPTION_LETTERS[idx]}
                    </span>
                    <span className="leading-snug">{opt.text}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

          <div className="mt-5 flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={() => {
                if (cursor > 0) setCursor(cursor - 1);
                else setPhase("A");
              }}
            >
              <ArrowLeft /> Назад
            </Button>
            <p className="font-mono text-[11px] text-muted-foreground">ВЫБОР ДЕЛАЕТСЯ КЛИКОМ · ПРАВИЛЬНЫХ НЕТ</p>
          </div>
        </div>
      </OnboardingShell>
    );
  }

  /* ─────────────────────────── СКОРИНГ ─────────────────────────── */
  return (
    <OnboardingShell step="МНОГОХОДОВЫЙ СКОРИНГ" title="Второй пилот сверяет досье" subtitle="Слайдеры против дилемм. Считаем иллюзии и скрытые опоры.">
      <div className="mx-auto max-w-md space-y-4">
        {PASSES.map((p, i) => (
          <div
            key={p}
            className={cn(
              "flex items-center gap-3 rounded-md border px-4 py-3 font-mono text-xs transition-all",
              i < passIdx && "border-primary/40 bg-primary/10 text-primary",
              i === passIdx && "border-accent/50 bg-accent/10 text-accent shadow-[0_0_24px_hsl(var(--accent)/0.15)]",
              i > passIdx && "opacity-40"
            )}
          >
            {i < passIdx ? <Sparkles className="h-4 w-4" /> : i === passIdx ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
            {p}
          </div>
        ))}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </OnboardingShell>
  );
}

function OnboardingShell({
  step,
  title,
  subtitle,
  children,
}: {
  step: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-0 hud-grid" />
      <div className="relative mx-auto max-w-5xl px-6 py-10">
        <header className="mb-8 flex items-center justify-between font-mono text-xs tracking-[0.25em] text-primary">
          <span>SEXTANT // COLD START</span>
          <span className="text-muted-foreground">{step}</span>
        </header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mb-8 mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">{subtitle}</p>
        <Separator className="mb-6" />
        {children}
      </div>
    </main>
  );
}
