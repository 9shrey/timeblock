# Year view: design and remaining work

Temporary working notes for the `year-throwback` branch. Delete this folder when the work is done.

**Goal:** make the app extremely usable, add a year throwback showing the special thing done each
day, and improve the UI without clogging it. No new tabs, no heatmap, no extra analytics screens.

## The design
Each month is a line of quiet day numbers. A day with a highlight shows its words in place.
Layout was measured in WebKitGTK; at 1280x860 the year usually fits one screen up to about 50 highlights.

| File | Shows |
|---|---|
| `f40.png`, `f40s.png` | 40 highlights at 1280x860 and 960x640 |
| `f0.png`, `f0s.png` | empty year at both sizes |
| `p_sugg.png`, `p_empty.png` | day popover with and without suggestions |
| `view.js` | exact Tailwind classes for the page, entry line, month rows and days |
| `parts.js` | exact Tailwind classes for the popover |

The JS files are reference markup, not code to import.

## Already on the branch
Highlights storage (migration 0009), `src/domain/highlights.ts`, `src/domain/time/parseDay.ts`,
`src/state/highlightCommands.ts`, `src/features/goals/QuickStart.tsx` (not wired in), and fixes to
undo, routines, quests and shortcuts. `"year"` is in `CalendarView`, but nothing renders it.

## To build
1. **Year view**, the 4th calendar mode (key `y`). Clicking a past day opens a popover with one line
   of text (Enter or click-away saves, Esc cancels), one-click suggestions and Open day. Entry line
   "14 mar moved into the new flat" with a live date preview, a warning before replacing, and future
   dates refused. Arrow keys move focus, not the store cursor (cursor changes write routines). Wire
   TopBar, `stepCursor` (12 months), Shell, NavRail's `Exclude` type, the palette and the shortcuts
   sheet. Hide the calendar menu and budget panel in Year.
2. **Quests:** a "today's highlight" field with suggestions, a throwback line from `memoryFor`, and
   `QuickStart` when there are no goals (also on empty Goals).
3. **Block menu:** "Make it the day's highlight".
4. **Month view:** past days show logged time, future days the plan, highlight on top, plain totals
   instead of "P 6h · A 6h".
5. **Goal dialog:** name, hours and colour first, the rest folded. It is taller than 960x640 today.
   Check the shortcuts sheet at that size too.
6. **Small fixes:** Undo on "Logged" toasts, swap button always visible, Ctrl+K understands "gym 45",
   "start gym" and "14 mar", arrow keys in segmented controls, sentence-case labels.
7. CHANGELOG (Unreleased), README, unit tests, e2e helpers and specs.

## Rules
- Every write goes through `commit(ChangeSet)`; `src/domain` stays pure. XP is derived, never stored.
- Design for 1280x860 and the 960x640 minimum, light and dark.
- This branch moves the database to schema v9, which release 0.5.0 refuses to open. Use the browser
  build (`npm run dev`, `?seed=demo`, `?reset=1`) or the isolated e2e, never a real database.

## Verify
`npm run lint`, `npm test`, `npm run test:tz`, `npm run e2e:build && npm run e2e`, and a browser check
in light and dark at both sizes, including the empty state and keyboard use.
