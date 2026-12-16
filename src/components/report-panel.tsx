"use client";

import { useState } from "react";
import { AlertTriangle, BadgeCheck, ChevronDown, Gauge, RefreshCw, Sparkles, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { SPHERE_MAP, STATUS_META } from "@/lib/spheres";
import { SphereIcon } from "@/components/sphere-icon";
import type { Report, SphereResult } from "@/lib/types";
import { cn } from "@/lib/utils";

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border bg-secondary/40 p-3">
      <div className="font-mono text-[10px] tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function SphereCard({ r }: { r: SphereResult }) {
  const [open, setOpen] = useState(false);
  const meta = SPHERE_MAP[r.sphere];
  const sm = STATUS_META[r.status];
  const deltaStr = `${r.delta > 0 ? "+" : ""}${r.delta.toFixed(1)}`;

  return (
    <Card className="bg-card/70 backdrop-blur">
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border"
            style={{ borderColor: sm.hex, background: `${sm.hex}1a` }}
          >
            <SphereIcon name={meta.icon} className="h-4 w-4" style={{ color: sm.hex }} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{meta.label}</span>
              <Badge variant={r.declared === "strength" ? "cyan" : "amber"} className="text-[9px]">
                {r.declared === "strength" ? "ЗАЯВЛ. СИЛА" : "ЗАЯВЛ. ЯМА"}
              </Badge>
              <Badge variant={r.status} className="text-[9px]">{sm.label}</Badge>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              слайдер {r.base.toFixed(1)} → скорректирован {r.adjusted.toFixed(1)} ({deltaStr}) · итог {r.score100}/100
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-2xl font-bold tabular-nums" style={{ color: sm.hex }}>
              {r.score100}
            </div>
          </div>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{r.verdict}</p>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>ФРИКШН</span>
              <span>{r.friction}</span>
            </div>
            <Progress value={r.friction} indicatorClassName="bg-accent" />
          </div>
          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>ДОСТОВЕРНОСТЬ</span>
              <span>{r.confidence}</span>
            </div>
            <Progress value={r.confidence} />
          </div>
        </div>

        <button
          onClick={() => setOpen(!open)}
          className="mt-3 flex w-full items-center justify-between font-mono text-[10px] tracking-widest text-muted-foreground transition-colors hover:text-primary"
        >
          ПРОТОКОЛ ДОПРОСА · 2 ДИЛЕММЫ
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="mt-2 space-y-2 animate-fade-up">
            {r.dilemmas.map((d) => (
              <div key={d.dilemmaId} className="rounded border bg-secondary/40 p-3">
                <p className="mb-1.5 text-xs text-muted-foreground">{d.text}</p>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs">
                    <span className="font-semibold">Выбор:</span> {d.chosenText}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
                      d.w > 0 ? "bg-green-500/15 text-green-400" : d.w < 0 ? "bg-red-500/15 text-red-400" : "bg-secondary text-muted-foreground"
                    )}
                  >
                    {d.w > 0 ? "+" : ""}
                    {d.w.toFixed(1)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ReportPanel({ report, onRestart }: { report: Report; onRestart: () => void }) {
  const { summary, selection, spheres } = report;
  const deltaAvg = summary.avgAdjusted - summary.avgDeclared;

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.25em] text-primary">
            <Gauge className="h-3.5 w-3.5" /> БОРТОВОЙ ЖУРНАЛ · ВТОРОЙ ПИЛОТ
          </div>
          <h2 className="mt-1.5 text-lg font-bold">Очная ставка с эго</h2>
        </div>
        <Badge variant={summary.engine === "llm" ? "cyan" : "secondary"} className="font-mono text-[9px]">
          {summary.engine === "llm" ? "LLM · GPT-4o-mini" : "HEURISTIC CORE"}
        </Badge>
      </div>

      <Card className="mb-4 border-primary/30 bg-primary/5">
        <CardContent className="p-4 text-[13px] leading-relaxed">{summary.egoStakes}</CardContent>
      </Card>

      <div className="mb-4 grid grid-cols-3 gap-2">
        <StatCard label="ЗАЯВЛЕНО" value={String(summary.avgDeclared)} sub="средний 0-100" />
        <StatCard
          label="ПОСЛЕ СКОРИНГА"
          value={String(summary.avgAdjusted)}
          sub={`${deltaAvg > 0 ? "+" : ""}${deltaAvg} к эго`}
        />
        <StatCard label="ВСКРЫТО / ОПОРЫ" value={`${summary.illusions.length}/${summary.supports.length}`} sub="иллюзии / опоры" />
      </div>

      {summary.illusions.length > 0 && (
        <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 p-3">
          <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] tracking-widest text-red-400">
            <AlertTriangle className="h-3.5 w-3.5" /> ВСКРЫТЫЕ ИЛЛЮЗИИ В «СИЛЬНЫХ» СФЕРАХ
          </div>
          <ul className="space-y-1 text-xs text-red-200/90">
            {summary.illusions.map((i) => (
              <li key={i}>• {i}</li>
            ))}
          </ul>
        </div>
      )}

      {summary.supports.length > 0 && (
        <div className="mb-3 rounded-md border border-green-500/40 bg-green-500/10 p-3">
          <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] tracking-widest text-green-400">
            <BadgeCheck className="h-3.5 w-3.5" /> СКРЫТЫЕ ТОЧКИ ОПОРЫ В «СЛАБЫХ» СФЕРАХ
          </div>
          <ul className="space-y-1 text-xs text-green-200/90">
            {summary.supports.map((s) => (
              <li key={s}>• {s}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-2 flex items-center gap-2 font-mono text-[10px] tracking-widest text-muted-foreground">
        <Target className="h-3.5 w-3.5" /> ДОСЬЕ 4 АКТИВНЫХ СФЕР
      </div>
      <div className="space-y-3">
        {spheres.map((r) => (
          <SphereCard key={r.sphere} r={r} />
        ))}
      </div>

      <Separator className="my-4" />

      <div className="mb-3 font-mono text-[10px] tracking-widest text-muted-foreground">
        ВЫБОРКА СЛАЙДЕРОВ
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded border bg-secondary/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] text-cyan-400">ТОП-2 СИЛЬНЫЕ</div>
          {selection.strengths.map((k) => (
            <div key={k}>{SPHERE_MAP[k].label}</div>
          ))}
        </div>
        <div className="rounded border bg-secondary/40 p-2.5">
          <div className="mb-1 font-mono text-[10px] text-amber-400">ТОП-2 ЯМЫ</div>
          {selection.bottlenecks.map((k) => (
            <div key={k}>{SPHERE_MAP[k].label}</div>
          ))}
        </div>
      </div>

      <div className="mt-auto flex gap-2 pb-2">
        <Button variant="outline" size="sm" onClick={onRestart} className="flex-1">
          <RefreshCw /> Пройти заново
        </Button>
        <Button variant="secondary" size="sm" className="flex-1" asChild>
          <span className="cursor-default">
            <Sparkles /> Стадия 1 · Done
          </span>
        </Button>
      </div>
      <p className="pb-2 text-center font-mono text-[9px] text-muted-foreground">
        ДАННЫЕ: СЛАЙДЕРЫ + ВЕСА 8 ДИЛЕММ · LLM-РАЗБОР {summary.engine === "llm" ? "АКТИВЕН" : "В РЕЗЕРВЕ"}
      </p>
    </div>
  );
}
