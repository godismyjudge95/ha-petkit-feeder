# How the integration drives the feeder

The feeder is a Petkit Fresh Element Mini with the ESPHome firmware from
[petkit-esphome](https://github.com/ottoherdy/petkit-fresh-element-mini-esphome)
(`petkit-mini.yaml`). Home Assistant's own ESPHome integration connects to it.
Petkit Feeder does not talk to the device. It reads and drives the entities of
that ESPHome device. The firmware stays as it is.

## Entity roles

The config flow picks one ESPHome device. The integration finds each role in the
entity registry entries of that device: platform `esphome`, the domain below, and
a `unique_id` that ends with `<domain>/<name>`. The ESPHome integration builds
that unique ID from the firmware's entity name, so a rename of the entity ID
in Home Assistant does not break the link.

| Role | Domain | Firmware name | Required | Use |
| --- | --- | --- | --- | --- |
| `feed` | button | Feed Now | yes | Starts a feed of `portion` grams. |
| `portion` | number | Portion Size | yes | The portion that the next feed dispenses (firmware grams, 1–50). |
| `total_today` | sensor | Total Fed Today | yes | Firmware grams fed today. Goes up at the end of each feed. Resets at midnight. |
| `last_amount` | sensor | Last Feed Amount | no | Firmware grams of the last feed. |
| `food_low` | binary_sensor | Food Low | no | On when the hopper is low. |
| `door` | binary_sensor | Door Activity | no | On while the door is open or moves. |
| `ac_power` | binary_sensor | AC Adapter Connected | no | Off: the feeder runs on its batteries. |
| `battery_voltage` | sensor | Battery Voltage | no | V. |
| `feeder_button` | binary_sensor | Manual Feed Button | no | On while the button on the feeder is pressed. |
| `button_enabled` | switch | Manual Feed Button Enabled | no | Off: the button on the feeder does not feed. |
| `wifi_signal` | sensor | WiFi Signal | no | dBm. |

The feeder is online when the `feed` button is not `unavailable`.

## Scoops and the portion table

The dispenser turns in whole scoops. The firmware takes a portion in "grams"
and turns it into scoops with a fixed table. The firmware grams are not real
grams. The integration works in scoops (1–5) and sets the portion that gives
that number of scoops:

| Scoops | Portion to set | Firmware adds to Total Fed Today |
| --- | --- | --- |
| 1 | 10 | 10 |
| 2 | 17 | 17 |
| 3 | 23 | 23 |
| 4 | 28 | 28 |
| 5 | 33 | 33 |

The real weight of a scoop depends on the food. The user sets it as
"amount per scoop" (stored in grams). The integration shows weights in the mass
unit of Home Assistant's unit system (grams, or ounces for US customary).

## A feed

1. Set `portion` to the value for the scoops.
2. Press `feed`.
3. The firmware opens the door (1.8 s), turns one scoop every 2 s, waits 2.5 s,
   closes the door, and then adds the portion to `total_today`.
4. The feed is confirmed when `total_today` goes up. If it does not go up within
   `1.8 + 2 × scoops + 2.5 + 15` seconds, the feed failed.

A failed feed is not tried again: the food can be in the bowl even when the
confirmation did not come. The user decides.

The feeder's controller does not turn the dispenser when its food sensor sees no
food, but the firmware still counts the feed. So a feed while `food_low` is on is
saved with `food_low: true`, and the card says the bowl may have less food.

## Feeds that the integration did not start

When `total_today` goes up and the integration has no feed running, someone fed
from the button on the feeder or from the ESPHome device page. The integration
saves that feed. The source is `feeder_button` if `feeder_button` was on in the
last 20 seconds, else `other`. The scoops come from the increase, with the table
above (the nearest value within 2; an increase it cannot match is 1 scoop per 10, at least 1).

A drop of `total_today` (midnight, or a feeder restart) is not a feed.
