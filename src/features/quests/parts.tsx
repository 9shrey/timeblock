/** Small pieces shared by the Quests view and the goal list: segmented bars and stat icons. */
import { BookOpen, Brain, Dumbbell, Hammer, HeartPulse, Users, type LucideIcon } from "lucide-react";
import type { StatId } from "@/domain/types";
import { cn } from "@/lib/utils";

export const STAT_ICONS: Record<StatId, LucideIcon> = {
  str: Dumbbell,
  sta: HeartPulse,
  int: Brain,
  wis: BookOpen,
  cha: Users,
  craft: Hammer,
};

/** A game-style meter: `count` segments, as many filled as `value / max` covers. */
export function Pips({
  value,
  max,
  count,
  label,
  className,
  segmentClassName,
}: {
  value: number;
  max: number;
  count: number;
  label: string;
  className?: string;
  segmentClassName?: string;
}) {
  const filled = max > 0 ? Math.min(count, Math.floor((value / max) * count)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn("flex gap-[3px]", className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-2.5 flex-1 rounded-[2px] transition-colors duration-500",
            i < filled ? "bg-foreground" : "bg-foreground/12",
            segmentClassName,
          )}
        />
      ))}
    </div>
  );
}
