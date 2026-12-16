import Link from "next/link";
import { Compass, Radar, ShieldAlert, Split } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const stages = [
  {
    icon: Radar,
    title: "Экспресс-срез",
    text: "12 слайдеров за 60 секунд. Честно — и система узнаёт, где вы себя обманываете.",
  },
  {
    icon: ShieldAlert,
    title: "Допрос Батискафа",
    text: "8 дилемм без правильного ответа по 4 вскрытым сферам. Каждый выбор имеет вес.",
  },
  {
    icon: Split,
    title: "Dual-View",
    text: "Слева — граф 12 сфер: 4 горят, 8 в тумане войны. Справа — бортовой журнал Второго пилота.",
  },
];

export default function HomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 hud-grid" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-primary/10 blur-[140px]" />

      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-6 py-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono text-sm tracking-[0.3em] text-primary">
            <Compass className="h-4 w-4" /> SEXTANT
          </div>
          <Badge variant="outline" className="font-mono text-[10px] tracking-widest text-muted-foreground">
            STAGE 1 · COLD START
          </Badge>
        </header>

        <section className="flex flex-1 flex-col justify-center py-14">
          <Badge variant="amber" className="mb-5 w-fit font-mono text-[10px] tracking-[0.25em]">
            БОРТОВАЯ ОПЕРАЦИОННАЯ СИСТЕМА · АУДИТ И КАЛИБРОВКА ЖИЗНИ
          </Badge>
          <h1 className="max-w-3xl text-4xl font-bold leading-[1.08] tracking-tight sm:text-6xl">
            Ловушка самооценки{" "}
            <span className="text-glow-cyan text-primary">обнаружена</span>.
            <br />
            Пора снять показания с эго.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            Вы думаете, что знаете, где у вас всё хорошо. SEXTANT сверяет ваши слайдеры
            с тем, как вы на самом деле поступаете в дилеммах, — и выводит поправку
            в десятых долей балла.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Button size="lg" asChild>
              <Link href="/onboarding">Начать холодный старт →</Link>
            </Button>
            <p className="font-mono text-xs text-muted-foreground">
              12 сфер · 4 открыто · 8 в тумане войны
            </p>
          </div>

          <div className="mt-16 grid gap-4 sm:grid-cols-3">
            {stages.map((s) => (
              <div key={s.title} className="rounded-lg border bg-card/70 p-5 backdrop-blur">
                <s.icon className="mb-3 h-5 w-5 text-accent" />
                <h3 className="mb-1.5 font-semibold">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="flex items-center justify-between border-t pt-6 font-mono text-[11px] text-muted-foreground">
          <span>SEXTANT // v0.1 // STAGE 1</span>
          <span>ENG: MULTI-PASS SCORER · SELF-DECEPTION VALIDATION</span>
        </footer>
      </div>
    </main>
  );
}
