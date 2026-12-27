/**
 * Deterministic demo data for development (`?seed=demo`): the previous and current week
 * relative to `now`, with goals Thesis ≥15h, Exercise ≥5h, Social ≤3h and every plan
 * state (done, adjusted, skipped, unconfirmed, pending) represented, plus a year of highlights.
 */
import { addDays, addMonths, weekDays, weekStartOf } from "@/domain/time/localDate";
import type { Block, ChecklistItem, DayQuests, ExportData, Goal, Highlight, LocalDate, Now, WeekTarget } from "@/domain/types";

const T0 = 1_760_000_000_000;
const h = (hours: number) => Math.round(hours * 60);

export function demoSeed(now: Now): ExportData {
  let n = 0;
  const id = (p: string) => `seed-${p}-${++n}`;

  const goal = (
    key: string,
    name: string,
    color: string,
    kind: Goal["kind"],
    sortOrder: number,
    activeDays = 127,
  ): Goal => ({
    id: `seed-goal-${key}`,
    name,
    color,
    kind,
    trackBy: "time",
    activeDays,
    stat: null,
    sortOrder,
    archivedOn: null,
    createdAt: T0,
    updatedAt: T0,
  });
  // Thesis is a weekday goal: 15 h over Mon–Fri is a 3 h/day pace.
  const thesis = goal("thesis", "Thesis", "#2563eb", "min", 0, 0b0111110);
  const exercise = goal("exercise", "Exercise", "#059669", "min", 1);
  const social = goal("social", "Social", "#e11d48", "max", 2);
  // Errands has no time target: it's judged by its outcomes.
  const errands = goal("errands", "Errands", "#7c3aed", "min", 3);

  const thisWeek = weekStartOf(now.day, 1);
  const lastWeek = addDays(thisWeek, -7);

  const targets: WeekTarget[] = [
    { goalId: thesis.id, weekStart: lastWeek, targetMinutes: h(15), targetCount: null, updatedAt: T0 },
    { goalId: exercise.id, weekStart: lastWeek, targetMinutes: h(5), targetCount: null, updatedAt: T0 },
    { goalId: social.id, weekStart: lastWeek, targetMinutes: h(3), targetCount: null, updatedAt: T0 },
  ];

  const blocks: Block[] = [];
  const plan = (day: LocalDate, start: number, end: number, g: Goal | null, title: string): Block => {
    const b: Block = {
      id: id("p"),
      day,
      layer: "plan",
      startMinute: start,
      endMinute: end,
      title,
      goalId: g?.id ?? null,
      notes: "",
      planBlockId: null,
      skipped: false,
      routineId: null,
      createdAt: T0,
      updatedAt: T0,
    };
    blocks.push(b);
    return b;
  };
  const actual = (p: Block | null, patch: Partial<Block> & { day?: LocalDate } = {}): Block => {
    const b: Block = {
      id: id("a"),
      day: p?.day ?? patch.day!,
      layer: "actual",
      startMinute: p?.startMinute ?? 0,
      endMinute: p?.endMinute ?? 60,
      title: p?.title ?? "",
      goalId: p?.goalId ?? null,
      notes: "",
      planBlockId: p?.id ?? null,
      skipped: false,
      routineId: null,
      createdAt: T0,
      updatedAt: T0,
      ...patch,
    };
    blocks.push(b);
    return b;
  };
  const skip = (p: Block) => {
    p.skipped = true;
  };

  /** A typical weekday plan. Returns the plan blocks by role. */
  const weekday = (day: LocalDate, i: number) => ({
    gym: i % 2 === 0 ? plan(day, h(7), h(8), exercise, "Gym") : null,
    deep1: plan(day, h(9), h(11), thesis, "Thesis: writing"),
    lunch: plan(day, h(12), h(13), null, "Lunch"),
    deep2: plan(day, h(14), h(16), thesis, "Thesis: experiments"),
    social: i === 4 ? plan(day, h(19), h(22), social, "Dinner with friends") : null,
  });

  // Last week (past): Thesis met, Exercise missed, Social over.
  weekDays(lastWeek).forEach((day, i) => {
    if (i < 5) {
      const p = weekday(day, i);
      if (p.gym && i === 2) skip(p.gym);
      else if (p.gym) actual(p.gym, i === 4 ? { endMinute: h(7.5) } : {});
      actual(p.deep1, i === 1 ? { startMinute: h(9.25) } : {});
      actual(p.lunch);
      actual(p.deep2, i === 3 ? { endMinute: h(17) } : {});
      if (p.social) actual(p.social, { endMinute: h(23) });
    } else if (i === 5) {
      const run = plan(day, h(10), h(11), exercise, "Long run");
      actual(run, { endMinute: h(11.5) });
      actual(null, { day, startMinute: h(18), endMinute: h(20), title: "Board games", goalId: social.id });
      actual(null, { day, startMinute: h(13), endMinute: h(16), title: "Thesis catch-up", goalId: thesis.id });
    }
  });

  // This week: past days corrected (one left unconfirmed), today partly done, future planned.
  const yesterday = addDays(now.day, -1);
  weekDays(thisWeek).forEach((day, i) => {
    if (i >= 5) {
      if (i === 5) {
        plan(day, h(10), h(12), exercise, "Long run");
        plan(day, h(18), h(20), social, "Party");
      }
      return;
    }
    const p = weekday(day, i);
    if (day < now.day) {
      if (p.gym) actual(p.gym);
      actual(p.deep1, i === 0 ? { endMinute: h(10.5) } : {}); // adjusted
      actual(p.lunch);
      if (day === yesterday) {
        // deep2 left unconfirmed; an unplanned call instead
        actual(null, { day, startMinute: h(16.5), endMinute: h(17.5), title: "Call with advisor", goalId: thesis.id });
      } else {
        skip(p.deep2);
      }
    } else if (day === now.day) {
      if (p.gym) actual(p.gym); // done; 9–11 stays an unconfirmed ghost for the confirm demo
    }
  });

  const item = (g: Goal, week: LocalDate, text: string, done: boolean, sortOrder: number): ChecklistItem => ({
    id: id("c"),
    goalId: g.id,
    weekStart: week,
    text,
    done,
    sortOrder,
    carriedFromId: null,
    createdAt: T0,
    updatedAt: T0,
  });
  const checklistItems = [
    item(thesis, lastWeek, "Draft chapter 3 outline", true, 0),
    item(thesis, lastWeek, "Run baseline experiments", false, 1),
    item(exercise, lastWeek, "Three gym sessions", false, 0),
    item(errands, lastWeek, "Renew passport", true, 0),
    item(errands, lastWeek, "Car service", true, 1),
    item(errands, lastWeek, "Dentist appointment", false, 2),
    item(thesis, thisWeek, "Write related-work section", false, 0),
    item(thesis, thisWeek, "Send draft to advisor", false, 1),
    item(exercise, thisWeek, "Long run on Saturday", false, 0),
    item(errands, thisWeek, "Book flights", true, 0),
    item(errands, thisWeek, "Return library books", false, 1),
  ];

  // Quests for the last ten days and today: Thesis on its weekdays, Exercise every day.
  // Whether each was cleared follows from the blocks above, so the streak tells their story.
  const dayQuests: DayQuests[] = [];
  for (let d = addDays(now.day, -10); d <= now.day; d = addDays(d, 1)) {
    if (d < lastWeek) continue;
    const weekdayIndex = weekDays(weekStartOf(d, 1)).indexOf(d);
    const items = weekdayIndex < 5 ? [{ goalId: thesis.id, minutes: 90 }, { goalId: exercise.id, minutes: 45 }] : [{ goalId: exercise.id, minutes: 60 }];
    dayQuests.push({ day: d, items, rerolled: [], recappedAt: d < now.day ? T0 : null, createdAt: T0, updatedAt: T0 });
  }

  // A year worth looking back on. Nothing for today: that one is for whoever is trying the app.
  const highlight = (day: LocalDate, text: string, g: Goal | null = null): Highlight => ({
    day,
    text,
    goalId: g?.id ?? null,
    createdAt: T0,
    updatedAt: T0,
  });
  const ago = (days: number) => addDays(now.day, -days);
  const highlights: Highlight[] = [
    highlight(ago(2), "Finished the related-work section", thesis),
    highlight(ago(4), "Board games until midnight", social),
    highlight(ago(9), "Ran 10 km for the first time", exercise),
    highlight(ago(14), "Advisor said yes to the new plan", thesis),
    highlight(ago(20), "Dinner at the new place by the river", social),
    highlight(ago(27), "Passport renewed", errands),
    highlight(addMonths(now.day, -1), "Results reproduced on the first try", thesis),
    highlight(ago(41), "Cooked for eight people", social),
    highlight(ago(47), "Moved into the new flat"),
    highlight(ago(48), "First breakfast in the new kitchen"),
    highlight(ago(55), "Personal best on the bench", exercise),
    highlight(ago(62), "Gave a talk without notes", thesis),
    highlight(ago(69), "Concert with the whole group", social),
    highlight(ago(76), "Swam in the sea before breakfast", exercise),
    highlight(ago(83), "Read a whole book in one day"),
    highlight(addMonths(now.day, -3), "Chapter two sent off", thesis),
    highlight(ago(99), "Cycled to the coast and back", exercise),
    highlight(ago(108), "Birthday picnic in the park", social),
    highlight(ago(115), "Fixed the old bike", errands),
    highlight(ago(121), "Paper accepted", thesis),
    highlight(ago(122), "Slept until noon, no regrets"),
    highlight(ago(133), "Weekend in the mountains", social),
    highlight(ago(146), "Found the bug that cost two weeks", thesis),
    highlight(ago(157), "Half marathon in 1:58", exercise),
    highlight(ago(168), "Taught a friend to drive", social),
    highlight(ago(176), "Submitted the paper", thesis),
    highlight(addMonths(now.day, -6), "Met the neighbours' new puppy"),
    highlight(ago(196), "Learned to make fresh pasta"),
    highlight(ago(207), "Climbed the hard route at last", exercise),
    highlight(ago(219), "Night train to see an old friend", social),
    highlight(ago(231), "First experiment that worked", thesis),
    highlight(ago(243), "Taxes done, two weeks early", errands),
    highlight(ago(252), "Got the scholarship", thesis),
    highlight(ago(264), "Hiked above the clouds", exercise),
    highlight(ago(277), "Karaoke, all four hours of it", social),
    highlight(ago(288), "Joined the gym", exercise),
    highlight(ago(301), "Surprise party for a friend", social),
    highlight(ago(322), "Picked the thesis topic", thesis),
    highlight(ago(340), "Watched the sunrise from the roof"),
    highlight(addMonths(now.day, -12), "First day in the lab", thesis),
    highlight(ago(389), "Said goodbye to the old city"),
  ];

  return {
    settings: [],
    goals: [thesis, exercise, social, errands],
    weekTargets: targets,
    checklistItems,
    templates: [],
    routines: [],
    blocks,
    weekNotes: [{ weekStart: lastWeek, text: "Good focus week; gym slipped midweek.", updatedAt: T0 }],
    calendarSubscriptions: [],
    dayQuests,
    highlights,
  };
}

export const EMPTY_DATA: ExportData = {
  settings: [],
  goals: [],
  weekTargets: [],
  checklistItems: [],
  templates: [],
  routines: [],
  blocks: [],
  weekNotes: [],
  calendarSubscriptions: [],
  dayQuests: [],
  highlights: [],
};
