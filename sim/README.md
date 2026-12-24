# Petkit Feeder simulator

The simulator runs the whole integration without a feeder: a fake Petkit Fresh
Element Mini, a real Home Assistant with its own ESPHome integration and Petkit
Feeder, and the card in a browser. Use it to try changes, to run the end-to-end
test, and to make the README screenshots.

| Part | What it is |
| --- | --- |
| `feeder.py` | A fake feeder on 127.0.0.1:6053. It speaks the ESPHome native API (plaintext) with the entities, names and keys of the `petkit-mini.yaml` firmware, and acts as the firmware does: feed timings, the portion table, Total Fed Today, the button, the food sensor. A control API and page on http://127.0.0.1:8135/. |
| `check_feeder.py` | Checks the fake feeder with `aioesphomeapi`, the client that Home Assistant uses. |
| `ha.py` | A real Home Assistant from this repository's `.venv`, in `sim/.ha/`, on port 8136. It onboards a user, adds the feeder through the ESPHome config flow, adds Petkit Feeder through its config flow, sets the alert options, and makes the "Pet" dashboard at `/mobile-home/pet`, the path that the alerts open. `python sim/ha.py --check` checks the ESPHome part alone. |
| `sim_phone/` | A Home Assistant integration for the simulator only: `notify.mobile_app_sim_phone` records the phone notifications, `clear_notification` too. |
| `scenes.py` | Meals and three weeks of feeds (the "showcase" scene), written in the integration's own storage format before Home Assistant starts. |
| `server.py` | Runs the fake feeder and Home Assistant until Ctrl-C. |
| `e2e.py` | The end-to-end test. |
| `browser.py` | agent-browser from Python: sign-in with tokens, taps, typing, and reads of the card. |

The fake feeder has the two halves of the real one. The controller moves the door
and the dispenser and has the food sensor; it does not turn the dispenser when the
sensor sees no food. The firmware asks the controller for its state every 5
seconds, so Food Low, the door, AC power and the battery reach Home Assistant up to
5 seconds late. Feed Now takes 1.8 s, 2 s per scoop and 2.5 s, and then adds the
portion to Total Fed Today, also when nothing came out. An offline feeder refuses
connections.

## Setup

You need the `.venv` of this repository (Python 3.14), and agent-browser for the
test (`npm i -g agent-browser && agent-browser install`).

```sh
python3.14 -m venv .venv
.venv/bin/pip install -r sim/requirements.txt
```

`sim/requirements.txt` adds the ESPHome integration's packages and the packages
of the core integrations that Home Assistant always loads. Without them the
frontend does not start. The versions are the ones that Home Assistant itself
pins.

## Run it by hand

```sh
.venv/bin/python sim/server.py --fresh                    # a new Home Assistant and feeder
.venv/bin/python sim/server.py --fresh --scene showcase   # with three weeks of feeds
.venv/bin/python sim/server.py --unit g                   # metric
```

Open http://127.0.0.1:8136/mobile-home/pet and log in as `sim` with the password
`sim-password`. The feeder's control page at http://127.0.0.1:8135/ empties and
fills the hopper, presses the button on the feeder, unplugs it, and takes it
offline. Scripts can use the same API:

```sh
curl -X POST localhost:8135/feeder -d '{"hopper_g": 0}'      # food low
curl -X POST localhost:8135/refill
curl -X POST localhost:8135/button -d '{"hold_s": 0.3}'
curl -X POST localhost:8135/feeder -d '{"online": false}'
curl localhost:8135/state
```

Without `--fresh`, `sim/.ha/` and `sim/.feeder/` stay between runs, with the
meals, feeds and logs. The Home Assistant log is `sim/.ha/home-assistant.log`.

## End-to-end test

```sh
.venv/bin/python sim/e2e.py                 # about 6 minutes
.venv/bin/python sim/e2e.py --screenshots   # and the README screenshots
.venv/bin/python sim/e2e.py --headed        # watch the browser
```

The test starts a new Home Assistant, a new feeder and a new browser profile, and
does what a user does, with the feeder's real timings. It checks each step in
Home Assistant (the card's websocket snapshot, the entities, the phone
notifications, the persistent notifications, the log) and on the fake feeder
(its `/state`):

1. Add Petkit Feeder through its config flow. Its entities are there, and the card
   shows "No meals".
2. Add a meal in the card's schedule sheet (time, label). The card's time picker
   steps 5 minutes, so the meal is at the next 5-minute mark that is at least 100
   seconds away. Steps 3 to 9 run while it waits.
3. Feed now, 2 scoops, from the card: the card shows the feed, the feeder gets
   portion 17, and the door opens.
4. A double tap on Feed now sends one feed.
5. The hopper runs empty. While the alert waits for its minute: skip and unskip a
   meal in Today; set the amount per scoop in settings; turn the feeder's button
   off, press it (nothing is fed), and turn it on. Then the food-low alert shows
   on the card, on the phone and in the notifications, 60 seconds after Food Low.
   A feed while the food is low is marked, and the feeder dispensed nothing.
6. Refill. A press on the feeder's button feeds the portion that the last feed
   set; it is saved with the source `feeder_button` and the new amount per scoop.
   60 seconds after Food Low turned off, the alert clears and the phone gets
   `clear_notification`.
7. The feeder is offline at a meal's time: the meal waits, and it is fed when the
   feeder is back.
8. The meal from step 2 is fed at its time and confirmed: the door opened, Total
   Fed Today went up, and the card shows Fed.
9. Home Assistant is down at a meal's time: after the start, the meal is fed late.
10. The log has no errors from petkit_feeder.

Steps 3 to 9 run in the order that lets the meal from step 2 come due between two
steps, so no step sees another step's feed.

The test does not cover the feeder-offline alert, which needs 30 minutes offline.
The integration's tests (`tests/test_scenarios.py`) cover it.

On a failure it saves `sim/.ha/failure.png` and gives the log path.

With `--screenshots` it then restarts Home Assistant with the showcase scene and
writes `docs/screenshots/` at tablet (1280 x 800) and phone (390 x 844) sizes:
the main view, the schedule, the settings, a day of the history and the food-low
alert, and the main view in the dark theme.

## Ports

| Port | |
| --- | --- |
| 6053 | The fake feeder (ESPHome native API) |
| 8135 | The feeder's control API and page |
| 8136 | Home Assistant |

Stop a running `sim/server.py` before you run the test.
