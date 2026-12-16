import type { SphereKey, Polarity, HealthStatus } from "./spheres";

export interface AnswerInput {
  dilemmaId: string;
  optionIndex: number;
}

export interface AssessInput {
  sliders: Record<SphereKey, number>;
  answers: AnswerInput[];
}

export interface DilemmaResult {
  dilemmaId: string;
  text: string;
  chosenIndex: number;
  chosenText: string;
  w: number;
  tag?: "illusion" | "anchor";
}

export interface SphereResult {
  sphere: SphereKey;
  polarity: Polarity; // высокая или низкая заявленная оценка
  declared: "strength" | "bottleneck";
  base: number;        // слайдер 1-10
  delta: number;       // сумма весов дилемм, десятые доли балла
  adjusted: number;    // скорректированная оценка 1-10 (1 знак после запятой)
  score100: number;    // 0-100 для графа
  status: HealthStatus;
  friction: number;    // 0-100
  confidence: number;  // индекс достоверности 0-100
  finding: "illusion" | "confirmed-strength" | "anchor" | "confirmed-bottleneck";
  verdict: string;     // комментарий Второго пилота
  dilemmas: DilemmaResult[];
}

export interface LockedNodeState {
  sphere: SphereKey;
  status: "locked";
  score100: null;
}

export interface ActiveNodeState {
  sphere: SphereKey;
  status: "active";
  score100: number;
}

export interface ReportSummary {
  egoStakes: string;       // «Очная ставка с эго»
  illusions: string[];     // вскрытые иллюзии в «сильных» сферах
  supports: string[];      // скрытые точки опоры в «слабых» сферах
  avgDeclared: number;     // среднее по 4 заявленным оценкам (0-100)
  avgAdjusted: number;     // среднее после скоринга (0-100)
  engine: "llm" | "heuristic";
}

export interface Report {
  id: string;
  createdAt: string;
  selection: {
    strengths: SphereKey[];    // топ-2 по слайдеру
    bottlenecks: SphereKey[];  // низ-2 по слайдеру
  };
  spheres: SphereResult[];        // 4 активные
  locked: LockedNodeState[];      // 8 в тумане войны
  summary: ReportSummary;
}

export interface StoredAssessment {
  id: string;
  createdAt: string;
  payload: AssessInput;
  report: Report;
}
