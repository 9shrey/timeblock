import { useState } from "react";
import type { Bucket, BucketUnit } from "@/domain/stats/periods";
import { formatDateLong, formatDayLabel, formatDuration, parseLocalDate, weekdayShort } from "@/domain/time/localDate";
import type { Goal, LocalDate } from "@/domain/types";
import { cn } from "@/lib/utils";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const PLOT_HEIGHT = 160;

/** A round number of hours just above `minutes`, for the top gridline. */
export function niceCeilMinutes(minutes: number): number {
  const hours = Math.max(1, minutes / 60);
  const pow = 10 ** Math.floor(Math.log10(hours));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * pow >= hours)! * pow;
  return step * 60;
}

function bucketName(b: Bucket, unit: BucketUnit): string {
  if (unit === "day") return formatDayLabel(b.from);
  if (unit === "week") return `Week of ${formatDateLong(b.from)}`;
  const { y, m } = parseLocalDate(b.from);
  return `${MONTH_SHORT[m - 1]} ${y}`;
}

/** Axis labels per bar, "" where labels would crowd. */
export function tickLabels(buckets: readonly Bucket[], unit: BucketUnit): string[] {
  const n = buckets.length;
  return buckets.map((b, i) => {
    const { y, m, d } = parseLocalDate(b.from);
    const month = MONTH_SHORT[m - 1]!;
    if (unit === "day") {
      if (n <= 7) return weekdayShort(b.from);
      if (i === 0 || d === 1) return `${d} ${month}`;
      if (n <= 14) return String(d);
      // Every 5th day, but not right after a "14 Dec"-style label.
      return d % 5 === 0 && d - parseLocalDate(buckets[0]!.from).d > 3 ? String(d) : "";
    }
    if (unit === "week") return i % Math.ceil(n / 7) === 0 ? `${d} ${month}` : "";
    if (n <= 12) return month;
    return i % Math.ceil(n / 8) === 0 ? (m === 1 || i === 0 ? `${month} ${String(y).slice(2)}` : month) : "";
  });
}

function Tooltip({ bucket, unit, goals, left }: { bucket: Bucket; unit: BucketUnit; goals: Readonly<Record<string, Goal>>; left: number }) {
  const rows = [...bucket.byGoal].filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
  return (
    <div
      className="pointer-events-none absolute bottom-full z-10 mb-2 w-max max-w-60 -translate-x-1/2 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      style={{ left: `clamp(7rem, ${left}%, calc(100% - 7rem))` }}
    >
      <p className="font-medium">{bucketName(bucket, unit)}</p>
      <p className="text-muted-foreground tabular-nums">{bucket.minutes > 0 ? `${formatDuration(bucket.minutes)} logged` : "Nothing logged"}</p>
      {rows.length > 0 && (
        <ul className="mt-1.5 grid gap-0.5">
          {rows.map(([goalId, m]) => (
            <li key={goalId} className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-full" style={{ background: goals[goalId]?.color }} />
              <span className="min-w-0 flex-1 truncate">{goals[goalId]?.name ?? "Deleted goal"}</span>
              <span className="tabular-nums">{formatDuration(m)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Time logged per day, week or month as plain bars on one shared scale, with the goals
 * behind each bar on hover. Bars still in the future are left empty; a past bucket with
 * nothing logged gets a hairline so "nothing" reads differently from "not yet".
 */
export function ActivityChart({ buckets, unit, goals, today }: { buckets: readonly Bucket[]; unit: BucketUnit; goals: Readonly<Record<string, Goal>>; today: LocalDate }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceCeilMinutes(Math.max(0, ...buckets.map((b) => b.minutes)));
  const n = buckets.length;
  const gap = n > 40 ? 1 : n > 14 ? 2 : 6;
  const ticks = tickLabels(buckets, unit);

  return (
    <figure className="m-0">
      <div className="relative" onMouseLeave={() => setHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2" aria-hidden>
          <span className="text-[11px] text-muted-foreground tabular-nums">{formatDuration(max)}</span>
          <span className="h-px flex-1 border-t border-dashed border-foreground/10" />
        </div>
        <div className="flex items-end border-b border-foreground/15 pt-6" style={{ height: PLOT_HEIGHT + 24, gap }} aria-hidden>
          {buckets.map((b, i) => {
            const h = b.minutes > 0 ? Math.max(3, (b.minutes / max) * PLOT_HEIGHT) : 0;
            const current = b.from <= today && b.to >= today;
            return (
              <div key={b.from} className="flex h-full min-w-0 flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
                {b.minutes > 0 ? (
                  <div
                    className={cn(
                      "w-full max-w-10 rounded-t-[4px] transition-colors",
                      hover === i ? "bg-foreground/90" : current ? "bg-foreground/70" : "bg-foreground/45",
                    )}
                    style={{ height: h }}
                  />
                ) : (
                  !b.future && <div className="h-0.5 w-full max-w-10 rounded-full bg-foreground/15" />
                )}
              </div>
            );
          })}
        </div>
        {hover !== null && buckets[hover] && <Tooltip bucket={buckets[hover]} unit={unit} goals={goals} left={((hover + 0.5) / n) * 100} />}
        <div className="mt-1.5 flex" style={{ gap }} aria-hidden>
          {buckets.map((b, i) => (
            <span key={b.from} className="min-w-0 flex-1 overflow-visible text-center text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
              {ticks[i]}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>Time logged per {unit}</caption>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.from}>
              <th scope="row">{bucketName(b, unit)}</th>
              <td>{b.future ? "not yet" : formatDuration(b.minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
