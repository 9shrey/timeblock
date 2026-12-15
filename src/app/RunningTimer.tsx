/**
 * The running timer in the top bar, on every view: what it's on, how long it has run, and a
 * way to stop it. A timer started from the tray or on a goal that isn't today's quest would
 * otherwise only show in the window title.
 */
import { Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDuration } from "@/domain/time/localDate";
import { stopTimer } from "@/state/commands";
import { useStore } from "@/state/store";
import { useUi } from "@/state/ui";

export function RunningTimer() {
  const id = useUi((s) => s.runningBlockId);
  const block = useStore((s) => (id ? s.data.blocks[id] : undefined));
  const goal = useStore((s) => (block?.goalId ? s.data.goals[block.goalId] : undefined));
  const now = useStore((s) => s.now);
  if (!block || block.day !== now.day) return null;

  const name = block.title.trim() || goal?.name || "Untitled";
  const elapsed = Math.max(0, Math.min(block.endMinute, now.minute) - block.startMinute);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="sm" className="mr-1" onClick={stopTimer} aria-label={`Stop the timer on ${name}, running ${formatDuration(elapsed)}`}>
          <span
            aria-hidden
            className="size-2 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
            style={{ backgroundColor: goal?.color ?? "var(--muted-foreground)" }}
          />
          <span className="max-w-40 truncate">{name}</span>
          <span className="text-muted-foreground tabular-nums">{formatDuration(elapsed)}</span>
          <Square className="fill-current" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Stop the timer; the time stays logged</TooltipContent>
    </Tooltip>
  );
}
