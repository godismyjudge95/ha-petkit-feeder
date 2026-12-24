# Petkit Feeder

A Home Assistant integration for the **Petkit Fresh Element Mini** cat feeder
with ESPHome firmware. It adds a meal schedule, a feed log, alerts and one
dashboard card for a wall tablet or a phone. It drives the feeder through the
entities of its ESPHome device, so it works on your local network only, and the
firmware stays as it is.

![The card on a tablet: the next meal, Feed now, today's meals and two weeks of feeds](docs/screenshots/tablet.png)

**The card:**
- The next meal with a countdown, and Feed now with 1 to 5 scoops. While a feed
  runs, the card shows it, and the header shows that the door is open.
- Today: each meal of today with its status (Fed, Upcoming, Waiting for feeder,
  Skipped, Missed, Failed, Off today), and the extra feeds. Skip and Unskip on a
  meal that is still to come. A feed while the food was low says so.
- The last 14 days as a chart: meals, extra feeds, and days with a failed feed
  or a missed meal. A tap on a day lists its feeds.
- The schedule: add, change, switch off and delete meals, and pause all meals.
- Settings: the pet's name, the amount per scoop, and whether the button on the
  feeder feeds.
- Alerts at the top: food low, feeder offline, feed failed, meal missed.
- Online, AC power or battery, and food low in the header.
- On a phone (a narrow card) everything stacks in one column.

**The integration:**
- Feeds each meal at its time, and waits up to 15 minutes for a feeder that is
  offline. A meal that comes due while Home Assistant is down is fed late when it
  starts, if it is less than 15 minutes late.
- Confirms each feed: the feeder's Total Fed Today must go up. A feed that is not
  confirmed is not tried again; you get an alert.
- Saves every feed for 90 days, also the feeds from the button on the feeder and
  from the ESPHome device page.
- Sends alerts to the card, to phones (Home Assistant app) and to Home
  Assistant's notifications. While the food stays low, the phones get the alert
  again at the reminder times.
- Meals, feeds and alerts survive a restart.

**Status:** early development (0.x). Expect changes between versions.

| Schedule | Settings |
| --- | --- |
| ![Five meals with their amounts, days and switches](docs/screenshots/schedule.png) | ![Pet name, amount per scoop and the feeder's button](docs/screenshots/settings.png) |
| **A day of the history** | **Food low alert** |
| ![The feeds of yesterday under the chart](docs/screenshots/history-day.png) | ![The food low alert above the card](docs/screenshots/alert.png) |

| Phone | Phone, schedule | Phone, food low |
| --- | --- | --- |
| <img src="docs/screenshots/phone.png" alt="The card on a phone" width="260"> | <img src="docs/screenshots/phone-schedule.png" alt="The schedule on a phone" width="260"> | <img src="docs/screenshots/phone-alert.png" alt="The food low alert on a phone" width="260"> |

More: [dark theme](docs/screenshots/tablet-dark.png),
[phone settings](docs/screenshots/phone-settings.png),
[phone history day](docs/screenshots/phone-history-day.png).

The screenshots come from the [simulator](sim/README.md): a real Home Assistant
with this integration and a fake feeder.

## Requirements

- Home Assistant 2026.10 or later
- A Petkit Fresh Element Mini with the ESPHome firmware from
  [petkit-fresh-element-mini-esphome](https://github.com/ottoherdy/petkit-fresh-element-mini-esphome)
  (`petkit-mini.yaml`), added to Home Assistant's ESPHome integration

## Setup

1. In Home Assistant, open **Settings → Marketplace** and add this repository as
   a custom repository (category: integration). Install **Petkit Feeder** and
   restart Home Assistant.
2. Open **Settings → Devices & services → Add integration → Petkit Feeder**.
   Pick the feeder's ESPHome device. The integration checks that the device has
   the feeder's entities.
3. In the integration's options, choose the phones for alerts (see Options).
4. Add the card to a dashboard (see Card). Add your meals in the card's schedule,
   and set the amount per scoop in its settings.

The integration adds its entities to the ESPHome device.

## Card

Add the card to a dashboard, for example as the only card of a panel view:

```yaml
type: custom:petkit-feeder-card
```

The card has no options. The integration loads the card on every dashboard and
keeps it in the dashboard resources. The card talks to the integration through
the [websocket API](docs/websocket.md).

A screen that was open before the install or an update loads the new card only
after a full page load. Reload the page, or send the Home Assistant app the
`command_webview` notification with the dashboard path.

## Options

Open **Settings → Devices & services → Petkit Feeder → Configure**.

| Option | What it does |
| --- | --- |
| **Phones** | Push notifications to these Home Assistant apps (`notify.mobile_app_*`). |
| **Persistent notification** | Also show each alert in Home Assistant's notifications. On by default. |
| **Food low reminders** | While the food stays low, the phones get the alert again at these times. Default 09:00, 12:00 and 21:00. |
| **Notify for every scheduled meal** | A note each time a meal is fed, for example "Fed Breakfast: 1 scoop, 0.5 oz". Off by default. |
| **Dashboard path** | A tap on a notification opens this view. Default `/mobile-home/pet`. |

Phone notifications use one tag per kind of alert (`petkit_feeder_food_low` and
others), so a reminder replaces the last one. When the food is no longer low, the
phones get `clear_notification` for that tag. On Android they go to the "Pet
feeder" channel.

| Alert | Starts | Clears |
| --- | --- | --- |
| Food low | Food Low is on for 60 seconds | Food Low is off for 60 seconds |
| Feeder offline | The feeder is offline for 30 minutes | The feeder is back |
| Feed failed | A feed is not confirmed | You dismiss it |
| Meal missed | A meal could not be fed (see above) | You dismiss it, or at midnight |

## Entities

The entities join the feeder's ESPHome device ("Petkit Mini" in these examples).

| Entity | |
| --- | --- |
| `sensor.petkit_mini_next_meal` | When the next meal will be fed. Unknown when no meal is on. |
| `sensor.petkit_mini_last_fed` | When the last confirmed feed started. |
| `sensor.petkit_mini_fed_today` | The weight of today's confirmed feeds, from the amount per scoop. Starts again at midnight. |
| `switch.petkit_mini_meal_schedule` | Off pauses all meals. |

## Service

`petkit_feeder.feed` feeds a number of scoops now, for automations and voice:

```yaml
action: petkit_feeder.feed
data:
  scoops: 2
```

It fails when the feeder is offline or a feed runs now. Its feeds show as
"Automation" in the card.

## How it drives the feeder

[docs/feeder.md](docs/feeder.md) has the details.

The dispenser turns in whole scoops. The firmware takes a portion in "grams" and
turns it into scoops with a fixed table, so the firmware grams are not real
grams. The integration works in scoops and sets the portion that gives the
number of scoops:

| Scoops | Portion it sets | Firmware adds to Total Fed Today |
| --- | --- | --- |
| 1 | 10 | 10 |
| 2 | 17 | 17 |
| 3 | 23 | 23 |
| 4 | 28 | 28 |
| 5 | 33 | 33 |

The real weight of a scoop depends on the food. Weigh one scoop and set it as
"amount per scoop" in the card's settings. The card shows weights in ounces
or grams, from Home Assistant's unit system.

A feed:

1. Set Portion Size for the scoops, then press Feed Now.
2. The firmware opens the door, turns one scoop every 2 seconds, closes the door,
   and then adds the portion to Total Fed Today.
3. The feed is confirmed when Total Fed Today goes up. If it does not go up within
   `1.8 + 2 × scoops + 2.5 + 15` seconds, the feed failed.

A failed feed is not tried again, because the food can be in the bowl even when
the confirmation did not come.

The feeder's controller does not turn the dispenser when its food sensor sees no
food, but the firmware still counts the feed. So a feed while Food Low is on is
marked, and the card says the bowl may have less food.

When Total Fed Today goes up and the integration did not start a feed, someone
fed from the button on the feeder or from the ESPHome device page. The
integration saves that feed with the scoops from the increase. The button on the
feeder feeds the portion that the last feed set: after a 2-scoop feed, a press
feeds 2 scoops. "Feeder button" in the card's settings turns the button off.

The integration finds the feeder's entities by their firmware names, so you can
rename the entity IDs.

## Moving from a helper and script schedule

If you fed on a schedule with helpers (for example an `input_text` of meals and
an `input_boolean` to pause them), a script that sets Portion Size and presses
Feed Now, and automations for the food-low notifications:

1. Write down the meal times, scoops and days, and your grams per scoop.
2. Add the meals in the card's schedule, and set the amount per scoop in its
   settings.
3. Turn off the schedule automation, or each meal is fed twice. Turn off the
   food-low automations, or you get two notifications.
4. After a few days without problems, delete the old automations, scripts and
   helpers.

Scripts or automations that call your old feed script can call
`petkit_feeder.feed` instead.

## Development

Integration tests (Python 3.14):

```sh
python3.14 -m venv .venv
.venv/bin/pip install -r requirements_test.txt
.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/pytest
```

Frontend (needs [Bun](https://bun.sh)):

```sh
cd frontend
bun install
bun run typecheck
bun test
bun run build   # writes custom_components/petkit_feeder/frontend/petkit-feeder-card.js
```

`frontend/sim/` is a quick preview of the card with made-up data: run
`bun run sim:build`, then open `frontend/sim/index.html`.

`bun run sim:buttons` presses every control of the card in that preview, at
tablet and phone sizes, and checks the message each one sends and what the card
shows. It fails when a control in `src/` has no check. `bun run sim:perf`
measures render cost, first render, bundle size and tap response.
`bun run sim:shots` writes screenshots of every scene to `frontend/sim/shots/`.
All three need [agent-browser](https://github.com/vercel-labs/agent-browser).

To test everything together without a feeder, run the
[simulator](sim/README.md): a fake feeder that speaks the ESPHome native API, a
real Home Assistant with this integration, and the card in a browser. Its
end-to-end test runs the config flow, meals, feeds from the card and from the
feeder's button, food low, an offline feeder and a restart in about 6 minutes:

```sh
.venv/bin/pip install -r sim/requirements.txt
.venv/bin/python sim/e2e.py
```

The built card is committed, so the repository installs without a build step.
