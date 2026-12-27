/** Quest actions: picking today's quests, rerolling, logging, timers and the evening wrap-up. */
import { systemEnv } from "@/domain/env";
import { pickQuests, QUESTS_PER_DAY, recapChanges, rerollChanges } from "@/domain/game/quests";
import { nowFrom } from "@/domain/time/clock";
import { weekStartOf } from "@/domain/time/localDate";
import { logGoalTime, runningGoalId, startTimer, stopTimer } from "./commands";
import { candidatesFor, gameViewOf } from "./game";
import { commit, ensureWeek, useStore } from "./store";

const env = systemEnv;
const state = () => useStore.getState();

/**
 * Picks today's quests once, after the current week is loaded. A day where no goal needs
 * anything still gets an (empty) row: it counts as a rest day, not a missed one. An empty
 * day is filled in later if a goal starts needing time (say, you just added a target), and a
 * goal created today takes a free place, so adding goals one by one gives a quest for each.
 */
export async function ensureTodayQuests(): Promise<void> {
  const { ready, now, settings } = state();
  const existing = state().data.dayQuests[now.day];
  if (!ready || (existing && existing.items.length >= QUESTS_PER_DAY)) return;
  await ensureWeek(weekStartOf(now.day, settings.weekStartDay));
  const s = state();
  if (s.now.day !== now.day || Object.keys(s.data.goals).length === 0) return;
  const current = s.data.dayQuests[s.now.day];
  const kept = current?.items ?? [];
  const offered = new Set([...kept.map((i) => i.goalId), ...(current?.rerolled ?? [])]);
  const candidates = candidatesFor(s.data, s.settings, s.now).filter(
    (c) => kept.length === 0 || (!offered.has(c.goalId) && nowFrom(new Date(s.data.goals[c.goalId]!.createdAt)).day === s.now.day),
  );
  if (current && candidates.length === 0) return;
  const picked = pickQuests(s.now.day, candidates, env);
  const row = current ? { ...current, items: [...kept, ...picked.items].slice(0, QUESTS_PER_DAY), updatedAt: picked.updatedAt } : picked;
  commit([{ op: "put", table: "dayQuests", row }], { noHistory: true });
}

/** Swaps quest `index` for the next goal that needs time. Returns false if there is none. */
export function rerollQuest(index: number): boolean {
  const s = state();
  const row = s.data.dayQuests[s.now.day];
  if (!row) return false;
  const changes = rerollChanges(row, index, candidatesFor(s.data, s.settings, s.now), env);
  if (changes.length === 0) return false;
  commit(changes, { label: "Reroll quest" });
  return true;
}

/** Logs time on a goal, as late as possible before now (see `logGoalTime`). */
export function logQuest(goalId: string, minutes: number): boolean {
  return logGoalTime(goalId, minutes) !== null;
}

/**
 * A quest card's Log button: logs what's left of today's quest on `goalId`. A timer running
 * on that goal is stopped first, since you're saying the quest is done.
 */
export function finishQuest(goalId: string): boolean {
  if (runningGoalId() === goalId) stopTimer();
  const quest = gameViewOf(state()).today?.quests.find((q) => q.goalId === goalId);
  if (!quest || quest.cleared) return false;
  return logQuest(goalId, quest.minutes - quest.done);
}

/** Starts (or, if it is already running for this goal, stops) a timer on a goal. */
export function toggleQuestTimer(goalId: string): void {
  if (runningGoalId() === goalId) {
    stopTimer();
    return;
  }
  stopTimer();
  const goal = state().data.goals[goalId];
  if (goal) startTimer({ title: goal.name, goalId });
}

/** Marks today's wrap-up as done so the Quests view and the evening nudge stop asking. */
export function finishRecap(): void {
  const s = state();
  const row = s.data.dayQuests[s.now.day];
  if (row) commit(recapChanges(row, env), { label: "Wrap up today" });
}
