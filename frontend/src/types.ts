// The websocket API of the integration: docs/websocket.md.

export interface Snapshot {
  feeder: FeederView;
  settings: Settings;
  schedule_enabled: boolean;
  meals: MealView[];
  next_meal: NextMeal | null;
  feeding: FeedingView | null;
  today: TodayView;
  recent: FeedView[];
  alerts: AlertView[];
}

export interface FeederView {
  name: string;
  online: boolean;
  food_low: boolean | null;
  food_low_since: number | null;
  door_open: boolean | null;
  power: "ac" | "battery" | null;
  battery_v: number | null;
  wifi_dbm: number | null;
  button_enabled: boolean | null;
}

export type MassUnit = "g" | "oz";

export interface Settings {
  pet_name: string;
  grams_per_scoop: number;
  mass_unit: MassUnit;
  max_scoops: number;
  dashboard_path: string;
}

/** Monday is 0. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Meal {
  id: string;
  time: string;
  scoops: number;
  days: Weekday[];
  enabled: boolean;
  label: string;
}

export type MealStatus =
  | "upcoming"
  | "feeding"
  | "waiting"
  | "fed"
  | "failed"
  | "skipped"
  | "missed"
  | "not_today"
  | "off"
  | "paused";

export interface MealView extends Meal {
  status: MealStatus;
  feed_id: string | null;
  due_at: number;
  next_at: number | null;
}

export interface NextMeal {
  meal_id: string;
  at: number;
  scoops: number;
  label: string;
}

export type Source = "schedule" | "card" | "service" | "feeder_button" | "other";

export interface FeedingView {
  feed_id: string;
  scoops: number;
  source: Source;
  meal_id: string | null;
  started_at: number;
  ends_at: number;
}

export interface TodayView {
  date: string;
  scoops: number;
  grams: number;
  planned_scoops: number;
}

export interface FeedView {
  id: string;
  at: number;
  scoops: number;
  grams: number;
  source: Source;
  meal_id: string | null;
  label: string;
  result: "ok" | "failed";
  reason: string | null;
  food_low: boolean;
}

export type AlertKind = "food_low" | "feeder_offline" | "feed_failed" | "meal_missed";

export interface AlertView {
  id: string;
  kind: AlertKind;
  at: number;
  message: string;
  dismissible: boolean;
}

export interface DayTotal {
  date: string;
  scoops: number;
  grams: number;
  scheduled_scoops: number;
  extra_scoops: number;
  failed: number;
  missed: number;
}

/** The fields of `petkit_feeder/save_meal`: `meal_id` changes that meal, without it adds one. */
export interface MealDraft {
  meal_id?: string;
  time: string;
  scoops: number;
  days: Weekday[];
  enabled: boolean;
  label: string;
}
