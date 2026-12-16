import {
  HeartPulse,
  Wallet,
  Smartphone,
  House,
  Sparkles,
  AlarmClock,
  HeartHandshake,
  Flame,
  Compass,
  Briefcase,
  Users,
  Moon,
  Circle,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  HeartPulse,
  Wallet,
  Smartphone,
  House,
  Sparkles,
  AlarmClock,
  HeartHandshake,
  Flame,
  Compass,
  Briefcase,
  Users,
  Moon,
};

import type { CSSProperties } from "react";

export function SphereIcon({
  name,
  className,
  style,
}: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon className={className} style={style} />;
}
