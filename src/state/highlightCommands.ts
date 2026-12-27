/** A day's highlight: saving it, and what to suggest for it. Each save is one undo step. */
import { useEffect, useMemo } from "react";
import { systemEnv } from "@/domain/env";
import { highlightChanges, suggestHighlights, type Suggestion } from "@/domain/highlights";
import { weekStartOf } from "@/domain/time/localDate";
import type { LocalDate } from "@/domain/types";
import { useIcsEventsAround } from "./ics";
import { allBlocks } from "./selectors";
import { commit, ensureWeek, useStore } from "./store";

/**
 * Writes `day`'s highlight; empty text clears it. Without `goalId` it keeps the goal it has,
 * so fixing a typo doesn't lose its colour. Returns whether anything changed.
 */
export function setHighlight(day: LocalDate, text: string, goalId?: string | null): boolean {
  const existing = useStore.getState().data.highlights[day];
  const changes = highlightChanges(existing, day, { text, goalId: goalId === undefined ? (existing?.goalId ?? null) : goalId }, systemEnv);
  if (changes.length === 0) return false;
  commit(changes, { label: changes[0]!.op === "del" ? "Clear highlight" : existing ? "Edit highlight" : "Add highlight" });
  return true;
}

export const useHighlight = (day: LocalDate) => useStore((s) => s.data.highlights[day]);

/** One-click highlights for `day` from its blocks and connected calendars. Loads the day's week if needed. */
export function useSuggestions(day: LocalDate): Suggestion[] {
  const blocks = useStore((s) => s.data.blocks);
  const goals = useStore((s) => s.data.goals);
  const now = useStore((s) => s.now);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const events = useIcsEventsAround(day);

  // Without the week there is simply less to suggest, so a failed load needs no message.
  useEffect(() => {
    ensureWeek(weekStartOf(day, weekStartDay)).catch(() => {});
  }, [day, weekStartDay]);

  return useMemo(() => suggestHighlights({ day, now, goals, blocks: allBlocks(blocks), events }), [day, now, goals, blocks, events]);
}
