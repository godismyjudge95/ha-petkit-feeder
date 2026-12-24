// Times, dates and numbers in Home Assistant's locale. Times are in Home
// Assistant's time zone: the meals are, so a feed at a meal's time reads the
// same as the meal on any screen.
import type { HaLocale } from "./ha-types";
import type { MassUnit } from "./types";
import { decimals, toUser } from "./units";

const DAY = 86400;

/** The locale for numbers, from Home Assistant's number format. */
export function numberLocale(locale: HaLocale | undefined): string | undefined {
  switch (locale?.number_format) {
    case "comma_decimal":
      return "en-US";
    case "decimal_comma":
      return "de-DE";
    case "space_comma":
      return "fr-FR";
    case "system":
      return undefined;
    default:
      return locale?.language;
  }
}

/** True for a 12-hour clock, from Home Assistant's time format. */
export function uses12h(locale: HaLocale | undefined): boolean {
  const probe = (lang: string | undefined) =>
    new Intl.DateTimeFormat(lang, { hour: "numeric" }).resolvedOptions().hourCycle?.startsWith("h1") ?? false;
  switch (locale?.time_format) {
    case "12":
      return true;
    case "24":
      return false;
    case "system":
      return probe(undefined);
    default:
      return probe(locale?.language);
  }
}

/** "08:05" → minutes after midnight. */
export function minutesOf(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes after midnight → "08:05". */
export function hmOf(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Formatters for one locale and time zone. Build one per change of either. */
export class Format {
  readonly hour12: boolean;
  private readonly lang: string | undefined;
  private readonly clockFmt: Intl.DateTimeFormat;
  private readonly hmFmt: Intl.DateTimeFormat;
  private readonly dateKeyFmt: Intl.DateTimeFormat;
  private readonly weekdayFmt: Intl.DateTimeFormat;
  private readonly dayFmt: Intl.DateTimeFormat;
  private readonly longDayFmt: Intl.DateTimeFormat;
  private readonly numbers = new Map<number, Intl.NumberFormat>();
  private readonly numLocale: string | undefined;
  private readonly grouping: boolean;

  constructor(
    locale: HaLocale | undefined,
    readonly timeZone: string,
  ) {
    this.lang = locale?.language;
    this.hour12 = uses12h(locale);
    const cycle = this.hour12 ? "h12" : "h23";
    this.clockFmt = new Intl.DateTimeFormat(this.lang, { hour: "numeric", minute: "2-digit", hourCycle: cycle, timeZone });
    this.hmFmt = new Intl.DateTimeFormat(this.lang, { hour: "numeric", minute: "2-digit", hourCycle: cycle, timeZone: "UTC" });
    this.dateKeyFmt = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
    this.weekdayFmt = new Intl.DateTimeFormat(this.lang, { weekday: "short", timeZone: "UTC" });
    this.dayFmt = new Intl.DateTimeFormat(this.lang, { month: "short", day: "numeric", timeZone: "UTC" });
    this.longDayFmt = new Intl.DateTimeFormat(this.lang, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
    this.numLocale = numberLocale(locale);
    this.grouping = locale?.number_format !== "none";
  }

  /** A Unix time as a clock time: "8:01 PM" or "20:01". */
  clock(t: number): string {
    return this.clockFmt.format(t * 1000);
  }

  /** A meal's "HH:MM" as a clock time. */
  hm(hm: string): string {
    const minutes = minutesOf(hm);
    return this.hmFmt.format(Date.UTC(2000, 0, 3, Math.floor(minutes / 60), minutes % 60));
  }

  /** The local date of a Unix time: "2026-12-24". */
  dateKey(t: number): string {
    return this.dateKeyFmt.format(t * 1000);
  }

  /** "Mon" … "Sun" for a weekday, Monday 0. */
  weekday(day: number): string {
    // 2001-01-01 was a Monday.
    return this.weekdayFmt.format(Date.UTC(2001, 0, 1 + day));
  }

  /** The weekday of a "YYYY-MM-DD" date, Monday 0. */
  weekdayOf(date: string): number {
    return (utcOf(date).getUTCDay() + 6) % 7;
  }

  /** "Dec 22" */
  day(date: string): string {
    return this.dayFmt.format(utcOf(date));
  }

  /** "Tuesday, December 22" */
  longDay(date: string): string {
    return this.longDayFmt.format(utcOf(date));
  }

  /** A time today as "8:00 PM", tomorrow as "Tomorrow 8:00 PM", later as "Thu 8:00 PM". */
  when(t: number, now: number): string {
    const today = this.dateKey(now);
    const date = this.dateKey(t);
    if (date === today) return this.clock(t);
    if (date === addDays(today, 1)) return `Tomorrow ${this.clock(t)}`;
    if (date === addDays(today, -1)) return `Yesterday ${this.clock(t)}`;
    if (t - now < 6 * DAY && t > now) return `${this.weekday(this.weekdayOf(date))} ${this.clock(t)}`;
    return `${this.day(date)} ${this.clock(t)}`;
  }

  number(value: number, digits = 0): string {
    let f = this.numbers.get(digits);
    if (!f) {
      f = new Intl.NumberFormat(this.numLocale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: this.grouping,
      });
      this.numbers.set(digits, f);
    }
    const text = f.format(value);
    return /^-0([.,]0*)?$/.test(text) ? text.slice(1) : text;
  }

  /** "0.5 oz" or "14 g": one decimal in ounces, whole grams. */
  weight(grams: number, unit: MassUnit): string {
    return `${this.number(toUser(grams, unit), decimals(unit))} ${unit}`;
  }
}

function utcOf(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** A "YYYY-MM-DD" date `n` days later. */
export function addDays(date: string, n: number): string {
  const d = utcOf(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "3 h 12 min", "42 min", "<1 min" */
export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "1 scoop", "3 scoops" */
export function scoops(n: number): string {
  return `${n} ${n === 1 ? "scoop" : "scoops"}`;
}
