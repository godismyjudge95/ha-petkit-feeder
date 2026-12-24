// What the card shows of a snapshot: labels, the day's timeline and the
// next meal. The integration decides every status; this only words them.
import { type Format, addDays, duration, scoops } from "./format";
import type { FeedView, MealStatus, MealView, Settings, Snapshot, Source, TodayView, Weekday } from "./types";

export type Tone = "ok" | "warn" | "bad" | "info" | "muted" | "neutral";

export interface StatusLabel {
  text: string;
  tone: Tone;
  icon: string;
}

/** The status of a meal today, as its row shows it. `feed` is the meal's feed of today. */
export function mealStatus(status: MealStatus, feed: FeedView | undefined, fmt: Format): StatusLabel {
  switch (status) {
    case "fed":
      return { text: feed ? `Fed ${fmt.clock(feed.at)}` : "Fed", tone: "ok", icon: "mdi:check-circle" };
    case "feeding":
      return { text: "Feeding…", tone: "info", icon: "mdi:rotate-right" };
    case "waiting":
      return { text: "Waiting for feeder", tone: "warn", icon: "mdi:wifi-off" };
    case "failed":
      return { text: "Failed", tone: "bad", icon: "mdi:alert-circle" };
    case "missed":
      return { text: "Missed", tone: "bad", icon: "mdi:clock-alert-outline" };
    case "skipped":
      return { text: "Skipped", tone: "muted", icon: "mdi:debug-step-over" };
    case "off":
      return { text: "Off today", tone: "muted", icon: "mdi:power" };
    case "paused":
      return { text: "Paused", tone: "muted", icon: "mdi:pause-circle-outline" };
    case "not_today":
      return { text: "Not today", tone: "muted", icon: "mdi:calendar-remove-outline" };
    case "upcoming":
      return { text: "Upcoming", tone: "neutral", icon: "mdi:clock-outline" };
  }
}

/** The status of a feed that is not a meal's. */
export function feedStatus(feed: FeedView, fmt: Format): StatusLabel {
  return feed.result === "ok"
    ? { text: `Fed ${fmt.clock(feed.at)}`, tone: "ok", icon: "mdi:check-circle" }
    : { text: "Failed", tone: "bad", icon: "mdi:alert-circle" };
}

export type SkipAction = "skip" | "unskip" | null;

/** Skip works on an upcoming or waiting meal, unskip on a skipped one (docs/schedule.md). */
export function skipAction(status: MealStatus): SkipAction {
  if (status === "upcoming" || status === "waiting") return "skip";
  if (status === "skipped") return "unskip";
  return null;
}

const SOURCES: Record<Source, string> = {
  schedule: "Schedule",
  card: "From the card",
  service: "Automation",
  feeder_button: "Feeder button",
  other: "At the feeder",
};

export function sourceLabel(source: Source): string {
  return SOURCES[source];
}

/** Why a feed failed, for a person. */
export function reasonText(reason: string | null): string {
  if (reason === "offline") return "The feeder was offline.";
  if (reason === "no_confirmation") return "The feeder did not confirm it. Check the bowl.";
  return "The feed was not confirmed.";
}

/** The title of a feed: its meal's label, else "Meal" or "Extra feed". */
export function feedTitle(feed: { label: string; source: Source }): string {
  if (feed.label) return feed.label;
  return feed.source === "schedule" ? "Meal" : "Extra feed";
}

export function mealTitle(meal: { label: string }): string {
  return meal.label || "Meal";
}

export interface TimelineRow {
  key: string;
  at: number;
  title: string;
  scoops: number;
  grams: number;
  status: StatusLabel;
  meal: MealView | null;
  feed: FeedView | null;
  /** Where an extra feed came from; null for a meal's row. */
  source: Source | null;
  skip: SkipAction;
}

/**
 * Today's meals and the feeds that are not a meal's, in time order. A meal's
 * own feed is in the meal's row. Meals that do not run today are left out.
 */
export function timeline(s: Snapshot, fmt: Format, now: number): TimelineRow[] {
  const feedsToday = s.recent.filter((f) => fmt.dateKey(f.at) === s.today.date);
  const byId = new Map(feedsToday.map((f) => [f.id, f]));
  const rows: TimelineRow[] = [];
  const claimed = new Set<string>();
  for (const meal of s.meals) {
    if (meal.status === "not_today") continue;
    const feed = meal.feed_id ? byId.get(meal.feed_id) : undefined;
    if (meal.feed_id) claimed.add(meal.feed_id);
    rows.push({
      key: `meal:${meal.id}`,
      at: meal.due_at,
      title: mealTitle(meal),
      scoops: feed?.scoops ?? meal.scoops,
      grams: feed?.grams ?? meal.scoops * s.settings.grams_per_scoop,
      ...(startsLater(meal, now)
        ? { status: startsText(meal.next_at, fmt, now), skip: null }
        : { status: mealStatus(meal.status, feed, fmt), skip: skipAction(meal.status) }),
      meal,
      feed: feed ?? null,
      source: null,
    });
  }
  for (const feed of feedsToday) {
    if (claimed.has(feed.id)) continue;
    rows.push({
      key: `feed:${feed.id}`,
      at: feed.at,
      title: feedTitle(feed),
      scoops: feed.scoops,
      grams: feed.grams,
      status: feedStatus(feed, fmt),
      meal: null,
      feed,
      source: feed.source === "schedule" ? null : feed.source,
      skip: null,
    });
  }
  const f = s.feeding;
  if (f && !f.meal_id && !byId.has(f.feed_id)) {
    rows.push({
      key: `feed:${f.feed_id}`,
      at: f.started_at,
      title: feedTitle({ label: "", source: f.source }),
      scoops: f.scoops,
      grams: f.scoops * s.settings.grams_per_scoop,
      status: mealStatus("feeding", undefined, fmt),
      meal: null,
      feed: null,
      source: f.source === "schedule" ? null : f.source,
      skip: null,
    });
  }
  return rows.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

/**
 * A meal added, moved or switched on after its time today is upcoming, but
 * runs first on its next day (docs/schedule.md).
 */
export function startsLater(meal: MealView, now: number): boolean {
  return meal.status === "upcoming" && meal.due_at <= now;
}

/** "Starts tomorrow", "Starts Mon" */
export function startsText(nextAt: number | null, fmt: Format, now: number): StatusLabel {
  const icon = "mdi:calendar-clock";
  if (nextAt === null) return { text: "Not today", tone: "muted", icon };
  const date = fmt.dateKey(nextAt);
  const tomorrow = addDays(fmt.dateKey(now), 1);
  return { text: date === tomorrow ? "Starts tomorrow" : `Starts ${fmt.weekday(fmt.weekdayOf(date))}`, tone: "muted", icon };
}

/** "3 scoops · 1.5 oz of 3 planned" */
export function todayTotal(today: TodayView, settings: Settings, fmt: Format): string {
  if (today.scoops === 0) return today.planned_scoops > 0 ? `Nothing fed yet · ${today.planned_scoops} planned` : "Nothing fed yet";
  const fed = `${scoops(today.scoops)} · ${fmt.weight(today.grams, settings.mass_unit)}`;
  return today.planned_scoops > 0 ? `${fed} of ${today.planned_scoops} planned` : fed;
}

export interface NextMealText {
  title: string;
  detail: string;
  /** "in 3 h 12 min", "" when there is no meal to come. */
  countdown: string;
  state: "next" | "paused" | "none" | "all_off";
}

/** The hero's line about the next meal. */
export function nextMealText(s: Snapshot, fmt: Format, now: number): NextMealText {
  if (!s.schedule_enabled) {
    return { title: "Schedule paused", detail: "Meals are not fed until the schedule is on.", countdown: "", state: "paused" };
  }
  if (!s.meals.length) {
    return { title: "No meals", detail: "Add a meal to feed on a schedule.", countdown: "", state: "none" };
  }
  const n = s.next_meal;
  if (!n) {
    return { title: "No meals on", detail: "Every meal is switched off.", countdown: "", state: "all_off" };
  }
  const weight = fmt.weight(n.scoops * s.settings.grams_per_scoop, s.settings.mass_unit);
  return {
    title: n.label || "Next meal",
    detail: `${fmt.when(n.at, now)} · ${scoops(n.scoops)} · ${weight}`,
    countdown: n.at - now < 60 ? "due now" : `in ${duration(n.at - now)}`,
    state: "next",
  };
}

/** "Every day", "Weekdays", "Weekends", "Mon, Wed, Fri" */
export function daysText(days: Weekday[], fmt: Format): string {
  const key = [...days].sort().join("");
  if (key === "0123456") return "Every day";
  if (key === "01234") return "Weekdays";
  if (key === "56") return "Weekends";
  return [...days].sort().map((d) => fmt.weekday(d)).join(", ");
}

/** The share of a feed that has run, 0..1. */
export function feedProgress(startedAt: number, endsAt: number, now: number): number {
  if (endsAt <= startedAt) return 1;
  return Math.min(Math.max((now - startedAt) / (endsAt - startedAt), 0), 1);
}

/** The code and message of an error from `callWS`. */
export function wsError(err: unknown): { code: string; message: string } {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; message?: unknown };
    return {
      code: typeof e.code === "string" ? e.code : "",
      message: typeof e.message === "string" && e.message ? e.message : "The request failed.",
    };
  }
  return { code: "", message: err === 3 ? "Home Assistant is offline." : "The request failed." };
}

/** The text of a refused feed. */
export function feedError(code: string, message: string): string {
  if (code === "busy") return "A feed is running. Try again when it ends.";
  if (code === "offline") return "The feeder is offline. Check its power and Wi-Fi.";
  return message;
}
