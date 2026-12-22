/**
 * Schedules desktop notifications from the clock tick (no background daemon: the app only
 * has to be running). Dedupe state is in-memory and cleared when the day rolls over, since
 * `dueNotifications`'s keys are themselves scoped to at most one day. Quest check-ins are
 * also remembered in localStorage, so restarting the app doesn't repeat them, and they are
 * skipped (but counted as done) while you're looking at the app.
 */
import { dueNotifications, type NotificationEvent, type QuestNudgeInput } from "@/domain/notifications";
import type { Now } from "@/domain/types";
import type { Platform } from "@/platform";
import { gameViewOf } from "./game";
import { allBlocks } from "./selectors";
import { useStore } from "./store";

let firedKeys = new Set<string>();
let firedOnDay: string | null = null;
let nextId = 1;
const pendingActions = new Map<number, NotificationEvent["action"]>();

const STORAGE_KEY = "timeblock.questNudges";

function persistedKeys(day: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { day?: string; keys?: string[] } | null;
    return new Set(raw?.day === day ? (raw.keys ?? []) : []);
  } catch {
    return new Set();
  }
}

function persistKey(day: string, key: string): void {
  try {
    const keys = persistedKeys(day);
    keys.add(key);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ day, keys: [...keys] }));
  } catch {
    // Storage unavailable: the in-memory set still dedupes for this session.
  }
}

function questInput(): QuestNudgeInput | null {
  const s = useStore.getState();
  if (!s.data.dayQuests[s.now.day]) return null;
  const game = gameViewOf(s);
  return {
    items: (game.today?.quests ?? []).map((q) => ({ name: q.goal.name, minutes: q.minutes, cleared: q.cleared })),
    recapped: game.todayRow?.recappedAt != null,
  };
}

const lookingAtApp = () => typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus();

/** Call on every clock tick. */
export function scheduleNotifications(platform: Platform, now: Now): void {
  if (firedOnDay !== now.day) {
    firedKeys = new Set();
    firedOnDay = now.day;
  }
  const { data, settings } = useStore.getState();
  const events = dueNotifications({
    blocks: allBlocks(data.blocks),
    goals: data.goals,
    settings,
    now,
    weekStartDay: settings.weekStartDay,
    quests: settings.notifyQuests ? questInput() : null,
  });
  for (const event of events) {
    if (firedKeys.has(event.key)) continue;
    firedKeys.add(event.key);
    if (event.persistent) {
      if (persistedKeys(now.day).has(event.key)) continue;
      persistKey(now.day, event.key);
      if (lookingAtApp()) continue;
    }
    const id = nextId++;
    pendingActions.set(id, event.action);
    void platform.notify(id, event.title, event.body);
  }
}

/** Call once at boot: routes a notification click to the view it's about. */
export function wireNotificationClicks(platform: Platform): Promise<() => void> {
  return platform.onNotificationClick((id) => {
    const action = pendingActions.get(id);
    if (!action) return;
    const now = useStore.getState().now;
    if (action === "openReview") useStore.setState({ view: "stats", statsPeriod: "week", cursor: now.day, selection: null });
    else useStore.setState({ view: action === "openDay" ? "day" : "quests", cursor: now.day, selection: null });
    void platform.showWindow();
  });
}
