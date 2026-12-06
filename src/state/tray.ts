/**
 * Keeps the desktop tray menu in sync (next block, goals to start a timer on, the running
 * timer) and routes tray actions that need app state (unlike Show/Hide/Quit, which the Rust
 * side handles itself).
 */
import { confirmRestOfDay, startTimer, stopTimer } from "@/state/commands";
import { nextUpcomingBlock, trayRunningLabel } from "@/domain/tray";
import type { Now } from "@/domain/types";
import type { Platform, TrayMenu } from "@/platform";
import { activeGoals, allBlocks, weekOf } from "./selectors";
import { toggleQuestTimer } from "./gameCommands";
import { useStore } from "./store";
import { useUi } from "./ui";

let last: string | null = null;

function trayMenu(now: Now): TrayMenu {
  const { data, settings } = useStore.getState();
  const runningId = useUi.getState().runningBlockId;
  const running = runningId ? data.blocks[runningId] : undefined;
  return {
    nextBlock: nextUpcomingBlock(allBlocks(data.blocks), data.goals, now, settings.timeFormat),
    goals: activeGoals(data, weekOf(now.day, settings).weekStart).map((g) => ({ id: g.id, name: g.name })),
    running: running ? trayRunningLabel(running, data.goals, now) : null,
  };
}

/** Call on every clock tick, and whenever goals or the timer change. Skips the IPC call when nothing changed. */
export function scheduleTray(platform: Platform, now: Now): void {
  const menu = trayMenu(now);
  const key = JSON.stringify(menu);
  if (key === last) return;
  last = key;
  void platform.setTrayMenu(menu);
}

/** Call once at boot: keeps the menu current between ticks too (a new goal, a started timer). */
export function watchTray(platform: Platform): void {
  const update = () => scheduleTray(platform, useStore.getState().now);
  useStore.subscribe((s, prev) => {
    if (s.data.goals !== prev.data.goals || s.data.blocks !== prev.data.blocks) update();
  });
  useUi.subscribe((s, prev) => {
    if (s.runningBlockId !== prev.runningBlockId) update();
  });
}

/** Call once at boot. */
export function wireTrayActions(platform: Platform): Promise<() => void> {
  return platform.onTrayAction((action) => {
    const now = useStore.getState().now;
    if (action === "startTimer") {
      stopTimer();
      startTimer();
    } else if (action === "stopTimer") stopTimer();
    else if (action === "confirmRestOfDay") confirmRestOfDay(now.day);
    else if (action.startsWith("startGoal:")) toggleQuestTimer(action.slice("startGoal:".length));
  });
}
