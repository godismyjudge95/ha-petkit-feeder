# WebSocket API

The card talks to the integration over these commands. Weights are grams, times
are Unix seconds, and clock times are `"HH:MM"` in Home Assistant's time zone.
The card shows weights in `settings.mass_unit`.

## `petkit_feeder/subscribe`

A subscription. The first event and every later one is a full snapshot:

```ts
interface Snapshot {
  feeder: FeederView;
  settings: Settings;
  schedule_enabled: boolean;
  meals: MealView[];               // sorted by time
  next_meal: NextMeal | null;      // the next meal that will be fed, today or a later day
  feeding: FeedingView | null;     // a feed that runs now
  today: TodayView;
  recent: FeedView[];              // newest first: the last 50 feeds of the last 7 days
  alerts: AlertView[];             // active alerts, newest first
}

interface FeederView {
  name: string;                    // the ESPHome device name, "Petkit Mini"
  online: boolean;
  food_low: boolean | null;        // null: the feeder has no such entity, or no value yet
  food_low_since: number | null;
  door_open: boolean | null;
  power: "ac" | "battery" | null;
  battery_v: number | null;
  wifi_dbm: number | null;
  button_enabled: boolean | null;  // the button on the feeder feeds
}

interface Settings {
  pet_name: string;                // "" when not set
  grams_per_scoop: number;
  mass_unit: "g" | "oz";           // from Home Assistant's unit system
  max_scoops: number;              // 5
  dashboard_path: string;          // where the phone alerts open
}

type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;   // Monday is 0

interface Meal {
  id: string;
  time: string;                    // "08:00"
  scoops: number;                  // 1..max_scoops
  days: Weekday[];                 // sorted, at least one
  enabled: boolean;
  label: string;                   // "" when not set
}

type MealStatus =
  | "upcoming" | "feeding" | "waiting" | "fed" | "failed"
  | "skipped" | "missed" | "not_today" | "off" | "paused";

interface MealView extends Meal {
  status: MealStatus;              // today
  feed_id: string | null;          // the feed of today, for fed and failed
  due_at: number;                  // today's time of the meal
  next_at: number | null;          // the next time it will be fed; null when off or paused
}

interface NextMeal { meal_id: string; at: number; scoops: number; label: string }

type Source = "schedule" | "card" | "service" | "feeder_button" | "other";

interface FeedingView {
  feed_id: string;
  scoops: number;
  source: Source;
  meal_id: string | null;
  started_at: number;
  ends_at: number;                 // estimate, from the firmware's timings
}

interface TodayView {
  date: string;                    // "2026-12-24"
  scoops: number;                  // confirmed feeds only
  grams: number;
  planned_scoops: number;          // scoops of today's meals that are not off, not_today or skipped
}

interface FeedView {
  id: string;
  at: number;
  scoops: number;
  grams: number;
  source: Source;
  meal_id: string | null;
  label: string;                   // the meal's label at feed time, "" when none
  result: "ok" | "failed";
  reason: string | null;           // "offline", "no_confirmation"
  food_low: boolean;
}

type AlertKind = "food_low" | "feeder_offline" | "feed_failed" | "meal_missed";

interface AlertView {
  id: string;
  kind: AlertKind;
  at: number;
  message: string;                 // ready to show, in the user's unit
  dismissible: boolean;            // food_low and feeder_offline clear by themselves
}
```

## Commands

Each answers with a result. A meal is named by `meal_id`, because Home Assistant uses
the field `id` of every websocket message for the message number. An error has one of
these codes:

- `not_found`: no such meal or alert, or the integration is not set up.
- `invalid`: bad values.
- `busy`: a feed runs now.
- `offline`: the feeder is offline.

| Command | Fields | Result |
| --- | --- | --- |
| `petkit_feeder/feed` | `scoops` | `{feed_id}` as soon as the feed starts. The snapshot shows `feeding`, then the feed in `recent`. |
| `petkit_feeder/save_meal` | optional `meal_id`, `time`, `scoops`, `days`, `enabled`, optional `label` | `{id}`. Without `meal_id`, adds a meal. |
| `petkit_feeder/delete_meal` | `meal_id` | `{}` |
| `petkit_feeder/skip_meal` | `meal_id`, `skip` (bool) | `{}`. Skip or unskip today's meal. |
| `petkit_feeder/set_schedule_enabled` | `enabled` | `{}` |
| `petkit_feeder/set_settings` | optional `pet_name`, optional `grams_per_scoop` (0.5–100) | `{}` |
| `petkit_feeder/set_button_enabled` | `enabled` | `{}`. Turns the feeder's button on or off. `not_found` when the feeder has no such switch. |
| `petkit_feeder/dismiss_alert` | optional `alert_id` | `{}`. Without `alert_id`, dismisses all dismissible alerts. `invalid` for an alert that is not dismissible. |
| `petkit_feeder/history` | `days` (1–90) | `{days: DayTotal[]}`, oldest first, today last. |
| `petkit_feeder/feeds` | `date` (`"YYYY-MM-DD"`) | `{feeds: FeedView[]}` of that day, oldest first. |

```ts
interface DayTotal {
  date: string;
  scoops: number;                  // confirmed
  grams: number;
  scheduled_scoops: number;        // confirmed, from meals
  extra_scoops: number;            // confirmed, all other sources
  failed: number;                  // failed feeds
  missed: number;                  // missed meals
}
```

## Service

`petkit_feeder.feed` with `scoops` (1–5) feeds from automations and voice. Its
source is `service`. It fails with the same reasons as the command.
