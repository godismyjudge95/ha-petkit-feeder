// A stand-in for the integration in the preview page: the snapshot and the
// commands of docs/websocket.md, with the meal rules of docs/schedule.md as
// far as the scenes need them. Local time is the browser's.
import type {
  AlertKind,
  AlertView,
  DayTotal,
  FeedView,
  FeederView,
  FeedingView,
  Meal,
  MealStatus,
  MealView,
  Settings,
  Snapshot,
  Source,
  Weekday,
} from "../src/types";

export type Outcome = "fed" | "failed" | "skipped" | "missed";
type Ledger = Map<string, { outcome: Outcome; feed_id: string | null }>;

const WAIT_S = 15 * 60;
const MAX_MEALS = 12;

export class WsError {
  constructor(
    readonly code: string,
    readonly message: string,
  ) {}
}

const nowS = () => Math.floor(Date.now() / 1000);

/** "YYYY-MM-DD" of a local time. */
export function dateOf(t: number): string {
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The Unix time of a local date and "HH:MM", with seconds. */
export function at(date: string, hm: string, seconds = 0): number {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, m] = hm.split(":").map(Number);
  return Math.floor(new Date(y, mo - 1, d, h, m, seconds).getTime() / 1000);
}

export function addDays(date: string, n: number): string {
  const [y, mo, d] = date.split("-").map(Number);
  return dateOf(new Date(y, mo - 1, d + n, 12).getTime() / 1000);
}

function weekdayOf(date: string): Weekday {
  const [y, mo, d] = date.split("-").map(Number);
  return ((new Date(y, mo - 1, d).getDay() + 6) % 7) as Weekday;
}

export class FakeFeeder {
  feeder: FeederView = {
    name: "Petkit Mini",
    online: true,
    food_low: false,
    food_low_since: null,
    door_open: false,
    power: "ac",
    battery_v: null,
    wifi_dbm: -58,
    button_enabled: true,
  };
  settings: Settings = { pet_name: "Miso", grams_per_scoop: 14, mass_unit: "oz", max_scoops: 5, dashboard_path: "/mobile-home/pet" };
  scheduleEnabled = true;
  meals: Meal[] = [];
  ledger: Ledger = new Map();
  /** Every feed, oldest first. */
  feeds: FeedView[] = [];
  /** Missed meals of earlier days, by date. */
  missedBefore = new Map<string, number>();
  feeding: FeedingView | null = null;
  alerts: AlertView[] = [];
  /** Meals added, moved or switched on after their time today: they run first on their next day. */
  startsLater = new Set<string>();
  /** Seconds a feed takes in the preview; the estimate of the firmware when null. */
  feedSeconds: number | null = null;
  private seq = 0;
  private feedTimer?: ReturnType<typeof setTimeout>;
  onChange: () => void = () => {};

  id(prefix: string): string {
    return `${prefix}${++this.seq}`;
  }

  today(): string {
    return dateOf(nowS());
  }

  addFeed(f: Partial<FeedView> & { at: number; scoops: number; source: Source }): FeedView {
    const feed: FeedView = {
      id: f.id ?? this.id("f"),
      grams: f.scoops * this.settings.grams_per_scoop,
      meal_id: null,
      label: "",
      result: "ok",
      reason: null,
      food_low: false,
      ...f,
    };
    this.feeds.push(feed);
    this.feeds.sort((a, b) => a.at - b.at);
    return feed;
  }

  /** A meal of today fed (or failed) at its time plus `late` seconds. */
  feedMeal(mealId: string, result: "ok" | "failed" = "ok", late = 40, extra: Partial<FeedView> = {}): FeedView {
    const meal = this.meals.find((m) => m.id === mealId)!;
    const feed = this.addFeed({
      at: at(this.today(), meal.time, late),
      scoops: meal.scoops,
      source: "schedule",
      meal_id: meal.id,
      label: meal.label,
      result,
      reason: result === "failed" ? "no_confirmation" : null,
      ...extra,
    });
    this.ledger.set(meal.id, { outcome: result === "ok" ? "fed" : "failed", feed_id: feed.id });
    return feed;
  }

  alert(kind: AlertKind, message: string, t = nowS()): AlertView {
    const a = { id: this.id("a"), kind, at: t, message, dismissible: kind === "feed_failed" || kind === "meal_missed" };
    this.alerts.unshift(a);
    return a;
  }

  status(meal: Meal): MealStatus {
    const today = this.today();
    const entry = this.ledger.get(meal.id);
    if (entry) return entry.outcome;
    if (this.feeding?.meal_id === meal.id) return "feeding";
    if (!meal.days.includes(weekdayOf(today))) return "not_today";
    if (!meal.enabled) return "off";
    if (!this.scheduleEnabled) return "paused";
    const due = at(today, meal.time);
    const now = nowS();
    if (due > now || this.startsLater.has(meal.id)) return "upcoming";
    if (!this.feeder.online && now - due < WAIT_S) return "waiting";
    return "missed";
  }

  /** The next time a meal will be fed. */
  nextAt(meal: Meal, status: MealStatus): number | null {
    if (!meal.enabled || !this.scheduleEnabled) return null;
    const today = this.today();
    if ((status === "upcoming" && !this.startsLater.has(meal.id)) || status === "waiting") return at(today, meal.time);
    for (let i = 1; i <= 7; i++) {
      const date = addDays(today, i);
      if (meal.days.includes(weekdayOf(date))) return at(date, meal.time);
    }
    return null;
  }

  snapshot(): Snapshot {
    const today = this.today();
    const views: MealView[] = this.meals.map((m) => {
      const status = this.status(m);
      return {
        ...structuredClone(m),
        status,
        feed_id: this.ledger.get(m.id)?.feed_id ?? null,
        due_at: at(today, m.time),
        next_at: this.nextAt(m, status),
      };
    });
    const next = views.filter((m) => m.next_at !== null).sort((a, b) => a.next_at! - b.next_at!)[0];
    const todayFeeds = this.feeds.filter((f) => dateOf(f.at) === today && f.result === "ok");
    const weekAgo = nowS() - 7 * 86400;
    return {
      feeder: { ...this.feeder },
      settings: { ...this.settings },
      schedule_enabled: this.scheduleEnabled,
      meals: views,
      next_meal: next ? { meal_id: next.id, at: next.next_at!, scoops: next.scoops, label: next.label } : null,
      feeding: this.feeding ? { ...this.feeding } : null,
      today: {
        date: today,
        scoops: todayFeeds.reduce((s, f) => s + f.scoops, 0),
        grams: todayFeeds.reduce((s, f) => s + f.grams, 0),
        planned_scoops: views
          .filter((m) => !["off", "not_today", "skipped"].includes(m.status))
          .reduce((s, m) => s + m.scoops, 0),
      },
      recent: this.feeds
        .filter((f) => f.at >= weekAgo)
        .slice(-50)
        .reverse()
        .map((f) => ({ ...f })),
      alerts: this.alerts.map((a) => ({ ...a })),
    };
  }

  history(days: number): DayTotal[] {
    const today = this.today();
    const out: DayTotal[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = addDays(today, -i);
      const feeds = this.feeds.filter((f) => dateOf(f.at) === date);
      const ok = feeds.filter((f) => f.result === "ok");
      const scheduled = ok.filter((f) => f.source === "schedule").reduce((s, f) => s + f.scoops, 0);
      const all = ok.reduce((s, f) => s + f.scoops, 0);
      const missed =
        i === 0 ? [...this.ledger.values()].filter((e) => e.outcome === "missed").length : (this.missedBefore.get(date) ?? 0);
      out.push({
        date,
        scoops: all,
        grams: ok.reduce((s, f) => s + f.grams, 0),
        scheduled_scoops: scheduled,
        extra_scoops: all - scheduled,
        failed: feeds.length - ok.length,
        missed,
      });
    }
    return out;
  }

  private startFeed(scoops: number, source: Source, mealId: string | null): string {
    const now = Date.now() / 1000;
    const seconds = this.feedSeconds ?? 1.8 + 2 * scoops + 2.5;
    const feedId = this.id("f");
    this.feeding = { feed_id: feedId, scoops, source, meal_id: mealId, started_at: now, ends_at: now + seconds };
    this.feeder.door_open = true;
    clearTimeout(this.feedTimer);
    this.feedTimer = setTimeout(() => this.finishFeed(), seconds * 1000);
    return feedId;
  }

  /** The running feed is confirmed now. */
  finishFeed(result: "ok" | "failed" = "ok"): void {
    const f = this.feeding;
    if (!f) return;
    clearTimeout(this.feedTimer);
    const meal = f.meal_id ? this.meals.find((m) => m.id === f.meal_id) : undefined;
    this.addFeed({
      id: f.feed_id,
      at: Math.floor(f.started_at),
      scoops: f.scoops,
      source: f.source,
      meal_id: f.meal_id,
      label: meal?.label ?? "",
      result,
      reason: result === "failed" ? "no_confirmation" : null,
      food_low: this.feeder.food_low === true,
    });
    if (meal) this.ledger.set(meal.id, { outcome: result === "ok" ? "fed" : "failed", feed_id: f.feed_id });
    if (result === "failed") this.alert("feed_failed", `The feed of ${f.scoops} scoop${f.scoops === 1 ? "" : "s"} was not confirmed. Check the bowl.`);
    this.feeding = null;
    this.feeder.door_open = false;
    this.onChange();
  }

  /** Feeds a meal now, as the schedule does at its time. */
  feedMealNow(mealId: string): void {
    const meal = this.meals.find((m) => m.id === mealId)!;
    this.startFeed(meal.scoops, "schedule", meal.id);
  }

  apply(message: Record<string, unknown>): unknown {
    switch (message.type) {
      case "petkit_feeder/feed": {
        const scoops = Number(message.scoops);
        if (!Number.isInteger(scoops) || scoops < 1 || scoops > this.settings.max_scoops) throw new WsError("invalid", "Scoops must be 1 to 5.");
        if (this.feeding) throw new WsError("busy", "A feed is running.");
        if (!this.feeder.online) throw new WsError("offline", "The feeder is offline.");
        return { feed_id: this.startFeed(scoops, "card", null) };
      }
      case "petkit_feeder/save_meal": {
        const m = message as unknown as Omit<Meal, "id"> & { meal_id?: string };
        if (!/^\d\d:\d\d$/.test(m.time) || !(m.scoops >= 1 && m.scoops <= this.settings.max_scoops) || !m.days?.length) {
          throw new WsError("invalid", "Bad meal.");
        }
        const meal: Meal = { id: m.meal_id ?? "", time: m.time, scoops: m.scoops, days: [...m.days], enabled: m.enabled, label: m.label ?? "" };
        const old = this.meals.find((x) => x.id === m.meal_id);
        // Added, moved or switched on after its time today, with no outcome: not fed today.
        const changed = !old || old.time !== meal.time || (!old.enabled && meal.enabled);
        if (changed && meal.enabled && at(this.today(), meal.time) <= nowS() && !this.ledger.has(meal.id)) this.startsLater.add(meal.id);
        if (m.meal_id) {
          const i = this.meals.findIndex((x) => x.id === m.meal_id);
          if (i < 0) throw new WsError("not_found", "No such meal.");
          this.meals[i] = meal;
        } else {
          if (this.meals.length >= MAX_MEALS) throw new WsError("invalid", "At most 12 meals.");
          meal.id = this.id("m");
          this.meals.push(meal);
          if (at(this.today(), meal.time) <= nowS()) this.startsLater.add(meal.id);
        }
        this.meals.sort((a, b) => a.time.localeCompare(b.time));
        return { id: meal.id };
      }
      case "petkit_feeder/delete_meal": {
        const i = this.meals.findIndex((x) => x.id === message.meal_id);
        if (i < 0) throw new WsError("not_found", "No such meal.");
        this.meals.splice(i, 1);
        this.ledger.delete(String(message.meal_id));
        return {};
      }
      case "petkit_feeder/skip_meal": {
        const meal = this.meals.find((x) => x.id === message.meal_id);
        if (!meal) throw new WsError("not_found", "No such meal.");
        const status = this.status(meal);
        if (message.skip && (status === "upcoming" || status === "waiting")) this.ledger.set(meal.id, { outcome: "skipped", feed_id: null });
        else if (!message.skip && status === "skipped") this.ledger.delete(meal.id);
        else throw new WsError("invalid", `The meal is ${status}.`);
        return {};
      }
      case "petkit_feeder/set_schedule_enabled":
        this.scheduleEnabled = Boolean(message.enabled);
        return {};
      case "petkit_feeder/set_settings": {
        if (message.grams_per_scoop !== undefined) {
          const g = Number(message.grams_per_scoop);
          if (!(g >= 0.5 && g <= 100)) throw new WsError("invalid", "The amount per scoop must be 0.5 to 100 g.");
          this.settings.grams_per_scoop = g;
        }
        if (message.pet_name !== undefined) this.settings.pet_name = String(message.pet_name);
        return {};
      }
      case "petkit_feeder/set_button_enabled":
        if (this.feeder.button_enabled === null) throw new WsError("not_found", "The feeder has no such switch.");
        this.feeder.button_enabled = Boolean(message.enabled);
        return {};
      case "petkit_feeder/dismiss_alert": {
        if (message.alert_id) {
          const a = this.alerts.find((x) => x.id === message.alert_id);
          if (!a) throw new WsError("not_found", "No such alert.");
          if (!a.dismissible) throw new WsError("invalid", "This alert clears by itself.");
          this.alerts = this.alerts.filter((x) => x !== a);
        } else {
          this.alerts = this.alerts.filter((x) => !x.dismissible);
        }
        return {};
      }
      case "petkit_feeder/history": {
        const days = Number(message.days);
        if (!(days >= 1 && days <= 90)) throw new WsError("invalid", "Days must be 1 to 90.");
        return { days: this.history(days) };
      }
      case "petkit_feeder/feeds":
        return { feeds: this.feeds.filter((f) => dateOf(f.at) === message.date).map((f) => ({ ...f })) };
    }
    throw new WsError("unknown_command", "Unknown command.");
  }
}
