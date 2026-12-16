// Человеко-читаемый enum из 12 сфер жизни (круг ресурсов)
export const SPHERE_KEYS = [
  "BODY",
  "MONEY",
  "INFO",
  "HOME",
  "JOY",
  "ROUTINE",
  "RELATIONS",
  "SEX_CRISIS",
  "PURPOSE",
  "CAREER",
  "TRIBE",
  "SOLITUDE",
] as const;

export type SphereKey = (typeof SPHERE_KEYS)[number];

export interface SphereMeta {
  key: SphereKey;
  label: string;
  short: string;
  desc: string;
  icon: string;
}

export const SPHERES: SphereMeta[] = [
  { key: "BODY", label: "Тело", short: "Тело", desc: "физика, тонус, контакт с телом", icon: "HeartPulse" },
  { key: "MONEY", label: "Деньги", short: "Деньги", desc: "доход, подушка, удержание ресурса", icon: "Wallet" },
  { key: "INFO", label: "Инфо-диета и контакты", short: "Инфо", desc: "экранное время, фокус, мелкое общение", icon: "Smartphone" },
  { key: "HOME", label: "Дом и быт", short: "Дом", desc: "порядок, безопасность в 4 стенах, среда", icon: "House" },
  { key: "JOY", label: "Радость и игра", short: "Радость", desc: "хобби, творчество, флирт, спонтанность", icon: "Sparkles" },
  { key: "ROUTINE", label: "Режим и здоровье", short: "Режим", desc: "сон, чекапы, питание, дисциплина", icon: "AlarmClock" },
  { key: "RELATIONS", label: "Отношения в паре", short: "Пара", desc: "партнёр, договорённости, близость 1-на-1", icon: "HeartHandshake" },
  { key: "SEX_CRISIS", label: "Секс и кризисы", short: "Секс/кризис", desc: "сексуальность, страхи, трансформация под давлением", icon: "Flame" },
  { key: "PURPOSE", label: "Смыслы и цели", short: "Смыслы", desc: "личная философия, масштаб, «зачем всё»", icon: "Compass" },
  { key: "CAREER", label: "Работа и статус", short: "Карьера", desc: "профессия, результаты, влияние в социуме", icon: "Briefcase" },
  { key: "TRIBE", label: "Друзья и стая", short: "Стая", desc: "свои люди, принадлежность, общие планы", icon: "Users" },
  { key: "SOLITUDE", label: "Одиночество и покой", short: "Одиноч.", desc: "умение быть одному, разгрузка, тишина", icon: "Moon" },
];

export const SPHERE_MAP: Record<SphereKey, SphereMeta> = SPHERES.reduce(
  (acc, s) => {
    acc[s.key] = s;
    return acc;
  },
  {} as Record<SphereKey, SphereMeta>
);

export type Polarity = "high" | "bottleneck";

/** Цветовая валидация по Score 0-100: зелёный >70, жёлтый 45-70, красный <45 */
export type HealthStatus = "green" | "yellow" | "red";

export function statusFromScore(score100: number): HealthStatus {
  if (score100 > 70) return "green";
  if (score100 >= 45) return "yellow";
  return "red";
}

export const STATUS_META: Record<HealthStatus, { label: string; hex: string; tw: string }> = {
  green: { label: "СТОЙКО", hex: "#22c55e", tw: "text-green-400" },
  yellow: { label: "НАБЛЮДЕНИЕ", hex: "#eab308", tw: "text-yellow-400" },
  red: { label: "СБОЙ", hex: "#ef4444", tw: "text-red-400" },
};
