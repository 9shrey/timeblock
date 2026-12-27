/**
 * Dates the way people type them, at the start of a line: "14 mar", "March 14th, 2025",
 * "2026-03-14", "yesterday", "friday". Never guesses: text without a date gives null.
 */
import type { LocalDate } from "../types";
import { addDays, dayOfWeek, formatYMD, isLocalDate, MONTH_LONG, parseLocalDate, WEEKDAY_LONG } from "./localDate";

const END = "(?=[\\s,:]|$)";
const YEAR = "(?:,?\\s+((?:19|20)\\d{2}))?";
const ISO_RE = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})${END}`);
/** "14 mar", "14th of March 2025", "14mar" */
const DAY_FIRST_RE = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?([a-z]{3,9})\\.?${YEAR}${END}`, "i");
/** "mar 14", "March 14th, 2025" */
const MONTH_FIRST_RE = new RegExp(`^([a-z]{3,9})\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?${YEAR}${END}`, "i");
const WORD_RE = new RegExp(`^(?:last\\s+)?([a-z]+)${END}`, "i");

/** 1–12 for a month's name or its first letters (at least three), else null. */
function monthNumber(word: string): number | null {
  const w = word.toLowerCase();
  const i = w === "sept" ? 8 : MONTH_LONG.findIndex((m) => m.toLowerCase().startsWith(w));
  return i < 0 ? null : i + 1;
}

/** 1–12 when the whole of `text` is a month's name or its first three letters or more, else null. */
export function monthFromName(text: string): number | null {
  const w = text.trim().replace(/\.$/, "");
  return /^[a-z]{3,9}$/i.test(w) ? monthNumber(w) : null;
}

/** A day named by a word; a weekday is the latest one, today included ("last friday" is never today). */
function namedDay(word: string, today: LocalDate, last: boolean): LocalDate | null {
  if (!last && word === "today") return today;
  if (!last && word === "yesterday") return addDays(today, -1);
  if (!last && word === "tomorrow") return addDays(today, 1);
  const weekday = WEEKDAY_LONG.findIndex((d) => d.toLowerCase() === word);
  if (weekday < 0) return null;
  const back = (dayOfWeek(today) - weekday + 7) % 7;
  return addDays(today, -(last && back === 0 ? 7 : back));
}

export interface LeadingDay {
  day: LocalDate;
  /** What follows the date, trimmed. */
  rest: string;
}

/** The date `text` starts with. One without a year is in `year` (today's by default). */
export function parseLeadingDay(text: string, today: LocalDate, year: number = parseLocalDate(today).y): LeadingDay | null {
  const s = text.trim();
  const found = (day: LocalDate, length: number): LeadingDay | null =>
    isLocalDate(day) ? { day, rest: s.slice(length).replace(/^[\s,:–—-]+/, "").trimEnd() } : null;

  const iso = ISO_RE.exec(s);
  if (iso) return found(iso[1]!, iso[0].length);

  const dayFirst = DAY_FIRST_RE.exec(s);
  const monthFirst = dayFirst ? null : MONTH_FIRST_RE.exec(s);
  const match = dayFirst ?? monthFirst;
  if (match) {
    const [d, month] = dayFirst ? [match[1]!, match[2]!] : [match[2]!, match[1]!];
    const m = monthNumber(month);
    if (m !== null) return found(formatYMD({ y: match[3] ? Number(match[3]) : year, m, d: Number(d) }), match[0].length);
  }

  const word = WORD_RE.exec(s);
  const day = word && namedDay(word[1]!.toLowerCase(), today, /^last\s/i.test(s));
  return day ? found(day, word[0].length) : null;
}
