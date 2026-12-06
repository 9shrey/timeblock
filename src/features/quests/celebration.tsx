/**
 * Watches the game state wherever you are in the app and celebrates progress: a cleared
 * quest (toast, chime, confetti on the Quests view), a full clear and a level-up (a short
 * banner). Nothing fires on first load or when the day rolls over, only on real changes.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { statInfo } from "@/domain/game/stats";
import { XP_RULES } from "@/domain/game/xp";
import { useGame } from "@/state/game";
import { useStore } from "@/state/store";
import { chime, confetti } from "./juice";

interface Seen {
  day: string | null;
  cleared: Set<string>;
  full: boolean;
  level: number;
  freezes: number;
  stats: Map<string, number>;
}

function burstAt(goalId: string | null, colors: string[]): void {
  const el = goalId ? document.querySelector<HTMLElement>(`[data-quest-goal="${CSS.escape(goalId)}"]`) : null;
  const r = el?.getBoundingClientRect();
  if (r && r.bottom > 0 && r.top < window.innerHeight) confetti(r.left + r.width * 0.75, r.top + r.height / 2, colors);
  else confetti(window.innerWidth / 2, window.innerHeight / 3, colors, 110);
}

export function GameEvents() {
  const game = useGame();
  const seen = useRef<Seen | null>(null);
  const [levelUp, setLevelUp] = useState<number | null>(null);

  useEffect(() => {
    const today = game.today;
    const next: Seen = {
      day: today?.day ?? null,
      cleared: new Set(today?.quests.filter((q) => q.cleared).map((q) => q.goalId) ?? []),
      full: today?.fullClear ?? false,
      level: game.character.level.level,
      freezes: game.streak.freezes,
      stats: new Map(game.character.stats.map((s) => [s.id, s.level.level])),
    };
    const prev = seen.current;
    seen.current = next;
    if (!prev || prev.day !== next.day) return;

    const { settings, view } = useStore.getState();
    const onQuests = view === "quests";
    let celebrated = false;
    for (const q of today?.quests ?? []) {
      if (!q.cleared || prev.cleared.has(q.goalId)) continue;
      celebrated = true;
      if (onQuests) burstAt(q.goalId, [q.goal.color, "#ffffff", "#facc15"]);
      toast.success(`Quest cleared: ${q.goal.name}`, { description: `+${XP_RULES.questClear} XP` });
    }
    if (next.full && !prev.full) {
      const freeze = next.freezes > prev.freezes ? " and a streak freeze" : "";
      toast.success("Every quest cleared", { description: `+${XP_RULES.fullClear} XP bonus${freeze}.` });
    }
    for (const s of game.character.stats) {
      const before = prev.stats.get(s.id);
      if (before !== undefined && s.level.level > before) toast(`${statInfo(s.id).name} reached level ${s.level.level}`);
    }
    if (next.level > prev.level) {
      setLevelUp(next.level);
      if (settings.sounds) chime("levelUp");
      if (onQuests) confetti(window.innerWidth / 2, window.innerHeight / 2.5, ["#facc15", "#ffffff", "#f97316", "#38bdf8"], 160);
    } else if (celebrated && settings.sounds) {
      chime("clear");
    }
  }, [game]);

  useEffect(() => {
    if (levelUp === null) return;
    const t = setTimeout(() => setLevelUp(null), 2600);
    return () => clearTimeout(t);
  }, [levelUp]);

  if (levelUp === null) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center rounded-2xl border bg-popover/95 px-14 py-8 shadow-2xl backdrop-blur animate-in fade-in zoom-in-90 duration-300 motion-reduce:zoom-in-100">
        <span className="text-sm text-muted-foreground">Level up</span>
        <span className="text-7xl leading-none font-semibold tabular-nums">{levelUp}</span>
      </div>
    </div>
  );
}
