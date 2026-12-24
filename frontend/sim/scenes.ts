// Made-up feeders for the preview page, on Thursday 2026-12-24 at 14:20 (sim/clock.ts).
import type { MassUnit, Meal, Weekday } from "../src/types";
import { FakeFeeder, addDays, at } from "./fake-feeder";

export const SCENES = ["normal", "feeding", "alerts", "failed", "paused", "empty", "perf"] as const;
export type Scene = (typeof SCENES)[number];

const EVERY: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function meal(id: string, time: string, scoops: number, label: string, days: Weekday[] = EVERY, enabled = true): Meal {
  return { id, time, scoops, days, enabled, label };
}

/** Two weeks of feeds before today: three meals a day, some extras, one failed feed and one missed meal. */
function pastDays(f: FakeFeeder): void {
  const today = f.today();
  for (let i = 13; i >= 1; i--) {
    const date = addDays(today, -i);
    const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
    for (const m of f.meals) {
      if (!m.enabled || !m.days.includes(weekday as Weekday)) continue;
      if (i === 9 && m.id === "dinner") {
        f.missedBefore.set(date, 1);
        continue;
      }
      const failed = i === 4 && m.id === "lunch";
      f.addFeed({
        at: at(date, m.time, 35 + i),
        scoops: m.scoops,
        source: "schedule",
        meal_id: m.id,
        label: m.label,
        result: failed ? "failed" : "ok",
        reason: failed ? "no_confirmation" : null,
      });
    }
    if (i % 3 === 0) f.addFeed({ at: at(date, "15:10"), scoops: 1, source: "card" });
    if (i === 5) f.addFeed({ at: at(date, "10:02"), scoops: 1, source: "feeder_button" });
    if (i === 2) f.addFeed({ at: at(date, "19:45"), scoops: 2, source: "service" });
  }
}

function base(f: FakeFeeder): void {
  f.meals = [
    meal("breakfast", "07:00", 1, "Breakfast"),
    meal("lunch", "12:00", 1, "Lunch"),
    meal("snack", "16:00", 1, "Snack", [0, 2, 4]),
    meal("dinner", "18:00", 2, "Dinner"),
    meal("late", "21:30", 1, "", EVERY, false),
  ];
  pastDays(f);
}

export function buildScene(scene: Scene, unit: MassUnit): FakeFeeder {
  const f = new FakeFeeder();
  f.settings.mass_unit = unit;
  const today = f.today();
  switch (scene) {
    case "normal":
    case "feeding":
    case "paused":
      base(f);
      f.feedMeal("breakfast");
      f.addFeed({ at: at(today, "10:15", 12), scoops: 1, source: "feeder_button" });
      f.feedMeal("lunch", "ok", 35);
      if (scene === "paused") f.scheduleEnabled = false;
      if (scene === "feeding") {
        const now = Date.now() / 1000;
        f.feeding = { feed_id: "f-now", scoops: 2, source: "card", meal_id: null, started_at: now - 3, ends_at: now + 3.5 };
        f.feeder.door_open = true;
      }
      break;
    case "alerts":
      base(f);
      f.meals.splice(2, 0, meal("afternoon", "14:10", 1, "Afternoon"));
      f.feeder = { ...f.feeder, online: false, power: "battery", battery_v: 5.62, food_low: true, food_low_since: at(today, "09:02") };
      f.feedMeal("breakfast");
      f.feedMeal("lunch", "ok", 35, { food_low: true });
      f.alert("feeder_offline", "The feeder has been offline since 1:48 PM.", at(today, "14:18"));
      f.alert("food_low", "The hopper is low. Refill the feeder.", at(today, "09:03"));
      f.alerts.reverse();
      break;
    case "failed":
      base(f);
      f.feedMeal("breakfast", "failed");
      f.ledger.set("lunch", { outcome: "missed", feed_id: null });
      f.addFeed({ at: at(today, "13:05", 20), scoops: 1, source: "card" });
      f.alert("feed_failed", "Breakfast (1 scoop) was not confirmed by the feeder. Check the bowl.", at(today, "07:01"));
      f.alert("meal_missed", "Lunch was not fed: the feeder was offline.", at(today, "12:15"));
      break;
    case "empty":
      f.settings.pet_name = "";
      f.feeder = { ...f.feeder, food_low: null, door_open: null, power: null, battery_v: null, wifi_dbm: null, button_enabled: null };
      break;
    case "perf": {
      const labels = ["Early", "Breakfast", "Brunch", "Lunch", "Snack", "Tea", "Dinner", "Supper", "Late", "Night", "Midnight", "Dawn"];
      f.meals = labels.map((label, i) => meal(`p${i}`, `${String(i * 2).padStart(2, "0")}:15`, (i % 3) + 1, label));
      pastDays(f);
      for (let i = 0; i < 7; i++) f.feedMeal(`p${i}`, i === 3 ? "failed" : "ok");
      for (let i = 0; i < 6; i++) f.addFeed({ at: at(today, `${String(i * 2 + 1).padStart(2, "0")}:40`), scoops: 1, source: "card" });
      f.alert("meal_missed", "A meal was missed.", at(today, "08:00"));
      f.alert("feed_failed", "A feed failed.", at(today, "06:16"));
      break;
    }
  }
  return f;
}
