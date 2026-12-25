"""The whole integration, end to end: fake feeder, real Home Assistant, the card in a browser.

Run:  .venv/bin/python sim/e2e.py                 (about 6 minutes)
      .venv/bin/python sim/e2e.py --screenshots   (also writes docs/screenshots/)
      .venv/bin/python sim/e2e.py --headed        (watch the browser)

A new Home Assistant, a new feeder and a new browser profile go through what a
user does. Each step is checked in Home Assistant (the card's websocket snapshot,
entities, phone notifications, the log) and on the fake feeder (its /state):

 1. Add Petkit Feeder through its config flow; alerts go to a phone.
 2. Add a meal in the card's schedule sheet, at the next 5-minute mark that is at
    least 100 s away (the card's time picker steps 5 minutes). Steps 3 to 9 run while
    it waits, in the order that lets it come due between two of them.
 3. Feed now, 2 scoops, from the card.
 4. A double tap on Feed now sends one feed.
 5. The hopper runs empty. While the alert waits for its minute: skip and unskip
    a later meal; set the amount per scoop in settings; turn the feeder's button
    off, press it (no feed), and turn it on again. Then the food-low alert shows on the
    card and the phone, and a feed while the food is low is marked.
 6. Refill. While the alert waits for its minute, a press on the feeder's button
    feeds (source feeder_button, the new amount per scoop). Then the alert clears
    and the phone gets clear_notification.
 7. The feeder is offline at a meal's time: the meal waits, and it is fed when the
    feeder is back.
 8. The meal from step 2 is fed and confirmed: the door opened, Total Fed Today went
    up, and the card shows Fed.
 9. Home Assistant is down at a meal's time: after the start the meal is fed late.
10. The log has no errors from petkit_feeder.

Not covered: the feeder_offline alert needs 30 minutes offline (pytest covers it).

With --screenshots it then restarts Home Assistant with the "showcase" scene
(three weeks of feeds) and takes the README screenshots.
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Callable
import datetime as dt
import json
import logging
from pathlib import Path
import sys
import time
from typing import Any

import aiohttp
from browser import Browser
import feeder as fake
from ha import DASHBOARD, VIEW, SimHomeAssistant
from scenes import SCENES, TIME_ZONE

ROOT = Path(__file__).resolve().parent.parent
SCREENSHOTS = ROOT / "docs" / "screenshots"
HA_DIR = Path(__file__).parent / ".ha"
FAILURE_SHOT = HA_DIR / "failure.png"
FEEDER_STATE = HA_DIR / "feeder-state.json"
CONTROL = f"http://127.0.0.1:{fake.CONTROL_PORT}"

# The card drops a second tap on a new control sooner than this after the last one
# (frontend/src/tap-guard.ts): a person reads the screen before the next tap.
TAP_GAP = 0.45
# The hub raises and clears food_low after this long (hub.py FOOD_LOW_SECONDS); the
# feeder reports its food sensor up to 5 s late.
FOOD_LOW_SECONDS = 60

TABLET = (1280, 800)
PHONE = (390, 844)

ENTITIES = (
    "sensor.petkit_mini_next_meal",
    "sensor.petkit_mini_last_fed",
    "sensor.petkit_mini_fed_today",
    "switch.petkit_mini_meal_schedule",
)


class Check(AssertionError):
    """A step did not get the result it expects."""


def local(at: float) -> dt.datetime:
    return dt.datetime.fromtimestamp(at, TIME_ZONE)


def clock(at: float) -> str:
    """ "HH:MM" in Home Assistant's time zone."""
    return local(at).strftime("%H:%M")


def card_clock(at: float) -> str:
    """The card's clock in the en locale: "1:05 PM"."""
    return local(at).strftime("%I:%M %p").lstrip("0")


def next_minute(after: float) -> float:
    """The first whole minute at least `after` seconds from now."""
    return (int((time.time() + after) // 60) + 1) * 60


class Run:
    """The feeder, Home Assistant, the browser, and what Home Assistant reports."""

    def __init__(self, headed: bool) -> None:
        self.ha = SimHomeAssistant()
        self.browser = Browser(headed=headed)
        self.sim: fake.Simulator
        self.http: aiohttp.ClientSession
        self.snapshot: dict[str, Any] = {}
        self.phone: list[dict[str, Any]] = []
        # When the card's snapshot showed the door open, and food low turning on and off.
        self.door_open_at: list[float] = []
        self.food_low_changes: list[tuple[float, bool | None]] = []
        self.card_meal: dict[str, Any] | None = None
        self.card_meal_checked = False
        self._ws_context: Any = None
        self.ws: Any = None
        self._started = time.monotonic()
        self._last_tap = 0.0

    # -- helpers -------------------------------------------------------------------

    def say(self, text: str) -> None:
        print(f"[{time.monotonic() - self._started:6.1f}s] {text}", flush=True)

    async def ui(self, method: Callable[..., Any], *args: Any) -> Any:
        """A browser call, off the event loop, so the feeder and HA keep answering."""
        return await asyncio.to_thread(method, *args)

    async def wait(self, check: Callable[[], Any], what: str, timeout: float = 30) -> Any:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if value := check():
                return value
            await asyncio.sleep(0.25)
        raise Check(f"Timed out after {timeout:.0f} s: {what}")

    async def wait_ui(self, script: str, what: str, timeout: float = 30) -> Any:
        return await self.ui(self.browser.wait_for, script, timeout, what)

    async def card_has(self, text: str, timeout: float = 20) -> None:
        # Without spaces: the card puts numbers and units in separate text nodes.
        bare = json.dumps("".join(text.split()))
        await self.wait_ui(
            f"return cardText().replace(/\\s+/g, '').includes({bare});",
            f"the card shows {text!r}",
            timeout,
        )

    async def row_status(self, meal_id: str, text: str, timeout: float = 20) -> None:
        """The Today row of a meal shows this status."""
        selector = json.dumps(f'.row[data-key="meal:{meal_id}"] .status')
        await self.wait_ui(
            f"const el = deepAll({selector}, card().shadowRoot)[0];"
            f"return !!el && el.textContent.includes({json.dumps(text)});",
            f"the card's row of {meal_id} shows {text!r}",
            timeout,
        )

    async def tap(self, selector: str, text: str | None = None, nth: int = 0) -> None:
        if (wait := self._last_tap + TAP_GAP - time.monotonic()) > 0:
            await asyncio.sleep(wait)
        await self.ui(self.browser.click_card, selector, text, nth)
        self._last_tap = time.monotonic()

    def meal(self, meal_id: str) -> dict[str, Any]:
        return next(m for m in self.snapshot["meals"] if m["id"] == meal_id)

    def status(self, meal_id: str) -> str:
        return self.meal(meal_id)["status"]

    def feed(self, feed_id: str | None) -> dict[str, Any] | None:
        return next((f for f in self.snapshot["recent"] if f["id"] == feed_id), None)

    def alert(self, kind: str) -> dict[str, Any] | None:
        return next((a for a in self.snapshot["alerts"] if a["kind"] == kind), None)

    def phone_got(self, tag: str, message: str | None = None) -> list[dict[str, Any]]:
        return [
            m
            for m in self.phone
            if m.get("data", {}).get("tag") == tag and (message is None or m["message"] == message)
        ]

    async def feeder_state(self) -> dict[str, Any]:
        async with self.http.get(f"{CONTROL}/state") as response:
            return await response.json()

    async def feeder_post(self, path: str, data: dict[str, Any] | None = None) -> None:
        async with self.http.post(f"{CONTROL}{path}", json=data or {}) as response:
            if response.status != 200:
                raise Check(f"POST {path}: {response.status}")

    async def idle(self) -> None:
        """No feed runs, in Home Assistant or on the feeder."""
        await self.wait(lambda: self.snapshot["feeding"] is None, "the running feed to end", 40)
        while (await self.feeder_state())["firmware"]["feeding"]:
            await asyncio.sleep(0.25)

    async def save_meal(self, label: str, at: float) -> str:
        """Add a meal at a clock time, every day, 1 scoop, over the websocket."""
        result = await self.ws.call(
            {
                "type": "petkit_feeder/save_meal",
                "time": clock(at),
                "scoops": 1,
                "days": [0, 1, 2, 3, 4, 5, 6],
                "enabled": True,
                "label": label,
            }
        )
        return result["id"]

    # -- Home Assistant ------------------------------------------------------------

    async def start_ha(self) -> dict[str, Any]:
        await self.ha.start()
        await self.ha.sign_in()
        flow = await self.ha.setup(self.sim.api.port)
        self._ws_context = self.ha.websocket()
        self.ws = await self._ws_context.__aenter__()
        self.snapshot = {}
        await self.ws.subscribe({"type": "petkit_feeder/subscribe"}, self._on_snapshot)
        await self.ws.subscribe(
            {"type": "subscribe_events", "event_type": "sim_phone_notified"},
            lambda event: self.phone.append(event["data"]),
        )
        await self.wait(lambda: self.snapshot, "the first snapshot")
        return flow

    def _on_snapshot(self, snapshot: dict[str, Any]) -> None:
        feeder = snapshot["feeder"]
        if feeder["door_open"]:
            self.door_open_at.append(time.time())
        low = feeder["food_low"]
        if not self.food_low_changes or self.food_low_changes[-1][1] != low:
            self.food_low_changes.append((time.time(), low))
        self.snapshot = snapshot

    async def stop_ha(self) -> None:
        if self._ws_context:
            await self._ws_context.__aexit__(None, None, None)
            self._ws_context = None
        await self.ha.stop()

    async def open_card(self, size: tuple[int, int] = TABLET, dark: bool = False) -> None:
        b = self.browser
        await self.ui(b.viewport, *size)
        await self.ui(b.sign_in, self.ha.url, self.ha.frontend_tokens())
        await self.ui(b.theme, dark)
        await self.ui(b.open, f"{self.ha.url}/{DASHBOARD}/{VIEW}")
        await self.wait_ui(
            "return card() && !!card().shadowRoot.querySelector('petkit-feed-panel');",
            "the card's main view",
            60,
        )

    # -- the steps -----------------------------------------------------------------

    async def add_integration(self) -> None:
        self.say("1. Add Petkit Feeder through its config flow")
        flow = await self.start_ha()
        if flow.get("title") != "Petkit Mini":
            raise Check(f"The config flow made {flow.get('title')!r}, expected 'Petkit Mini'")
        entry = (await self.ha.entries("petkit_feeder"))[0]
        if entry["state"] != "loaded":
            raise Check(f"The entry is {entry['state']}")
        states = await self.ha.states()
        if missing := [e for e in ENTITIES if e not in states]:
            raise Check(f"Entities missing: {missing}")
        if states["switch.petkit_mini_meal_schedule"]["state"] != "on":
            raise Check("The meal schedule should start on")
        if not self.snapshot["feeder"]["online"] or self.snapshot["meals"]:
            raise Check(f"A new feeder should be online with no meals: {self.snapshot['feeder']}")
        await self.open_card()
        await self.card_has("No meals")

    async def add_meal_in_card(self) -> None:
        # The card's time picker steps 5 minutes: the next mark at least 100 s away.
        due = (int((time.time() + 100) // 300) + 1) * 300
        at = local(due)
        self.say(f"2. Add a meal at {clock(due)} in the card's schedule sheet")
        await self.tap("header .pill", "Schedule")
        await self.tap(".add", "Add meal")
        await self.card_has("New meal")
        hours = (at.hour - 8) % 24  # a new meal starts at 08:00
        steps = [("Raise hour", hours)] if hours <= 12 else [("Lower hour", 24 - hours)]
        fives = at.minute // 5
        steps.append(("Raise minutes", fives) if fives <= 6 else ("Lower minutes", 12 - fives))
        for label, count in steps:
            for _ in range(count):
                await self.tap(".stepper .icon-btn", label)
        await self.wait_ui(
            f"return deepAll('.clock', card().shadowRoot)[0]?.textContent.trim() === "
            f"{json.dumps(card_clock(due))};",
            f"the form shows {card_clock(due)}",
        )
        await self.tap('input[type="text"]')
        await self.ui(self.browser.type_text, "Snack")
        await self.tap(".save", "Add meal")
        meal = await self.wait(
            lambda: next((m for m in self.snapshot["meals"] if m["label"] == "Snack"), None),
            "the new meal in the snapshot",
        )
        expected = {"time": clock(due), "scoops": 1, "days": [0, 1, 2, 3, 4, 5, 6]}
        if {k: meal[k] for k in expected} != expected or not meal["enabled"]:
            raise Check(f"The meal from the card: {meal}")
        if meal["status"] != "upcoming" or meal["next_at"] != due:
            raise Check(f"The new meal should be upcoming at {due}: {meal}")
        next_meal = self.snapshot["next_meal"]
        if next_meal is None or next_meal["meal_id"] != meal["id"]:
            raise Check(f"The next meal should be the new one: {next_meal}")
        await self.tap(".sheet .top .icon-btn", "Close")
        await self.row_status(meal["id"], "Upcoming")
        self.card_meal = meal

    async def feed_now(self) -> None:
        self.say("3. Feed now, 2 scoops, from the card")
        before = await self.feeder_state()
        total = before["firmware"]["total_fed_today"]
        await self.tap(".stepper .icon-btn", "Raise scoops")
        await self.tap(".hero .go", "Feed now")
        feeding = await self.wait(lambda: self.snapshot["feeding"], "the feed to start", 10)
        if feeding["scoops"] != 2 or feeding["source"] != "card":
            raise Check(f"The running feed: {feeding}")
        await self.card_has("Feeding 2 scoops")
        await self.idle()
        feed = self.feed(feeding["feed_id"])
        if not feed or feed["result"] != "ok" or feed["scoops"] != 2 or feed["food_low"]:
            raise Check(f"The feed from the card: {feed}")
        after = await self.feeder_state()
        if after["firmware"]["total_fed_today"] != total + 17 or after["firmware"]["portion"] != 17:
            raise Check(f"The feeder should have fed portion 17: {after['firmware']}")
        last = after["feeds"][-1]
        if last["scoops"] != 2 or not last["done"] or last["dispensed_g"] <= 0:
            raise Check(f"The feeder's feed: {last}")
        if not any(feeding["started_at"] <= t for t in self.door_open_at):
            raise Check("The card never showed the door open during the feed")
        await self.card_has("From the card")
        states = await self.ha.states()
        if float(states["sensor.petkit_mini_fed_today"]["state"]) <= 0:
            raise Check(f"Fed today: {states['sensor.petkit_mini_fed_today']}")

    async def double_tap(self) -> None:
        self.say("4. A double tap on Feed now sends one feed")
        await self.tap(".stepper .icon-btn", "Lower scoops")
        feeds = len((await self.feeder_state())["feeds"])
        recent = {f["id"] for f in self.snapshot["recent"]}
        await asyncio.sleep(TAP_GAP)
        await self.ui(self.browser.double_tap, ".hero .go", "Feed now")
        self._last_tap = time.monotonic()
        await self.wait(lambda: self.snapshot["feeding"], "the feed to start", 10)
        await self.idle()
        await asyncio.sleep(2)  # a second feed would have started by now
        new = [f for f in self.snapshot["recent"] if f["id"] not in recent]
        state = await self.feeder_state()
        if len(new) != 1 or new[0]["scoops"] != 1 or len(state["feeds"]) != feeds + 1:
            raise Check(f"A double tap fed {len(new)} times in HA: {new}")
        await self.card_has("Feed now")

    async def food_low(self) -> None:
        self.say("5. The hopper runs empty; the food-low alert comes after a minute")
        await self.idle()
        await self.feeder_post("/feeder", {"hopper_g": 0})
        await self.wait(lambda: self.snapshot["feeder"]["food_low"], "Food Low on", 15)
        low_at = self.food_low_changes[-1][0]
        await self.card_has("Food low since")

        self.say("   meanwhile: skip and unskip a later meal in Today")
        # A meal later today; the card offers Skip only for a meal still to come today.
        later = min(
            time.time() + 3 * 3600, local(time.time()).replace(hour=23, minute=59).timestamp()
        )
        meal_id = await self.save_meal("Dinner", later)
        await self.row_status(meal_id, "Upcoming")
        await self.tap(f'.row[data-key="meal:{meal_id}"] .skip', "Skip")
        await self.wait(lambda: self.status(meal_id) == "skipped", "the meal skipped")
        await self.row_status(meal_id, "Skipped")
        if self.meal(meal_id)["next_at"] <= later:
            raise Check(f"A skipped meal should not be fed today: {self.meal(meal_id)}")
        await self.tap(f'.row[data-key="meal:{meal_id}"] .skip', "Unskip")
        await self.wait(lambda: self.status(meal_id) == "upcoming", "the meal upcoming again")
        await self.row_status(meal_id, "Upcoming")

        self.say("   meanwhile: amount per scoop, and the feeder's button off")
        await self.tap("header .icon-btn", "Settings")
        await self.card_has("Amount per scoop")
        for _ in range(2):  # 10 g shows as 0.4 oz; two steps make 0.6 oz
            await self.tap(".stepper .icon-btn", "Raise amount per scoop")
        await self.tap(".switch", "Feeder button feeds")
        await self.wait(
            lambda: self.snapshot["feeder"]["button_enabled"] is False, "the button switch off"
        )
        if (await self.feeder_state())["firmware"]["button_enabled"]:
            raise Check("The feeder's button is still on in the firmware")
        await self.card_has("The button on the feeder does nothing.")
        await self.tap(".save", "Save")
        await self.wait(
            lambda: abs(self.snapshot["settings"]["grams_per_scoop"] - 17.0) < 0.05,
            "17 g per scoop",
        )
        await self.card_has("≈0.6 oz")  # the Feed now stepper's 1 scoop
        feeds = len((await self.feeder_state())["feeds"])
        recent = len(self.snapshot["recent"])
        await self.feeder_post("/button", {"hold_s": 0.3})
        await asyncio.sleep(4)
        state = await self.feeder_state()
        if len(state["feeds"]) != feeds or len(self.snapshot["recent"]) != recent:
            raise Check("A press on the turned-off button fed")
        if not any("press ignored" in line for line in state["logs"]):
            raise Check("The feeder did not log the ignored press")
        await self.tap("header .icon-btn", "Settings")
        await self.tap(".switch", "Feeder button feeds")
        await self.wait(lambda: self.snapshot["feeder"]["button_enabled"], "the button switch on")
        await self.tap(".sheet .top .icon-btn", "Close")

        alert = await self.wait(lambda: self.alert("food_low"), "the food-low alert", 90)
        waited = time.time() - low_at
        self.say(f"   food-low alert {waited:.0f} s after Food Low turned on")
        if waited < FOOD_LOW_SECONDS - 2:
            raise Check(f"The food-low alert came after {waited:.0f} s")
        await self.card_has("Food low")
        await self.card_has(alert["message"])
        sent = await self.wait(
            lambda: self.phone_got("petkit_feeder_food_low"), "the food-low alert on the phone"
        )
        if sent[0]["data"]["url"] != f"/{DASHBOARD}/{VIEW}":
            raise Check(f"The phone alert opens {sent[0]['data']}")
        notes = await self.ws.call({"type": "persistent_notification/get"})
        if not any(n["notification_id"] == "petkit_feeder_food_low" for n in notes):
            raise Check("No persistent notification for food low")

        self.say("   a feed while the food is low is marked")
        await self.tap(".hero .go", "Feed now")
        feeding = await self.wait(lambda: self.snapshot["feeding"], "the feed to start", 10)
        await self.idle()
        feed = self.feed(feeding["feed_id"])
        if not feed or not feed["food_low"] or feed["result"] != "ok":
            raise Check(f"A feed while low should be marked: {feed}")
        last = (await self.feeder_state())["feeds"][-1]
        if last["dispensed_g"] != 0 or last["food_seen"]:
            raise Check(f"An empty feeder should dispense nothing: {last}")
        await self.card_has("Food was low: the bowl may have less.")

    async def refill(self) -> None:
        self.say("6. Refill; the alert clears after a minute")
        await self.feeder_post("/refill")
        await self.wait(lambda: self.snapshot["feeder"]["food_low"] is False, "Food Low off", 15)
        ok_at = self.food_low_changes[-1][0]
        await self.card_has("Food OK")

        self.say("   meanwhile: a press on the feeder's button feeds")
        portion = (await self.feeder_state())["firmware"]["portion"]
        scoops = {10: 1, 17: 2, 23: 3, 28: 4, 33: 5}[int(portion)]
        recent = {f["id"] for f in self.snapshot["recent"]}
        await self.feeder_post("/button", {"hold_s": 0.3})
        await self.wait(
            lambda: [f for f in self.snapshot["recent"] if f["id"] not in recent],
            "the button's feed in Home Assistant",
            30,
        )
        feed = next(f for f in self.snapshot["recent"] if f["id"] not in recent)
        # The button feeds the portion the last feed set; a scoop is 17 g now.
        expected = {"source": "feeder_button", "scoops": scoops, "grams": scoops * 17.0}
        if {k: feed[k] for k in expected} != expected:
            raise Check(f"The button's feed: {feed}, expected {expected}")
        last = (await self.feeder_state())["feeds"][-1]
        if last["source"] != "button" or last["portion"] != portion:
            raise Check(f"The feeder's button feed: {last}")
        await self.card_has("Feeder button")

        await self.wait(lambda: not self.alert("food_low"), "the food-low alert to clear", 90)
        waited = time.time() - ok_at
        self.say(f"   food-low alert cleared {waited:.0f} s after Food Low turned off")
        if waited < FOOD_LOW_SECONDS - 2:
            raise Check(f"The food-low alert cleared after {waited:.0f} s")
        await self.wait(
            lambda: self.phone_got("petkit_feeder_food_low", "clear_notification"),
            "clear_notification on the phone",
        )
        await self.wait_ui(
            "return !deepAll('.alert-title', card().shadowRoot).length;", "no alert on the card"
        )

    async def offline_meal(self) -> None:
        due = next_minute(25)
        self.say(f"7. The feeder is offline at a meal's time ({clock(due)})")
        await self.idle()
        meal_id = await self.save_meal("Late lunch", due)
        await self.feeder_post("/feeder", {"online": False})
        await self.wait(lambda: not self.snapshot["feeder"]["online"], "the feeder offline", 30)
        await self.card_has("Offline")
        await self.wait(lambda: time.time() > due + 3, "the meal's time", 90)
        await self.wait(lambda: self.status(meal_id) == "waiting", "the meal waiting")
        await self.row_status(meal_id, "Waiting for feeder")
        if self.alert("feeder_offline"):
            raise Check("feeder_offline should wait 30 minutes")
        await self.feeder_post("/feeder", {"online": True})
        back = time.monotonic()
        await self.wait(lambda: self.snapshot["feeder"]["online"], "the feeder online", 90)
        self.say(f"   back online in Home Assistant after {time.monotonic() - back:.1f} s")
        await self.wait(lambda: self.status(meal_id) == "fed", "the waiting meal fed", 40)
        feed = self.feed(self.meal(meal_id)["feed_id"])
        if not feed or feed["source"] != "schedule" or feed["at"] < due:
            raise Check(f"The waiting meal's feed: {feed}")
        await self.row_status(meal_id, "Fed")

    async def card_meal_fed(self) -> None:
        meal = self.card_meal
        assert meal
        self.say(f"8. The meal from the card is fed at {clock(meal['next_at'])}")
        await self.idle()
        total = (await self.feeder_state())["firmware"]["total_fed_today"]
        timeout = meal["next_at"] - time.time() + 40
        await self.wait(lambda: self.status(meal["id"]) == "fed", "the card's meal fed", timeout)
        feed = self.feed(self.meal(meal["id"])["feed_id"])
        if not feed or feed["source"] != "schedule" or feed["result"] != "ok":
            raise Check(f"The card's meal's feed: {feed}")
        if not meal["next_at"] <= feed["at"] < meal["next_at"] + 10:
            raise Check(f"Fed at {feed['at']}, due {meal['next_at']}")
        if not any(feed["at"] <= t for t in self.door_open_at):
            raise Check("The card never showed the door open during the meal")
        state = await self.feeder_state()
        if state["firmware"]["total_fed_today"] < total + 10:
            raise Check(f"Total Fed Today did not go up: {state['firmware']}")
        await self.row_status(meal["id"], f"Fed {card_clock(feed['at'])}")
        self.card_meal_checked = True

    async def restart(self) -> None:
        due = next_minute(20)
        self.say(f"9. Home Assistant is down at a meal's time ({clock(due)})")
        await self.idle()
        meal_id = await self.save_meal("Supper", due)
        await self.stop_ha()
        saved = self.ha.read_store()
        if not saved or not any(m["id"] == meal_id for m in saved["meals"]):
            raise Check("The meal was not saved before the stop")
        await self.wait(lambda: time.time() > due + 5, "the meal's time", 90)
        started = time.time()
        await self.start_ha()
        await self.wait(lambda: self.status(meal_id) == "fed", "the late meal fed", 60)
        feed = self.feed(self.meal(meal_id)["feed_id"])
        if not feed or feed["at"] < started:
            raise Check(f"The late meal's feed: {feed}")
        self.say(f"   fed {feed['at'] - due:.0f} s late")
        # The card subscribes again by itself after the restart.
        await self.row_status(meal_id, "Fed", 60)

    async def feed_now_and_double_tap(self) -> None:
        await self.feed_now()
        await self.double_tap()

    async def food_low_and_refill(self) -> None:
        await self.food_low()
        await self.refill()

    async def steps_around_the_card_meal(self) -> None:
        """Steps 3 to 9, in the time until the card's meal is due.

        Each step runs only when it ends before that meal is due, so no step sees
        another's feed. The longest step that fits goes first; when none fits, the run
        waits for the card's meal (step 8).
        """
        steps: list[tuple[Callable[[], float], Callable[[], Any]]] = [
            (lambda: 150, self.food_low_and_refill),
            (lambda: next_minute(25) - time.time() + 35, self.offline_meal),
            (lambda: next_minute(20) - time.time() + 45, self.restart),
            (lambda: 35, self.feed_now_and_double_tap),
        ]
        assert self.card_meal
        while steps:
            left = self.card_meal["next_at"] - time.time() if not self.card_meal_checked else 1e9
            fits = [step for step in steps if step[0]() + 10 < left]
            if not fits:
                await self.card_meal_fed()
                continue
            step = max(fits, key=lambda step: step[0]())
            steps.remove(step)
            await step[1]()
        if not self.card_meal_checked:
            await self.card_meal_fed()

    def check_log(self) -> None:
        self.say("10. The Home Assistant log has no errors from petkit_feeder")
        bad = [
            line
            for line in self.ha.log_lines()
            if " ERROR " in line or " CRITICAL " in line or "Traceback" in line
        ]
        if bad:
            raise Check("Integration errors in the log:\n" + "\n".join(bad))

    # -- screenshots ---------------------------------------------------------------

    async def screenshots(self) -> None:
        self.say("Screenshots with the showcase scene")
        await self.stop_ha()
        data, feeder = SCENES["showcase"](time.time())
        self.ha.write_store(data)
        await self.feeder_post("/feeder", feeder)
        await self.start_ha()
        b = self.browser
        yesterday = (local(time.time()) - dt.timedelta(days=1)).date().isoformat()

        async def shot(name: str) -> None:
            await asyncio.sleep(1)
            await self.ui(b.screenshot, SCREENSHOTS / name)

        for size, prefix in ((TABLET, ""), (PHONE, "phone-")):
            await self.open_card(size)
            await self.card_has("Miso")
            await self.card_has("Average")
            await shot("phone.png" if prefix else "tablet.png")
            await self.tap("header .pill", "Schedule")
            await self.card_has("Dinner")
            await shot(f"{prefix}schedule.png")
            await self.tap(".sheet .top .icon-btn", "Close")
            await self.tap("header .icon-btn", "Settings")
            await self.card_has("Amount per scoop")
            await shot(f"{prefix}settings.png")
            await self.tap(".sheet .top .icon-btn", "Close")
            await self.tap(f'.day[data-date="{yesterday}"]')
            await self.wait_ui(
                "return deepAll('.feed', card().shadowRoot).length > 0;", "the day's feeds"
            )
            await self.ui(
                b.eval,
                "deepAll('.feeds', card().shadowRoot)[0]?.scrollIntoView({block: 'end'}); "
                "return true;",
            )
            await shot(f"{prefix}history-day.png")

        await self.open_card(TABLET, dark=True)
        await self.card_has("Average")
        await shot("tablet-dark.png")

        await self.feeder_post("/feeder", {"hopper_g": 20})
        await self.wait(lambda: self.alert("food_low"), "the food-low alert", 90)
        await self.open_card(TABLET)
        await self.card_has("Fill the feeder")
        await shot("alert.png")
        await self.open_card(PHONE)
        await self.card_has("Fill the feeder")
        await shot("phone-alert.png")
        await self.feeder_post("/refill")
        self.say(f"   written to {SCREENSHOTS.relative_to(ROOT)}/")


async def main(args: argparse.Namespace) -> int:
    run = Run(headed=args.headed)
    run.ha.prepare(fresh=True)
    await asyncio.to_thread(run.browser.close)  # a new browser profile
    run.http = aiohttp.ClientSession()
    try:
        async with fake.running(fresh=True, state_file=FEEDER_STATE) as sim:
            run.sim = sim
            try:
                await run.add_integration()
                await run.add_meal_in_card()
                await run.steps_around_the_card_meal()
                run.check_log()
                run.say("PASSED")
                if args.screenshots:
                    await run.screenshots()
                return 0
            except (Check, TimeoutError) as err:
                run.say(f"FAILED: {err}")
                await asyncio.to_thread(run.browser.screenshot, FAILURE_SHOT)
                print(f"Screenshot: {FAILURE_SHOT}\nLog: {run.ha.log_path}", file=sys.stderr)
                return 1
            finally:
                await run.stop_ha()
    finally:
        await run.http.close()
        await asyncio.to_thread(run.browser.close)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--screenshots", action="store_true", help="also write docs/screenshots/")
    parser.add_argument("--headed", action="store_true", help="show the browser")
    logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(name)s %(message)s")
    sys.exit(asyncio.run(main(parser.parse_args())))
