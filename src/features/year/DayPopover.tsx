/**
 * One day's line: type it and press Enter (or click away) to keep it, Esc to leave it as it
 * was. Below, what the day offers in one click: its rarest events and blocks.
 */
import { useEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cleanHighlight, HIGHLIGHT_MAX } from "@/domain/highlights";
import type { LocalDate } from "@/domain/types";
import { cn } from "@/lib/utils";
import { setHighlight, useHighlight, useSuggestions } from "@/state/highlightCommands";
import { useStore } from "@/state/store";
import { NO_GOAL_COLOR } from "../timeline/BlockView";
import { longDay } from "./format";

const GHOST_XS =
  "inline-flex shrink-0 items-center justify-center rounded-[min(var(--radius-md),10px)] border border-transparent font-medium whitespace-nowrap h-6 gap-1 px-2 text-xs hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 outline-none";
const FIELD =
  "field-sizing-content block w-full min-w-0 resize-none rounded-lg border border-input bg-transparent px-2.5 py-[5px] text-sm leading-5 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";
const SUGG = "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent";

/** Characters left are shown from here on. */
const COUNT_FROM = HIGHLIGHT_MAX - 40;

export function DayPopover({ day, anchor, year, onClose }: { day: LocalDate; anchor: HTMLElement; year: number; onClose: () => void }) {
  const existing = useHighlight(day);
  const goals = useStore((s) => s.data.goals);
  const suggestions = useSuggestions(day);
  const [draft, setDraft] = useState(existing?.text ?? "");
  const draftRef = useRef(draft);
  const anchorRef = useRef(anchor);
  /** Set when the popover closes without keeping the draft (Esc, a suggestion, Remove). */
  const settled = useRef(false);

  // Clicking another day (or leaving the year) replaces this popover: keep what was typed.
  useEffect(
    () => () => {
      if (!settled.current) setHighlight(day, draftRef.current);
    },
    [day],
  );

  const finish = (keep: boolean) => {
    if (settled.current) return;
    settled.current = true;
    if (keep) setHighlight(day, draft);
    onClose();
  };
  const pick = (text: string, goalId: string | null) => {
    settled.current = true;
    setHighlight(day, text, goalId);
    onClose();
  };

  const length = [...draft].length;
  const q = cleanHighlight(draft).toLowerCase();
  const shown = suggestions.filter((s) => s.text.toLowerCase() !== (existing?.text ?? "").toLowerCase() && (q === "" || s.text.toLowerCase().includes(q)));

  return (
    <Popover open onOpenChange={(o) => !o && finish(true)}>
      <PopoverAnchor virtualRef={anchorRef} />
      <PopoverContent
        aria-label={longDay(day, year)}
        role="dialog"
        side="bottom"
        align="center"
        collisionPadding={8}
        className="w-80 gap-2"
        onEscapeKeyDown={(e) => {
          e.preventDefault();
          finish(false);
        }}
        onInteractOutside={(e) => {
          // A click on this day's own number keeps it open; the click itself does nothing.
          if (e.target instanceof Node && anchor.contains(e.target)) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex h-6 items-center">
          <p className="mr-auto truncate pl-0.5 font-medium">{longDay(day, year)}</p>
          {existing && (
            <button type="button" className={cn(GHOST_XS, "text-muted-foreground")} onClick={() => pick("", null)}>
              Remove
            </button>
          )}
          <button
            type="button"
            className={cn(GHOST_XS, "-mr-1")}
            onClick={() => {
              finish(true);
              useStore.setState({ view: "day", cursor: day, selection: null });
            }}
          >
            Open day
          </button>
        </div>
        <div className="relative">
          <textarea
            autoFocus
            rows={1}
            aria-label="Worth remembering"
            placeholder="What was worth remembering?"
            value={draft}
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            onChange={(e) => {
              draftRef.current = e.target.value.replace(/\n/g, " ");
              setDraft(draftRef.current);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                finish(true);
              }
            }}
            className={cn(FIELD, length >= COUNT_FROM && "pr-16")}
          />
          {length >= COUNT_FROM && (
            <span className={cn("absolute right-2.5 bottom-1.5 text-xs tabular-nums", length > HIGHLIGHT_MAX ? "text-destructive" : "text-muted-foreground")}>
              {length}/{HIGHLIGHT_MAX}
            </span>
          )}
        </div>
        {shown.length > 0 && (
          <div className="-mx-0.5 flex flex-col" role="group" aria-label="Suggestions">
            {shown.map((s) => (
              <button key={s.text} type="button" className={SUGG} onClick={() => pick(s.text, s.goalId)}>
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: (s.goalId && goals[s.goalId]?.color) || NO_GOAL_COLOR }} />
                <span className="truncate">{s.text}</span>
                {s.detail && <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{s.detail}</span>}
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
