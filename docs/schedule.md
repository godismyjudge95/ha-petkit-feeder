# Meals, the day ledger and alerts

These are the rules of the integration. The card shows them; it does not decide them.

## Meals

A meal is a time of day, a number of scoops (1–5), the weekdays it runs on, an
on/off switch and an optional label ("Breakfast"). There are at most 12 meals.
Times are local time in Home Assistant's time zone.

The schedule as a whole has its own on/off switch ("schedule paused").

## The day ledger

The integration keeps one ledger for the current local date. It maps a meal ID
to the outcome of that meal today:

| Outcome | Meaning |
| --- | --- |
| `fed` | The meal's feed was confirmed. Points to the feed. |
| `failed` | The meal's feed was sent and not confirmed. Points to the feed. |
| `skipped` | The user skipped the meal for today. |
| `missed` | The meal was due and no feed was sent (Home Assistant was down, or the feeder was offline for the whole wait). |

At local midnight the ledger starts empty for the new date. The status of a meal
today is derived from the meal, the ledger and the clock (pure function):

| Status | When |
| --- | --- |
| `fed`, `failed`, `skipped`, `missed` | The ledger has that outcome. |
| `feeding` | Its feed is running now. |
| `waiting` | It is due, the feeder is offline, and the wait (15 minutes) is not over. |
| `not_today` | Today is not one of its weekdays. |
| `off` | The meal is switched off. |
| `paused` | The schedule is paused, and the meal has no outcome. |
| `upcoming` | None of the above: its time today is still to come. A meal added, moved or switched on after its time today is also `upcoming`; it runs first on its next day (`next_at`). |

## When a meal is fed

- At the meal's time, if the meal is on, runs today, the schedule is on and the
  ledger has no outcome for it.
- If the feeder is offline at that time, the meal waits. It is fed when the
  feeder comes back within 15 minutes. After 15 minutes it is `missed`, with
  a `meal_missed` alert.
- When Home Assistant starts, a meal that was due in the last 15 minutes and has
  no outcome is fed now (late). An earlier meal of today with no outcome is
  `missed`, with one `meal_missed` alert for all of them.
- A failed feed is not tried again (see [feeder.md](feeder.md)). It gets a
  `feed_failed` alert.
- One feed runs at a time. A scheduled meal waits for a running feed. A feed from
  the card while one runs is refused with `busy`.
- A change to a meal keeps its outcome for today. A meal moved to a later time
  after it was fed is not fed again today.
- Skip and unskip work only on a meal that is `upcoming` or `waiting` (skip), or
  `skipped` (unskip).

## Feeds

Every feed is saved: time, scoops, grams (scoops × amount per scoop at that
time), source (`schedule`, `card`, `service`, `feeder_button`, `other`), the meal
(schedule only), result (`ok` or `failed`), the reason of a failure, and whether
food was low. Feeds are kept for 90 days. The daily totals come from them.

## Alerts

An alert shows on the card until it clears or the user dismisses it. The
integration sends each new alert to the chosen phones, and to a persistent
notification if that option is on.

| Kind | Starts | Clears |
| --- | --- | --- |
| `food_low` | `food_low` on for 60 seconds. Then again at each reminder time (default 09:00, 12:00, 21:00) while it stays on. | `food_low` off for 60 seconds. The phones get a cleared notification with the same tag. |
| `feeder_offline` | The feeder is offline for 30 minutes. | The feeder is online. |
| `feed_failed` | A feed is not confirmed. | Dismissed. |
| `meal_missed` | A meal is `missed`. | Dismissed, or at midnight. |

Phone notifications use the tag `petkit_feeder_<kind>`, so a reminder replaces the
last one. A tap opens the card's dashboard (default `/mobile-home/pet`, set in the
options). An option sends a notification for every scheduled meal fed ("Fed
Breakfast: 1 scoop, 0.5 oz"); it is off by default.
