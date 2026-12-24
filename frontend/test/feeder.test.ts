import { describe, expect, test } from "bun:test";
import {
  daysText,
  feedError,
  feedProgress,
  mealStatus,
  nextMealText,
  skipAction,
  timeline,
  todayTotal,
} from "../src/feeder";
import { Format } from "../src/format";
import type { FeedView, MealView, Snapshot } from "../src/types";

const fmt = new Format({ language: "en", time_format: "language", number_format: "language" }, "America/Chicago");
// Thursday 2026-12-24 14:20 in Chicago.
const NOW = Date.UTC(2026, 11, 24, 20, 20) / 1000;
const at = (h: number, m = 0) => Date.UTC(2026, 11, 24, h + 6, m) / 1000;

function meal(id: string, h: number, over: Partial<MealView> = {}): MealView {
  return {
    id,
    time: `${String(h).padStart(2, "0")}:00`,
    scoops: 1,
    days: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    label: id[0].toUpperCase() + id.slice(1),
    status: "upcoming",
    feed_id: null,
    due_at: at(h),
    next_at: at(h),
    ...over,
  };
}

function feed(id: string, t: number, over: Partial<FeedView> = {}): FeedView {
  return { id, at: t, scoops: 1, grams: 14, source: "card", meal_id: null, label: "", result: "ok", reason: null, food_low: false, ...over };
}

function snapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    feeder: { name: "Petkit Mini", online: true, food_low: false, food_low_since: null, door_open: false, power: "ac", battery_v: null, wifi_dbm: null, button_enabled: true },
    settings: { pet_name: "Miso", grams_per_scoop: 14, mass_unit: "oz", max_scoops: 5, dashboard_path: "/pet" },
    schedule_enabled: true,
    meals: [],
    next_meal: null,
    feeding: null,
    today: { date: "2026-12-24", scoops: 0, grams: 0, planned_scoops: 0 },
    recent: [],
    alerts: [],
    ...over,
  };
}

describe("timeline", () => {
  const s = snapshot({
    meals: [
      meal("breakfast", 7, { status: "fed", feed_id: "f1", next_at: null }),
      meal("snack", 16, { status: "not_today" }),
      meal("dinner", 18, { scoops: 2 }),
      meal("late", 21, { status: "off", enabled: false, label: "" }),
    ],
    recent: [
      feed("f3", at(10, 15), { source: "feeder_button", food_low: true }),
      feed("f1", at(7, 0) + 40, { source: "schedule", meal_id: "breakfast", label: "Breakfast" }),
      feed("old", at(7) - 86400, { source: "schedule" }),
    ],
  });
  const rows = timeline(s, fmt, NOW);

  test("today's meals and extra feeds in time order; other days and other weekdays left out", () => {
    expect(rows.map((r) => r.key)).toEqual(["meal:breakfast", "feed:f3", "meal:dinner", "meal:late"]);
  });
  test("a meal's own feed is in the meal's row, with its time", () => {
    expect(rows[0].feed?.id).toBe("f1");
    expect(rows[0].status.text).toBe("Fed 7:00 AM");
    expect(rows[0].source).toBeNull();
  });
  test("an extra feed names its source and keeps its food-low mark", () => {
    expect(rows[1].title).toBe("Extra feed");
    expect(rows[1].source).toBe("feeder_button");
    expect(rows[1].feed?.food_low).toBe(true);
  });
  test("an upcoming meal shows its planned weight and can be skipped", () => {
    expect(rows[2].grams).toBe(28);
    expect(rows[2].skip).toBe("skip");
  });
  test("a meal without a label is a Meal, and off today", () => {
    expect(rows[3].title).toBe("Meal");
    expect(rows[3].status.text).toBe("Off today");
    expect(rows[3].status.tone).toBe("muted");
  });
  test("a running extra feed shows before it is in recent", () => {
    const running = timeline(
      snapshot({ feeding: { feed_id: "f9", scoops: 2, source: "card", meal_id: null, started_at: NOW, ends_at: NOW + 8 } }),
      fmt,
      NOW,
    );
    expect(running.map((r) => [r.key, r.status.text, r.source])).toEqual([["feed:f9", "Feeding…", "card"]]);
  });
  test("a meal added after its time today starts on its next day, without Skip", () => {
    const late = (nextAt: number) =>
      timeline(snapshot({ meals: [meal("added", 9, { next_at: nextAt })] }), fmt, NOW)[0];
    expect(late(at(9) + 86400)).toMatchObject({ status: { text: "Starts tomorrow", tone: "muted" }, skip: null });
    expect(late(at(9) + 3 * 86400).status.text).toBe("Starts Sun");
    expect(timeline(snapshot({ meals: [meal("later", 18)] }), fmt, NOW)[0].status.text).toBe("Upcoming");
  });
});

describe("statuses", () => {
  test("every status has words and a tone", () => {
    const cases: [MealView["status"], string, string][] = [
      ["upcoming", "Upcoming", "neutral"],
      ["feeding", "Feeding…", "info"],
      ["waiting", "Waiting for feeder", "warn"],
      ["failed", "Failed", "bad"],
      ["missed", "Missed", "bad"],
      ["skipped", "Skipped", "muted"],
      ["off", "Off today", "muted"],
      ["paused", "Paused", "muted"],
      ["not_today", "Not today", "muted"],
      ["fed", "Fed", "ok"],
    ];
    for (const [status, text, tone] of cases) expect(mealStatus(status, undefined, fmt)).toMatchObject({ text, tone });
  });
  test("skip on upcoming and waiting, unskip on skipped, nothing else", () => {
    expect(skipAction("upcoming")).toBe("skip");
    expect(skipAction("waiting")).toBe("skip");
    expect(skipAction("skipped")).toBe("unskip");
    for (const s of ["fed", "failed", "missed", "feeding", "off", "paused", "not_today"] as const) expect(skipAction(s)).toBeNull();
  });
});

describe("next meal", () => {
  test("label, time, amount and countdown", () => {
    const s = snapshot({ meals: [meal("dinner", 18, { scoops: 2 })], next_meal: { meal_id: "dinner", at: at(18), scoops: 2, label: "Dinner" } });
    expect(nextMealText(s, fmt, NOW)).toEqual({ title: "Dinner", detail: "6:00 PM · 2 scoops · 1.0 oz", countdown: "in 3 h 40 min", state: "next" });
  });
  test("tomorrow's meal and a meal without a label", () => {
    const s = snapshot({ meals: [meal("b", 7)], next_meal: { meal_id: "b", at: at(7) + 86400, scoops: 1, label: "" } });
    expect(nextMealText(s, fmt, NOW)).toMatchObject({ title: "Next meal", detail: "Tomorrow 7:00 AM · 1 scoop · 0.5 oz" });
  });
  test("a waiting meal is due now", () => {
    const s = snapshot({ meals: [meal("b", 14)], next_meal: { meal_id: "b", at: at(14, 10), scoops: 1, label: "B" } });
    expect(nextMealText(s, fmt, NOW).countdown).toBe("due now");
  });
  test("paused, no meals, every meal off", () => {
    expect(nextMealText(snapshot({ schedule_enabled: false, meals: [meal("b", 7)] }), fmt, NOW).state).toBe("paused");
    expect(nextMealText(snapshot(), fmt, NOW)).toMatchObject({ title: "No meals", state: "none" });
    expect(nextMealText(snapshot({ meals: [meal("b", 7, { enabled: false })] }), fmt, NOW).state).toBe("all_off");
  });
});

describe("words", () => {
  test("today's total", () => {
    const s = snapshot();
    expect(todayTotal({ date: "", scoops: 3, grams: 42, planned_scoops: 3 }, s.settings, fmt)).toBe("3 scoops · 1.5 oz of 3 planned");
    expect(todayTotal({ date: "", scoops: 1, grams: 14, planned_scoops: 0 }, s.settings, fmt)).toBe("1 scoop · 0.5 oz");
    expect(todayTotal({ date: "", scoops: 0, grams: 0, planned_scoops: 4 }, s.settings, fmt)).toBe("Nothing fed yet · 4 planned");
  });
  test("weekdays", () => {
    expect(daysText([0, 1, 2, 3, 4, 5, 6], fmt)).toBe("Every day");
    expect(daysText([0, 1, 2, 3, 4], fmt)).toBe("Weekdays");
    expect(daysText([5, 6], fmt)).toBe("Weekends");
    expect(daysText([4, 0, 2], fmt)).toBe("Mon, Wed, Fri");
  });
  test("feed errors", () => {
    expect(feedError("busy", "x")).toMatch(/running/);
    expect(feedError("offline", "x")).toMatch(/offline/);
    expect(feedError("invalid", "Bad scoops")).toBe("Bad scoops");
  });
  test("feed progress", () => {
    expect(feedProgress(100, 110, 105)).toBe(0.5);
    expect(feedProgress(100, 110, 120)).toBe(1);
    expect(feedProgress(100, 100, 90)).toBe(1);
  });
});
