"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Loader2, Radar, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { SPHERE_MAP, STATUS_META, type SphereKey } from "@/lib/spheres";
import { SphereIcon } from "@/components/sphere-icon";
import { LifeGraph } from "@/components/life-graph";
import { ReportPanel } from "@/components/report-panel";
import type { Report, SphereResult } from "@/lib/types";

const LS_KEY = "sextant:report";
const LS_ID = "sextant:reportId";

export function DashboardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryId = searchParams.get("id");

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SphereResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      // 1) локальный кэш последнего прохождения
      try {
        const cached = localStorage.getItem(LS_KEY);
        if (cached && (!queryId || JSON.parse(cached).id === queryId)) {
          const parsed = JSON.parse(cached) as Report;
          if (!cancelled) {
            setReport(parsed);
            setLoading(false);
            return;
          }
        }
      } catch {
        /* ignore */
      }
      // 2) сервер по id (ссылка/перезагрузка)
      const id = queryId ?? localStorage.getItem(LS_ID);
      if (id) {
        try {
          const res = await fetch(`/api/report/${id}`);
          if (res.ok) {
            const data = await res.json();
            if (!cancelled) {
              setReport(data.report);
              setLoading(false);
              return;
            }
          }
        } catch {
          /* ignore */
        }
      }
      if (!cancelled) {
        setError("Отчёт не найден. Пройди холодный старт, чтобы построить граф.");
        setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [queryId]);

  const openNode = useCallback(
    (key: SphereKey) => {
      if (!report) return;
      setSelected(report.spheres.find((s) => s.sphere === key) ?? null);
    },
    [report]
  );

  const restart = useCallback(() => {
    try {
      localStorage.removeItem(LS_KEY);
      localStorage.removeItem(LS_ID);
    } catch {
      /* ignore */
    }
    router.push("/onboarding");
  }, [router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 font-mono text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> ЗАГРУЗКА БОРТОВОГО ЖУРНАЛА…
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <Radar className="h-10 w-10 text-primary" />
        <div>
          <h1 className="text-xl font-bold">{error}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Экспресс-срез → допрос Батискафа → многоходовой скоринг → Dual-View.
          </p>
        </div>
        <Button asChild>
          <a href="/onboarding">Начать холодный старт</a>
        </Button>
      </div>
    );
  }

  const selectedMeta = selected ? SPHERE_MAP[selected.sphere] : null;
  const selectedStatus = selected ? STATUS_META[selected.status] : null;

  return (
    <main className="flex h-screen flex-col overflow-hidden lg:flex-row">
      {/* ЛЕВАЯ ПАНЕЛЬ — Life-Graph */}
      <section className="relative h-[46vh] shrink-0 border-b bg-background lg:h-full lg:w-[56%] lg:border-b-0 lg:border-r">
        <LifeGraph report={report} onOpen={openNode} />
      </section>

      {/* ПРАВАЯ ПАНЕЛЬ — бортовой журнал Второго пилота */}
      <section className="min-h-0 flex-1 bg-card/30">
        <ReportPanel report={report} onRestart={restart} />
      </section>

      {/* ДЕТАЛИ УЗЛА */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-xl">
          {selected && selectedMeta && selectedStatus && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-md border"
                    style={{ borderColor: selectedStatus.hex, background: `${selectedStatus.hex}1a` }}
                  >
                    <SphereIcon name={selectedMeta.icon} className="h-5 w-5" style={{ color: selectedStatus.hex }} />
                  </div>
                  <div>
                    <DialogTitle className="flex items-center gap-2">
                      {selectedMeta.label}
                      <Badge variant={selected.status} className="text-[9px]">
                        {selectedStatus.label}
                      </Badge>
                    </DialogTitle>
                    <DialogDescription>{selectedMeta.desc}</DialogDescription>
                  </div>
                  <div className="ml-auto text-right">
                    <div className="font-mono text-3xl font-bold tabular-nums" style={{ color: selectedStatus.hex }}>
                      {selected.score100}
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground">SCORE / 100</div>
                  </div>
                </div>
              </DialogHeader>

              <Separator />

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded border bg-secondary/40 p-2.5">
                  <div className="font-mono text-[10px] text-muted-foreground">СЛАЙДЕР</div>
                  <div className="text-lg font-bold tabular-nums">{selected.base.toFixed(1)}</div>
                </div>
                <div className="rounded border bg-secondary/40 p-2.5">
                  <div className="font-mono text-[10px] text-muted-foreground">ВЕСА ДИЛЕММ</div>
                  <div
                    className={cnBold(
                      "text-lg font-bold tabular-nums",
                      selected.delta < 0 ? "text-red-400" : selected.delta > 0 ? "text-green-400" : ""
                    )}
                  >
                    {selected.delta > 0 ? "+" : ""}
                    {selected.delta.toFixed(1)}
                  </div>
                </div>
                <div className="rounded border bg-secondary/40 p-2.5">
                  <div className="font-mono text-[10px] text-muted-foreground">СКОРР. ОЦЕНКА</div>
                  <div className="text-lg font-bold tabular-nums">{selected.adjusted.toFixed(1)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                    <span>ФРИКШН (НАПРЯЖЕНИЕ)</span>
                    <span>{selected.friction}</span>
                  </div>
                  <Progress value={selected.friction} indicatorClassName="bg-accent" />
                </div>
                <div>
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                    <span>ИНДЕКС ДОСТОВЕРНОСТИ</span>
                    <span>{selected.confidence}</span>
                  </div>
                  <Progress value={selected.confidence} />
                </div>
              </div>

              <div className="rounded border bg-secondary/40 p-3">
                <div className="mb-1 font-mono text-[10px] tracking-widest text-primary">ВЕРДИКТ ВТОРОГО ПИЛОТА</div>
                <p className="text-sm leading-relaxed">{selected.verdict}</p>
              </div>

              <div className="space-y-2">
                {selected.dilemmas.map((d) => (
                  <div key={d.dilemmaId} className="rounded border bg-secondary/30 p-3 text-sm">
                    <p className="mb-1 text-xs text-muted-foreground">{d.text}</p>
                    <div className="flex items-start justify-between gap-3">
                      <span>
                        <b>Выбор:</b> {d.chosenText}
                      </span>
                      <Badge variant={d.w >= 0 ? "green" : "red"} className="font-mono">
                        {d.w > 0 ? "+" : ""}
                        {d.w.toFixed(1)}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>

              <Button variant="ghost" size="sm" className="justify-self-end" onClick={() => setSelected(null)}>
                <X /> Закрыть
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function cnBold(base: string, extra: string) {
  return `${base} ${extra}`.trim();
}
