/**
 * User-level actions. Each one builds a ChangeSet with pure domain functions, validates it,
 * and commits it as a single undo step.
 */
import { toast } from "sonner";
import { nudgeInterval, resizeBy } from "@/domain/blocks/edit";
import { latestFreeSlot } from "@/domain/blocks/intervals";
import {
  confirmGhost,
  confirmRestOfDay as confirmRestOfDayChanges,
  copyPlan,
  createBlock,
  deleteBlock,
  isActualReadOnly,
  materializeGhost,
  moveBlock,
  rescheduleSkipped as rescheduleSkippedChanges,
  restorePlan,
  skipPlan,
  splitAtMidnight,
  updateBlock,
  type BlockPatch,
} from "@/domain/blocks/reconcile";
import { parseQuickAdd } from "@/domain/blocks/quickAdd";
import { validateBlock } from "@/domain/blocks/validate";
import { applyChanges, put } from "@/domain/changes";
import { systemEnv } from "@/domain/env";
import { addDays, weekDays, weekStartOf } from "@/domain/time/localDate";
import type { Block, ChangeSet, Layer, LocalDate, Now } from "@/domain/types";
import type { ItemRef } from "@/features/timeline/dragMachine";
import { activeGoals, allBlocks, goalList } from "./selectors";
import { commit, redo as storeRedo, undo as storeUndo, useStore, type Selection } from "./store";
import { closeEditor, openEditor, useUi } from "./ui";

const env = systemEnv;
const state = () => useStore.getState();
const blocks = () => allBlocks(state().data.blocks);
const blockById = (id: string): Block | undefined => state().data.blocks[id];

/** Past Plan lanes are locked until unlocked for the session. */
export function isPlanLocked(day: LocalDate): boolean {
  return day < state().now.day && !useUi.getState().unlockedPlanDays.includes(day);
}

/** Whether the lane holding (day, layer) accepts edits. */
export function canEditLane(day: LocalDate, layer: Layer): boolean {
  return layer === "plan" ? !isPlanLocked(day) : !isActualReadOnly(day, state().now);
}

function laneError(layer: Layer): string {
  return layer === "plan" ? "This day's plan is locked. Click the lock icon to edit it." : "You can't log time in the future.";
}

/** Validates every block the ChangeSet writes, then commits. Returns false (and toasts) on error. */
function commitChecked(changes: ChangeSet, label: string, coalesceKey?: string): boolean {
  if (changes.length === 0) return false;
  const before = state().data;
  const after = applyChanges(before, changes);
  for (const c of changes) {
    if (c.table !== "blocks" || c.op !== "put") continue;
    const errors = validateBlock(c.row, { goals: after.goals, blocks: after.blocks, previous: before.blocks[c.row.id] ?? null });
    if (errors.length > 0) {
      toast.error(errors[0]!);
      return false;
    }
  }
  commit(changes, { label, coalesceKey });
  return true;
}

export function select(ref: ItemRef | null): void {
  useStore.setState({ selection: ref ? (ref.kind === "block" ? { kind: "block", id: ref.id } : ref) : null });
}

// --- create / edit ---------------------------------------------------------

export function createBlockAt(day: LocalDate, layer: Layer, start: number, end: number, openPopover = true): string | null {
  if (!canEditLane(day, layer)) {
    toast(laneError(layer));
    return null;
  }
  const { block, changes } = createBlock({ day, layer, startMinute: start, endMinute: end }, env);
  if (!commitChecked(changes, "Create block")) return null;
  select({ kind: "block", id: block.id });
  if (openPopover) openEditor({ kind: "block", id: block.id }, true);
  return block.id;
}

/**
 * Parses `input` as `<start>-<end> <title> [#tag]` and creates a block from it. Returns
 * an error string on failure (bad syntax, or the lane is locked/read-only).
 */
export function quickAddBlock(day: LocalDate, layer: Layer, input: string): string | null {
  if (!canEditLane(day, layer)) return laneError(layer);
  const parsed = parseQuickAdd(input, goalList(state().data.goals));
  if (!parsed) return `Couldn't parse that. Try "${state().settings.timeFormat === "12h" ? "9am-10:30am" : "9-10:30"} Title #tag".`;
  const { block, changes } = createBlock(
    { day, layer, startMinute: parsed.startMinute, endMinute: parsed.endMinute, title: parsed.title, goalId: parsed.goalId },
    env,
  );
  if (!commitChecked(changes, "Quick add")) return "Couldn't create that block.";
  select({ kind: "block", id: block.id });
  return null;
}

/** Copies a read-only imported calendar event into an ordinary, undoable plan block. */
export function copyIcsEventToPlan(day: LocalDate, start: number, end: number, title: string): string | null {
  if (!canEditLane(day, "plan")) {
    toast(laneError("plan"));
    return null;
  }
  const { block, changes } = createBlock({ day, layer: "plan", startMinute: start, endMinute: end, title }, env);
  if (!commitChecked(changes, "Copy calendar event to plan")) return null;
  select({ kind: "block", id: block.id });
  return block.id;
}

/** Double-click on empty space: a default-length block at the snapped slot. */
export function createDefaultAt(day: LocalDate, layer: Layer, minute: number): string | null {
  const { snapMinutes, defaultBlockMinutes } = state().settings;
  const start = Math.min(Math.floor(minute / snapMinutes) * snapMinutes, 1440 - defaultBlockMinutes);
  return createBlockAt(day, layer, Math.max(0, start), Math.min(1440, Math.max(0, start) + defaultBlockMinutes));
}

export function updateBlockFields(id: string, patch: BlockPatch, coalesceKey?: string): boolean {
  const b = blockById(id);
  if (!b) return false;
  if ((Object.keys(patch) as (keyof BlockPatch)[]).every((k) => b[k] === patch[k])) return true; // nothing changes
  if (!canEditLane(b.day, b.layer)) {
    toast(laneError(b.layer));
    return false;
  }
  return commitChecked(updateBlock(b, patch, env), "Edit block", coalesceKey);
}

export function resizeBlock(id: string, start: number, end: number): void {
  updateBlockFields(id, { startMinute: start, endMinute: end });
}

/**
 * A resize whose pointer went past 24:00 offers a continuation on the next day instead of
 * clamping silently: `overflowMinutes` (minutes past midnight) comes from the drag. Falls
 * back to an ordinary (clamped) resize if there's no overflow, or the next day's lane isn't
 * editable (locked, or a future Actual lane).
 */
export function resizeOrSplitAtMidnight(id: string, start: number, end: number, overflowMinutes?: number): void {
  const b = blockById(id);
  if (!b || !overflowMinutes || overflowMinutes < 1) {
    resizeBlock(id, start, end);
    return;
  }
  const nextDay = addDays(b.day, 1);
  if (!canEditLane(nextDay, b.layer)) {
    resizeBlock(id, start, end);
    toast("Can't split a block into tomorrow there; resized to end at midnight instead.");
    return;
  }
  if (!canEditLane(b.day, b.layer)) {
    toast(laneError(b.layer));
    return;
  }
  const { continuation, changes } = splitAtMidnight(b, start, overflowMinutes, env);
  if (commitChecked(changes, "Split at midnight")) {
    toast(`Split at midnight: the rest continues on ${nextDay}.`);
    select({ kind: "block", id: continuation.id });
  }
}

export function moveBlockTo(id: string, day: LocalDate, start: number, end: number, copy: boolean): void {
  const b = blockById(id);
  if (!b) return;
  if (!canEditLane(day, b.layer) || (!copy && !canEditLane(b.day, b.layer))) {
    toast(laneError(b.layer));
    return;
  }
  const { block, changes } = moveBlock(b, { day, startMinute: start, endMinute: end }, blocks(), env, { copy });
  if (commitChecked(changes, copy ? "Copy block" : "Move block")) select({ kind: "block", id: block.id });
}

export function removeBlock(id: string): void {
  const b = blockById(id);
  if (!b) return;
  if (!canEditLane(b.day, b.layer)) {
    toast(laneError(b.layer));
    return;
  }
  if (commitChecked(deleteBlock(b, blocks(), env), "Delete block")) forgetBlock(id);
}

/** After block `id` is deleted: drops the selection and closes the editor if they were on it. */
function forgetBlock(id: string): void {
  const sel = state().selection;
  if (sel?.kind === "block" && sel.id === id) select(null);
  const ed = useUi.getState().editing;
  if (ed?.ref.kind === "block" && ed.ref.id === id) closeEditor();
}

// --- ghosts & plan state ---------------------------------------------------

function planOf(planBlockId: string): Block | null {
  const p = blockById(planBlockId);
  return p && p.layer === "plan" ? p : null;
}

/** Turns a ghost into a linked actual block with `patch`. Returns the new block id. */
export function materialize(planBlockId: string, patch: BlockPatch, coalesceKey?: string): string | null {
  const plan = planOf(planBlockId);
  if (!plan) return null;
  if (!canEditLane(plan.day, "actual")) {
    toast(laneError("actual"));
    return null;
  }
  const { block, changes } = materializeGhost(plan, patch, env);
  if (!commitChecked(changes, "Log block", coalesceKey)) return null;
  select({ kind: "block", id: block.id });
  return block.id;
}

export function confirm(planBlockId: string): void {
  const plan = planOf(planBlockId);
  if (!plan) return;
  if (!canEditLane(plan.day, "actual")) {
    toast(laneError("actual"));
    return;
  }
  if (commitChecked(confirmGhost(plan, blocks(), env), "Confirm as planned")) select(null);
}

export function skip(planBlockId: string): void {
  const plan = planOf(planBlockId);
  if (plan && commitChecked(skipPlan(plan, env), "Skip")) select(null);
}

export function restore(planBlockId: string): void {
  const plan = planOf(planBlockId);
  if (plan) commitChecked(restorePlan(plan, env), "Restore");
}

export function confirmRestOfDay(day: LocalDate): void {
  if (!canEditLane(day, "actual")) {
    toast(laneError("actual"));
    return;
  }
  const changes = confirmRestOfDayChanges(day, blocks(), state().now, env);
  if (changes.length === 0) toast("Nothing left to confirm.");
  else commitChecked(changes, "Confirm rest of day");
}

export function copyPlanFrom(fromDay: LocalDate, toDay: LocalDate): void {
  if (!canEditLane(toDay, "plan")) {
    toast(laneError("plan"));
    return;
  }
  const changes = copyPlan(fromDay, toDay, blocks(), env);
  if (changes.length === 0) toast("That day has no plan to copy.");
  else commitChecked(changes, "Copy plan");
}

/**
 * Copies every day of `fromWeek` onto the same weekday of `toWeek`, in one undo step.
 * Locked and past target days are skipped (even if manually unlocked); a copied block
 * whose goal is archived as of `toWeek` has its goal cleared so `validateBlock` doesn't
 * reject the whole change.
 */
export function copyWeekPlan(fromWeek: LocalDate, toWeek: LocalDate): void {
  const now = state().now;
  const fromDays = weekDays(fromWeek);
  const toDays = weekDays(toWeek);
  const activeGoalIds = new Set(activeGoals(state().data, toWeek).map((g) => g.id));
  const all = blocks();
  const changes: ChangeSet = [];
  let eligibleDays = 0;
  for (let i = 0; i < 7; i++) {
    const toDay = toDays[i]!;
    if (toDay < now.day || isPlanLocked(toDay)) continue;
    eligibleDays++;
    for (const c of copyPlan(fromDays[i]!, toDay, all, env)) {
      if (c.op === "put" && c.table === "blocks" && c.row.goalId !== null && !activeGoalIds.has(c.row.goalId)) {
        changes.push(put("blocks", { ...c.row, goalId: null }));
      } else {
        changes.push(c);
      }
    }
  }
  if (eligibleDays === 0) {
    toast("No unlocked, upcoming days to copy into.");
    return;
  }
  if (changes.length === 0) toast("Last week has no plan to copy.");
  else if (commitChecked(changes, "Copy last week's plan")) {
    const n = changes.filter((c) => c.op === "put" && c.table === "blocks").length;
    toast(`Copied ${n} block${n === 1 ? "" : "s"} from last week.`, { action: { label: "Undo", onClick: undo } });
  }
}

/**
 * "Reschedule skipped → next week" on the Review page: copies every skipped plan block
 * across `fromWeek` onto `toDay` (a day the user chose), as one undo step. A copied block
 * whose goal is archived as of `toDay` has its goal cleared, as `copyWeekPlan` does.
 */
export function rescheduleSkippedTo(fromWeek: LocalDate, toDay: LocalDate): void {
  if (!canEditLane(toDay, "plan")) {
    toast(laneError("plan"));
    return;
  }
  const activeGoalIds = new Set(activeGoals(state().data, toDay).map((g) => g.id));
  const changes = rescheduleSkippedChanges(weekDays(fromWeek), toDay, blocks(), env).map((c) =>
    c.op === "put" && c.table === "blocks" && c.row.goalId !== null && !activeGoalIds.has(c.row.goalId)
      ? put("blocks", { ...c.row, goalId: null })
      : c,
  );
  if (changes.length === 0) toast("No skipped plan blocks to reschedule.");
  else commitChecked(changes, "Reschedule skipped");
}

// --- running timer -----------------------------------------------------------

/** True while a timer is running (and the block it extends still exists today). */
export function isTimerRunning(): boolean {
  const id = useUi.getState().runningBlockId;
  const b = id ? blockById(id) : undefined;
  return !!b && b.day === state().now.day;
}

/**
 * Starts an actual block from now to now+snap (optionally from a ghost's title/goal, to
 * "start this planned block now") and marks it as the running timer: the clock tick in
 * main.tsx extends its end to the current minute until `stopTimer` is called, or the day
 * rolls over (blocks never cross midnight).
 */
export function startTimer(from?: { title: string; goalId: string | null }): string | null {
  const { day, minute } = state().now;
  if (!canEditLane(day, "actual")) {
    toast(laneError("actual"));
    return null;
  }
  const end = Math.min(1440, minute + state().settings.snapMinutes);
  if (end <= minute) {
    toast("Can't start a timer this late in the day.");
    return null;
  }
  const { block, changes } = createBlock(
    { day, layer: "actual", startMinute: minute, endMinute: end, title: from?.title, goalId: from?.goalId },
    env,
  );
  if (!commitChecked(changes, "Start timer")) return null;
  useUi.setState({ runningBlockId: block.id });
  select({ kind: "block", id: block.id });
  return block.id;
}

/**
 * Logs `minutes` on a goal as an actual block today, as late as possible before now. Used by
 * quests and the quick log, where you say what you did, not when.
 *
 * The block goes in the latest gap before now that's free of other actual blocks, so the
 * timeline doesn't stack up and the day's total stays right. Failing that, it only avoids
 * the goal's own blocks: overlapping time counts once, so "Log 30m" would add less than 30.
 * With no gap that long (just after midnight), it ends now, or starts at midnight.
 */
export function logGoalTime(goalId: string, minutes: number): string | null {
  const { now, data } = state();
  const goal = data.goals[goalId];
  if (!goal) return null;
  const length = Math.max(1, Math.min(1440, Math.round(minutes)));
  const actuals = blocks().filter((b) => b.layer === "actual" && b.day === now.day);
  const taken = (bs: readonly Block[]) => bs.map((b) => ({ start: b.startMinute, end: b.endMinute }));
  const slot =
    latestFreeSlot(taken(actuals), length, now.minute) ??
    latestFreeSlot(taken(actuals.filter((b) => b.goalId === goalId)), length, now.minute);
  const start = slot?.start ?? Math.max(0, now.minute - length);
  const { block, changes } = createBlock(
    { day: now.day, layer: "actual", startMinute: start, endMinute: slot?.end ?? Math.min(1440, start + length), title: goal.name, goalId },
    env,
  );
  return commitChecked(changes, `Log ${goal.name}`) ? block.id : null;
}

/** The goal of the running timer's block, if a timer is running. */
export function runningGoalId(): string | null {
  const id = useUi.getState().runningBlockId;
  return id ? (blockById(id)?.goalId ?? null) : null;
}

/**
 * Stops the running timer, ending its block now. A timer's block starts a few minutes long
 * so it shows on the timeline; stopping early drops those minutes, since they never
 * happened. A timer stopped in the minute it started leaves nothing behind.
 */
export function stopTimer(): void {
  const id = useUi.getState().runningBlockId;
  if (!id) return;
  useUi.setState({ runningBlockId: null });
  const block = blockById(id);
  const { day, minute } = state().now;
  if (!block || block.day !== day) return;
  if (block.startMinute === minute) {
    if (commitChecked(deleteBlock(block, blocks(), env), "Cancel timer")) forgetBlock(id);
  } else if (block.startMinute < minute && block.endMinute > minute) {
    commitChecked(updateBlock(block, { endMinute: minute }, env), "Stop timer");
  }
}

/** Called from the clock tick: extends the running block's end to `now`, or stops it at midnight. */
export function extendRunningTimer(now: Now): void {
  const id = useUi.getState().runningBlockId;
  if (!id) return;
  const block = blockById(id);
  if (!block || block.day !== now.day) {
    // Deleted, or its day is over: stop tracking it and leave the block as it is.
    useUi.setState({ runningBlockId: null });
    return;
  }
  if (now.minute > block.endMinute) commit(updateBlock(block, { endMinute: Math.min(1440, now.minute) }, env), { noHistory: true });
}

// --- item-level helpers used by keyboard and menus -------------------------

export function intervalOfRef(ref: ItemRef): { start: number; end: number } | null {
  const b = blockById(ref.kind === "block" ? ref.id : ref.planBlockId);
  return b ? { start: b.startMinute, end: b.endMinute } : null;
}

/** Applies a patch to a block, or materializes a ghost with it. */
export function patchItem(ref: ItemRef, patch: BlockPatch, coalesceKey?: string): ItemRef | null {
  if (ref.kind === "block") return updateBlockFields(ref.id, patch, coalesceKey) ? ref : null;
  const id = materialize(ref.planBlockId, patch, coalesceKey);
  return id ? { kind: "block", id } : null;
}

export function setGoal(ref: ItemRef, goalId: string | null): ItemRef | null {
  return patchItem(ref, { goalId });
}

export function nudge(ref: ItemRef, delta: number): void {
  const iv = intervalOfRef(ref);
  if (!iv) return;
  const next = nudgeInterval(iv, delta);
  if (next.start !== iv.start || next.end !== iv.end) patchItem(ref, { startMinute: next.start, endMinute: next.end });
}

export function resizeItemBy(ref: ItemRef, delta: number): void {
  const iv = intervalOfRef(ref);
  if (!iv) return;
  const step = state().settings.snapMinutes;
  const next = resizeBy(iv, delta, step);
  if (next.end !== iv.end) patchItem(ref, { endMinute: next.end });
}

/** Delete key: deletes blocks, skips ghosts. */
// --- multi-select ----------------------------------------------------------

export function clearMulti(): void {
  if (useUi.getState().multiSelected.length > 0) useUi.setState({ multiSelected: [] });
}

/** Adds or removes a block from the multi-selection; the single selection joins it first. */
export function toggleMulti(id: string, before: Selection = state().selection): void {
  const sel = before;
  const current = useUi.getState().multiSelected;
  const base = current.length === 0 && sel?.kind === "block" ? [sel.id] : current;
  const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
  useUi.setState({ multiSelected: next });
  useStore.setState({ selection: null });
  closeEditor();
}

export function setSelectMode(on: boolean): void {
  useUi.setState({ selectMode: on, ...(on ? {} : { multiSelected: [] }) });
  if (on) {
    useStore.setState({ selection: null });
    closeEditor();
  }
}

/** Replaces (or, with `add`, extends) the multi-selection with `ids`. */
export function setMulti(ids: readonly string[], add = false): void {
  useUi.setState((s) => ({ multiSelected: add ? [...new Set([...s.multiSelected, ...ids])] : [...ids] }));
  useStore.setState({ selection: null });
  closeEditor();
}

/** Selects every block on the days the current view shows (Day: the cursor day; Week: the week). */
export function selectAllVisible(): void {
  const s = state();
  selectAllOn(s.view === "day" ? [s.cursor] : weekDays(weekStartOf(s.cursor, s.settings.weekStartDay)));
}

/** Multi-selects every block on `days` (both lanes), so one Delete can clear them. */
export function selectAllOn(days: readonly LocalDate[]): void {
  const set = new Set(days);
  const ids = blocks().filter((b) => set.has(b.day)).map((b) => b.id);
  useUi.setState({ multiSelected: ids });
  useStore.setState({ selection: null });
  closeEditor();
  if (ids.length === 0) toast("No blocks to select.");
}

/** Deletes every multi-selected block in one undo step (past plan locks don't apply: it's explicit, and undoable). */
export function deleteMulti(): void {
  const ids = useUi.getState().multiSelected;
  if (ids.length === 0) return;
  let data = state().data;
  const changes: ChangeSet = [];
  let removed = 0;
  for (const id of ids) {
    const b = data.blocks[id];
    if (!b) continue;
    const cs = deleteBlock(b, allBlocks(data.blocks), env);
    changes.push(...cs);
    data = applyChanges(data, cs);
    removed++;
  }
  if (removed > 0 && commitChecked(changes, `Delete ${removed} block${removed === 1 ? "" : "s"}`)) {
    useUi.setState({ multiSelected: [] });
    closeEditor();
    toast(`Deleted ${removed} block${removed === 1 ? "" : "s"}.`);
  }
}

export function deleteItem(ref: ItemRef): void {
  if (ref.kind === "ghost") skip(ref.planBlockId);
  else removeBlock(ref.id);
}

export function undo(): void {
  closeEditor();
  const label = storeUndo();
  if (label) toast(`Undid: ${label}`, { duration: 1500 });
}

export function redo(): void {
  closeEditor();
  const label = storeRedo();
  if (label) toast(`Redid: ${label}`, { duration: 1500 });
}
