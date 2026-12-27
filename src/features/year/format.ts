import { MONTH_LONG, parseLocalDate, weekdayLong, weekdayShort } from "@/domain/time/localDate";
import type { LocalDate } from "@/domain/types";

/** "Sunday 15 November", with the year when it isn't `year`. */
export function longDay(day: LocalDate, year: number): string {
  const { y, m, d } = parseLocalDate(day);
  return `${weekdayLong(day)} ${d} ${MONTH_LONG[m - 1]}${y === year ? "" : ` ${y}`}`;
}

/** "Sat 14 November", with the year when it isn't `year`. */
export function shortDay(day: LocalDate, year: number): string {
  const { y, m, d } = parseLocalDate(day);
  return `${weekdayShort(day)} ${d} ${MONTH_LONG[m - 1]}${y === year ? "" : ` ${y}`}`;
}
