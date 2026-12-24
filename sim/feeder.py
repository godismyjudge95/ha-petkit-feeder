"""A fake Petkit Fresh Element Mini with the petkit-esphome firmware, on the ESPHome native API.

Home Assistant's own ESPHome integration connects to it as it does to the real feeder.
The fake speaks the plaintext native API (no noise encryption) with the protobuf
messages that ship with aioesphomeapi, and offers the firmware's entities with the
same names, object ids, keys, units, device classes and categories
(`petkit-esphome/petkit-mini.yaml`).

The model has two halves, as the real feeder does:
- The M0 controller: the door motor, the dispenser, the food sensor, AC and battery.
  It refuses to turn the dispenser when its food sensor sees no food.
- The ESPHome firmware: it asks the M0 for its status every 5 s, so the food, door,
  AC and battery entities follow the hardware up to 5 s late. Feed Now opens the
  door, waits 1.8 s, turns one scoop every 2 s, waits 2.5 s, closes the door, and only
  then adds the portion (firmware grams, read at that moment) to Total Fed Today,
  even when the M0 refused to dispense. Total Fed Today resets at local midnight and
  is restored across restarts; Last Feed Amount is restored but not published until
  the next feed; Portion Size goes back to 10 on a restart.

Control API (JSON), default http://127.0.0.1:8135:
  GET  /state       everything: hardware, firmware values, entity states, feeds, logs
  POST /feeder      {online, ac, battery_v, hopper_g, grams_per_scoop}
  POST /button      {hold_s}  press the button on the feeder (default 0.3 s)
  POST /refill      {grams}   fill the hopper (default: full)
  POST /midnight    run the firmware's midnight reset now
  POST /restart     restart the firmware (connections drop, back after a short boot)
  GET  /            a small control page

Run alone:  .venv/bin/python sim/feeder.py [--fresh]
"""

from __future__ import annotations

import argparse
import asyncio
from collections import deque
from collections.abc import Awaitable, Callable
import contextlib
from dataclasses import dataclass, field
from datetime import datetime, timedelta
import json
import logging
from pathlib import Path
import random
import time
from typing import Any

from aioesphomeapi import api_pb2 as pb
from aioesphomeapi.core import MESSAGE_TYPE_TO_PROTO
from aioesphomeapi.object_id import compute_object_id
from aiohttp import web
from google.protobuf.message import DecodeError, Message

LOG = logging.getLogger("sim.feeder")
SIM = Path(__file__).resolve().parent
STATIC = SIM / "static"
STATE_FILE = SIM / ".feeder" / "state.json"

API_HOST = "127.0.0.1"
API_PORT = 6053
CONTROL_PORT = 8135

NAME = "petkit-mini"
FRIENDLY_NAME = "Petkit Mini"
MAC = "C8:C9:A3:5E:7F:21"
MODEL = "esp_wroom_02"
ESPHOME_VERSION = "2026.12.0"
COMPILATION_TIME = "Dec 20 2026, 10:12:44"
API_VERSION = (1, 14)

HOPPER_CAPACITY_G = 1400.0
# Below this the food sensor sees no food: Food Low, and the M0 does not dispense.
FOOD_LOW_G = 60.0
DEFAULT_GRAMS_PER_SCOOP = 8.0
DEFAULT_BATTERY_V = 5.6
AC_RAW_CONNECTED = 512
DOOR_MOTOR_S = 1.0
BOOT_S = 2.0
WIFI_DBM = -61

DOOR_OPEN_DELAY_S = 1.8
SCOOP_S = 2.0
SETTLE_S = 2.5
FEED_BUTTON_DEBOUNCE_S = 0.05
PORTION_INITIAL = 10.0


def scoops_for(grams: float) -> int:
    """The firmware's portion table (Feed Now's lambda)."""
    if grams <= 10:
        scoops = 1
    elif grams <= 17:
        scoops = 2
    elif grams <= 23:
        scoops = 3
    elif grams <= 28:
        scoops = 4
    elif grams <= 33:
        scoops = 5
    else:
        scoops = 5 + int((grams - 25) / 3 + 0.5)
    return max(1, min(20, scoops))


def fnv1_hash(text: str) -> int:
    """ESPHome's entity key: 32-bit FNV-1 of the object id."""
    value = 2166136261
    for byte in text.encode():
        value = (value * 16777619) & 0xFFFFFFFF
        value ^= byte
    return value


# -- entities ----------------------------------------------------------------------


@dataclass(frozen=True)
class Entity:
    domain: str
    name: str
    info: dict[str, Any] = field(default_factory=dict)

    @property
    def object_id(self) -> str:
        return compute_object_id(self.name)

    @property
    def key(self) -> int:
        return fnv1_hash(self.object_id)


DIAGNOSTIC = pb.ENTITY_CATEGORY_DIAGNOSTIC
ENTITIES = (
    Entity("binary_sensor", "Wifi Reset Button"),
    Entity("binary_sensor", "Manual Feed Button"),
    Entity("binary_sensor", "Food Low", {"device_class": "problem"}),
    Entity("binary_sensor", "Door Activity"),
    Entity("binary_sensor", "AC Adapter Connected", {"device_class": "plug"}),
    Entity(
        "sensor",
        "Uptime",
        {
            "icon": "mdi:timer-outline",
            "unit_of_measurement": "s",
            "accuracy_decimals": 0,
            "device_class": "duration",
            "state_class": pb.STATE_CLASS_TOTAL_INCREASING,
            "entity_category": DIAGNOSTIC,
        },
    ),
    Entity(
        "sensor",
        "WiFi Signal",
        {
            "unit_of_measurement": "dBm",
            "accuracy_decimals": 0,
            "device_class": "signal_strength",
            "state_class": pb.STATE_CLASS_MEASUREMENT,
            "entity_category": DIAGNOSTIC,
        },
    ),
    Entity("sensor", "Battery Voltage", {"unit_of_measurement": "V", "accuracy_decimals": 3}),
    Entity("sensor", "Last Feed Amount", {"unit_of_measurement": "g", "accuracy_decimals": 1}),
    Entity("sensor", "Total Fed Today", {"unit_of_measurement": "g", "accuracy_decimals": 1}),
    Entity("sensor", "Calibration Step", {"accuracy_decimals": 0}),
    Entity(
        "number",
        "Portion Size",
        {
            "min_value": 1,
            "max_value": 50,
            "step": 1,
            "mode": pb.NUMBER_MODE_SLIDER,
            "unit_of_measurement": "g",
        },
    ),
    Entity(
        "switch",
        "Manual Feed Button Enabled",
        {"icon": "mdi:gesture-tap-button", "entity_category": pb.ENTITY_CATEGORY_CONFIG},
    ),
    Entity("button", "Feed Now"),
    Entity("button", "Start Calibration Sequence"),
    Entity("button", "Abort Calibration"),
    Entity("button", "Beep Test"),
    Entity("button", "Open Door"),
    Entity("button", "Close Door"),
)
BY_NAME = {e.name: e for e in ENTITIES}
BY_KEY = {e.key: e for e in ENTITIES}

LIST_MESSAGE = {
    "binary_sensor": pb.ListEntitiesBinarySensorResponse,
    "sensor": pb.ListEntitiesSensorResponse,
    "switch": pb.ListEntitiesSwitchResponse,
    "number": pb.ListEntitiesNumberResponse,
    "button": pb.ListEntitiesButtonResponse,
}
STATE_MESSAGE = {
    "binary_sensor": pb.BinarySensorStateResponse,
    "sensor": pb.SensorStateResponse,
    "switch": pb.SwitchStateResponse,
    "number": pb.NumberStateResponse,
}


def list_message(entity: Entity) -> Message:
    return LIST_MESSAGE[entity.domain](
        object_id=entity.object_id, key=entity.key, name=entity.name, **entity.info
    )


def state_message(entity: Entity, value: Any) -> Message:
    cls = STATE_MESSAGE[entity.domain]
    if value is None:
        return cls(key=entity.key, missing_state=True)
    return cls(key=entity.key, state=value)


# -- the feeder --------------------------------------------------------------------

LEVEL_LETTER = {
    pb.LOG_LEVEL_ERROR: "E",
    pb.LOG_LEVEL_WARN: "W",
    pb.LOG_LEVEL_INFO: "I",
    pb.LOG_LEVEL_CONFIG: "C",
    pb.LOG_LEVEL_DEBUG: "D",
}


class Feeder:
    """The M0 hardware and the ESPHome firmware on top of it."""

    def __init__(self, state_file: Path = STATE_FILE) -> None:
        self.state_file = state_file
        # Hardware.
        self.hopper_g = 1000.0
        self.grams_per_scoop = DEFAULT_GRAMS_PER_SCOOP
        self.ac = True
        self.battery_v = DEFAULT_BATTERY_V
        self.door_open = False
        self.door_moving_until = 0.0
        self.button_held = False
        self.food_led = False
        self.beeps = 0
        self.online = True
        # Restored firmware values.
        self.total_fed_today = 0.0
        self.last_feed_grams = 0.0
        self.button_enabled = True
        self.feeds: deque[dict[str, Any]] = deque(maxlen=30)
        self._load()
        self.logs: deque[tuple[int, str]] = deque(maxlen=200)
        self.state_listeners: list[Callable[[Entity, Any], None]] = []
        self.log_listeners: list[Callable[[int, str], None]] = []
        self._tasks: set[asyncio.Task] = set()
        self._runs: set[asyncio.Task] = set()
        self._boot()

    # -- persistence ---------------------------------------------------------------

    def _load(self) -> None:
        if not self.state_file.exists():
            return
        data = json.loads(self.state_file.read_text())
        self.hopper_g = data.get("hopper_g", self.hopper_g)
        self.grams_per_scoop = data.get("grams_per_scoop", self.grams_per_scoop)
        self.ac = data.get("ac", self.ac)
        self.battery_v = data.get("battery_v", self.battery_v)
        self.total_fed_today = data.get("total_fed_today", 0.0)
        self.last_feed_grams = data.get("last_feed_grams", 0.0)
        self.button_enabled = data.get("button_enabled", True)
        self.feeds.extend(data.get("feeds", []))

    def save(self) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        data = {
            "hopper_g": self.hopper_g,
            "grams_per_scoop": self.grams_per_scoop,
            "ac": self.ac,
            "battery_v": self.battery_v,
            "total_fed_today": self.total_fed_today,
            "last_feed_grams": self.last_feed_grams,
            "button_enabled": self.button_enabled,
            "feeds": list(self.feeds),
        }
        self.state_file.write_text(json.dumps(data, indent=2))

    # -- firmware boot -------------------------------------------------------------

    def _boot(self) -> None:
        """The firmware's globals and published states right after a (re)start."""
        self.booted_at = time.monotonic()
        self.portion = PORTION_INITIAL
        self.scoops_pending = 0
        self.cal_active = False
        self.cal_step = 0
        self.food_low_state = False
        self.door_state_raw = -1
        self.ac_voltage_raw = 0
        self.battery_voltage_mv = 0
        self.states: dict[int, Any] = {e.key: None for e in ENTITIES if e.domain != "button"}
        self.publish("Wifi Reset Button", False)
        self.publish("Manual Feed Button", False)
        self.publish("Portion Size", self.portion)
        self.publish("Manual Feed Button Enabled", self.button_enabled)
        self._evaluate_templates()

    async def start(self) -> None:
        self._spawn(self._loop())
        for interval, update in (
            (5, self._m0_status),
            (5, lambda: self.publish("Battery Voltage", self.battery_voltage_mv / 100)),
            (30, lambda: self.publish("Total Fed Today", self.total_fed_today)),
            (2, lambda: self.publish("Calibration Step", self.cal_step if self.cal_active else 0)),
            (60, lambda: self.publish("Uptime", round(self.uptime))),
            (60, lambda: self.publish("WiFi Signal", WIFI_DBM + random.randint(-3, 3))),
        ):
            self._spawn(self._poll(interval, update))
        self._spawn(self._midnight_forever())

    async def stop(self) -> None:
        for task in [*self._tasks, *self._runs]:
            task.cancel()
        self._tasks.clear()
        self._runs.clear()

    async def restart(self) -> None:
        """A firmware restart: running automations stop, globals start over."""
        await self.stop()
        self.log(pb.LOG_LEVEL_INFO, "app", "Forcing a reboot...")
        self._boot()
        await self.start()

    def _spawn(self, coro: Awaitable[None], runs: bool = False) -> None:
        group = self._runs if runs else self._tasks
        task = asyncio.ensure_future(coro)
        group.add(task)
        task.add_done_callback(group.discard)

    @property
    def uptime(self) -> float:
        return time.monotonic() - self.booted_at

    async def _poll(self, interval: float, update: Callable[[], None]) -> None:
        # ESPHome starts each interval at a random offset of up to half of it, at most 5 s.
        await asyncio.sleep(random.uniform(0, min(interval / 2, 5)))
        while True:
            update()
            await asyncio.sleep(interval)

    async def _loop(self) -> None:
        while True:
            await asyncio.sleep(0.05)
            self._evaluate_templates()

    def _evaluate_templates(self) -> None:
        self.publish_if_changed("Food Low", self.food_low_state)
        self.publish_if_changed("Door Activity", self.door_state_raw != 0)
        self.publish_if_changed("AC Adapter Connected", self.ac_voltage_raw > 100)

    async def _midnight_forever(self) -> None:
        while True:
            now = datetime.now().astimezone()
            midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
            await asyncio.sleep((midnight - now).total_seconds())
            self.midnight()

    def midnight(self) -> None:
        self.log(pb.LOG_LEVEL_INFO, "petkit", "Midnight: resetting daily intake counter")
        self.total_fed_today = 0.0
        self.publish("Total Fed Today", 0.0)
        self.save()

    # -- publishing ----------------------------------------------------------------

    def publish(self, name: str, value: Any) -> None:
        entity = BY_NAME[name]
        self.states[entity.key] = value
        for listener in list(self.state_listeners):
            listener(entity, value)
        if name == "Food Low":
            self._food_low_led(value)

    def publish_if_changed(self, name: str, value: Any) -> None:
        if self.states[BY_NAME[name].key] != value:
            self.publish(name, value)

    def log(self, level: int, tag: str, message: str) -> None:
        line = f"[{LEVEL_LETTER.get(level, 'D')}][{tag}]: {message}"
        self.logs.append((level, line))
        LOG.debug(line)
        for listener in list(self.log_listeners):
            listener(level, line)

    # -- M0 controller -------------------------------------------------------------

    @property
    def food_seen(self) -> bool:
        return self.hopper_g >= FOOD_LOW_G

    @property
    def door_moving(self) -> bool:
        return time.monotonic() < self.door_moving_until

    def _m0_status(self) -> None:
        self.door_state_raw = 1 if self.door_open or self.door_moving else 0
        self.food_low_state = not self.food_seen
        self.ac_voltage_raw = AC_RAW_CONNECTED if self.ac else 0
        self.battery_voltage_mv = round(self.battery_v * 100)

    def _m0_open_door(self) -> None:
        self.door_open = True
        self.door_moving_until = time.monotonic() + DOOR_MOTOR_S

    def _m0_close_door(self) -> None:
        self.door_open = False
        self.door_moving_until = time.monotonic() + DOOR_MOTOR_S

    def _m0_dispense(self) -> float:
        if not self.food_seen:
            return 0.0
        grams = min(self.grams_per_scoop, self.hopper_g)
        self.hopper_g = round(self.hopper_g - grams, 2)
        return grams

    def _food_low_led(self, low: bool) -> None:
        self.food_led = low
        message = "Food Low: lighting indicator LED" if low else "Food OK: indicator LED off"
        self.log(pb.LOG_LEVEL_INFO, "petkit", message)

    # -- firmware automations ------------------------------------------------------

    def press(self, entity: Entity, source: str = "api") -> None:
        """A ButtonCommandRequest (or `button.press` in the firmware)."""
        name = entity.name
        if name == "Feed Now":
            self._spawn(self._feed_now(source), runs=True)
        elif name == "Start Calibration Sequence":
            self.cal_active, self.cal_step = True, 0
            self.log(pb.LOG_LEVEL_INFO, "petkit", "==== KALIBRERING STARTAD ====")
        elif name == "Abort Calibration":
            self.cal_active, self.cal_step = False, 0
            self.log(pb.LOG_LEVEL_INFO, "petkit", "==== KALIBRERING AVBRUTEN ====")
        elif name == "Beep Test":
            self.beeps += 1
            self.log(pb.LOG_LEVEL_INFO, "petkit", "Sent BEEP test (3x 200ms)")
        elif name == "Open Door":
            self._m0_open_door()
            self.log(pb.LOG_LEVEL_INFO, "petkit", "Sent OPEN DOOR (255, 255)")
        elif name == "Close Door":
            self._m0_close_door()
            self.log(pb.LOG_LEVEL_INFO, "petkit", "Sent CLOSE DOOR (255, 255)")

    def set_number(self, entity: Entity, value: float) -> None:
        info = entity.info
        if not info["min_value"] <= value <= info["max_value"]:
            self.log(pb.LOG_LEVEL_WARN, "number", f"'{entity.name}': Value {value} out of range")
            return
        self.portion = float(value)
        self.publish(entity.name, self.portion)

    def set_switch(self, entity: Entity, on: bool) -> None:
        self.button_enabled = on
        self.publish(entity.name, on)
        self.save()

    async def _feed_now(self, source: str) -> None:
        self.scoops_pending = scoops_for(self.portion)
        self.log(
            pb.LOG_LEVEL_INFO,
            "petkit",
            f"FeedNow: target {self.portion:.1f}g → {self.scoops_pending} scoops (adaptive)",
        )
        feed = {
            "at": datetime.now().astimezone().isoformat(timespec="seconds"),
            "source": source,
            "scoops": self.scoops_pending,
            "dispensed_g": 0.0,
            "food_seen": self.food_seen,
            "done": False,
        }
        self.feeds.append(feed)
        self._m0_open_door()
        self.log(pb.LOG_LEVEL_INFO, "petkit", "FeedNow: opening door")
        await asyncio.sleep(DOOR_OPEN_DELAY_S)
        for _ in range(self.scoops_pending):
            feed["dispensed_g"] = round(feed["dispensed_g"] + self._m0_dispense(), 2)
            self.log(pb.LOG_LEVEL_INFO, "petkit", "FeedNow: scoop")
            await asyncio.sleep(SCOOP_S)
        await asyncio.sleep(SETTLE_S)
        self._m0_close_door()
        grams = self.portion
        self.last_feed_grams = grams
        self.total_fed_today += grams
        self.publish("Last Feed Amount", grams)
        self.publish("Total Fed Today", self.total_fed_today)
        feed.update(portion=grams, done=True)
        self.save()
        self.log(pb.LOG_LEVEL_INFO, "petkit", "FeedNow: done, closing door")

    async def _calibration_step(self) -> None:
        self.cal_step += 1
        scoops = 10 if 1 <= self.cal_step <= 5 else 5 if 6 <= self.cal_step <= 10 else 0
        self.scoops_pending = scoops
        if scoops == 0:
            self.cal_active, self.cal_step = False, 0
            self.log(pb.LOG_LEVEL_INFO, "petkit", "==== KALIBRERING KLAR ====")
            return
        step = f"==== CAL STEG {self.cal_step}: {scoops} scoops ===="
        self.log(pb.LOG_LEVEL_INFO, "petkit", step)
        self._m0_open_door()
        await asyncio.sleep(DOOR_OPEN_DELAY_S)
        for _ in range(self.scoops_pending):
            self._m0_dispense()
            await asyncio.sleep(SCOOP_S)
        await asyncio.sleep(SETTLE_S)
        self._m0_close_door()

    async def press_button(self, hold_s: float = 0.3) -> None:
        """Press the button on the feeder for `hold_s` seconds."""
        self.button_held = True
        try:
            await asyncio.sleep(min(hold_s, FEED_BUTTON_DEBOUNCE_S))
            if hold_s < FEED_BUTTON_DEBOUNCE_S:
                return
            self.publish("Manual Feed Button", True)
            if self.cal_active:
                self._spawn(self._calibration_step(), runs=True)
            elif self.button_enabled:
                self.press(BY_NAME["Feed Now"], source="button")
            else:
                self.log(pb.LOG_LEVEL_INFO, "main", "Manual feed button is disabled; press ignored")
            await asyncio.sleep(hold_s - FEED_BUTTON_DEBOUNCE_S)
        finally:
            self.button_held = False
            if self.states[BY_NAME["Manual Feed Button"].key]:
                self.publish("Manual Feed Button", False)

    # -- control -------------------------------------------------------------------

    def control(self, data: dict[str, Any]) -> None:
        if "ac" in data:
            self.ac = bool(data["ac"])
        if "battery_v" in data:
            self.battery_v = max(0.0, float(data["battery_v"]))
        if "hopper_g" in data:
            self.hopper_g = max(0.0, min(HOPPER_CAPACITY_G, float(data["hopper_g"])))
        if "grams_per_scoop" in data:
            self.grams_per_scoop = max(0.0, float(data["grams_per_scoop"]))
        self.save()

    def refill(self, grams: float | None = None) -> None:
        self.hopper_g = (
            HOPPER_CAPACITY_G
            if grams is None
            else min(HOPPER_CAPACITY_G, self.hopper_g + max(0.0, grams))
        )
        self.save()

    def public(self) -> dict[str, Any]:
        return {
            "online": self.online,
            "uptime_s": round(self.uptime, 1),
            "hardware": {
                "ac": self.ac,
                "battery_v": self.battery_v,
                "hopper_g": self.hopper_g,
                "hopper_capacity_g": HOPPER_CAPACITY_G,
                "food_low_below_g": FOOD_LOW_G,
                "food_seen": self.food_seen,
                "grams_per_scoop": self.grams_per_scoop,
                "door_open": self.door_open,
                "door_moving": self.door_moving,
                "button_held": self.button_held,
                "food_led": self.food_led,
                "beeps": self.beeps,
            },
            "firmware": {
                "portion": self.portion,
                "scoops_for_portion": scoops_for(self.portion),
                "total_fed_today": self.total_fed_today,
                "last_feed_grams": self.last_feed_grams,
                "button_enabled": self.button_enabled,
                "cal_active": self.cal_active,
                "cal_step": self.cal_step,
                "feeding": bool(self._runs),
            },
            "entities": {
                f"{e.domain}.{e.object_id}": self.states.get(e.key)
                for e in ENTITIES
                if e.domain != "button"
            },
            "feeds": list(self.feeds),
            "logs": [line for _, line in list(self.logs)[-40:]],
        }


# -- native API --------------------------------------------------------------------

TYPE_OF = {cls: number for number, cls in MESSAGE_TYPE_TO_PROTO.items()}


def _varint(value: int) -> bytes:
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def encode_frame(message: Message) -> bytes:
    data = message.SerializeToString()
    return b"\x00" + _varint(len(data)) + _varint(TYPE_OF[type(message)]) + data


async def _read_varint(reader: asyncio.StreamReader) -> int:
    value = shift = 0
    while True:
        byte = (await reader.readexactly(1))[0]
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value
        shift += 7
        if shift > 28:
            raise ValueError("varint too long")


# Messages that the ESPHome integration may send and that this firmware ignores:
# no Home Assistant actions or state imports, no bluetooth proxy, no voice assistant.
IGNORED = (
    pb.SubscribeHomeassistantServicesRequest,
    pb.SubscribeHomeAssistantStatesRequest,
    pb.HomeAssistantStateResponse,
    pb.HomeassistantActionResponse,
    pb.GetTimeResponse,
    pb.PingResponse,
    pb.AuthenticationRequest,
    pb.SubscribeBluetoothLEAdvertisementsRequest,
    pb.UnsubscribeBluetoothLEAdvertisementsRequest,
    pb.SubscribeBluetoothConnectionsFreeRequest,
    pb.BluetoothScannerSetModeRequest,
    pb.SubscribeVoiceAssistantRequest,
    pb.VoiceAssistantConfigurationRequest,
    pb.ExecuteServiceRequest,
)


class ApiServer:
    """The ESPHome native API server of the fake feeder."""

    def __init__(self, feeder: Feeder, host: str = API_HOST, port: int = API_PORT) -> None:
        self.feeder = feeder
        self.host = host
        self.port = port
        self.sessions: set[_Session] = set()
        self.sessions_opened = 0
        self._server: asyncio.Server | None = None
        feeder.state_listeners.append(self._on_state)
        feeder.log_listeners.append(self._on_log)

    async def listen(self) -> None:
        if self._server is None:
            self._server = await asyncio.start_server(self._accept, self.host, self.port)
            LOG.info("Feeder API listens on %s:%s", self.host, self.port)

    async def close(self, disconnect: bool = False) -> None:
        """Stop listening and drop the clients.

        `disconnect` says goodbye first, as the firmware does on a restart; without
        it the connections just die, as on a lost Wi-Fi link.
        """
        if self._server:
            self._server.close()
            self._server = None
        for session in list(self.sessions):
            if disconnect:
                session.send(pb.DisconnectRequest())
                session.close()
            else:
                session.abort()
        self.sessions.clear()

    def _on_state(self, entity: Entity, value: Any) -> None:
        message = state_message(entity, value)
        for session in list(self.sessions):
            if session.states:
                session.send(message)

    def _on_log(self, level: int, line: str) -> None:
        for session in list(self.sessions):
            if session.log_level and level <= session.log_level:
                session.send(pb.SubscribeLogsResponse(level=level, message=line.encode()))

    async def _accept(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        session = _Session(self, reader, writer)
        self.sessions.add(session)
        try:
            await session.run()
        except (asyncio.IncompleteReadError, ConnectionError, ValueError, DecodeError) as err:
            LOG.debug("Session ended: %r", err)
        finally:
            self.sessions.discard(session)
            session.close()


class _Session:
    """One API client."""

    def __init__(
        self, server: ApiServer, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        self.server = server
        self.feeder = server.feeder
        self.reader = reader
        self.writer = writer
        self.hello = False
        self.states = False
        self.log_level = 0
        self.client_info = ""

    def send(self, message: Message) -> None:
        if not self.writer.is_closing():
            self.writer.write(encode_frame(message))

    def close(self) -> None:
        if not self.writer.is_closing():
            self.writer.close()

    def abort(self) -> None:
        self.writer.transport.abort()

    async def read(self) -> Message:
        if (await self.reader.readexactly(1)) != b"\x00":
            raise ValueError("not a plaintext frame")
        length = await _read_varint(self.reader)
        kind = await _read_varint(self.reader)
        data = await self.reader.readexactly(length) if length else b""
        cls = MESSAGE_TYPE_TO_PROTO.get(kind)
        if cls is None:
            LOG.debug("Unknown message type %s ignored", kind)
            return pb.PingResponse()
        return cls.FromString(data)

    async def run(self) -> None:
        while True:
            message = await self.read()
            if not self.hello and not isinstance(message, pb.HelloRequest):
                LOG.info("Message before hello: %s; closing", type(message).__name__)
                return
            if self.handle(message) is False:
                await self.writer.drain()
                return
            await self.writer.drain()

    def handle(self, message: Message) -> bool | None:
        feeder = self.feeder
        match message:
            case pb.HelloRequest():
                self.hello = True
                self.client_info = message.client_info
                self.server.sessions_opened += 1
                LOG.info("Client %s connected", self.client_info)
                self.send(
                    pb.HelloResponse(
                        api_version_major=API_VERSION[0],
                        api_version_minor=API_VERSION[1],
                        server_info=f"{NAME} (esphome v{ESPHOME_VERSION})",
                        name=NAME,
                    )
                )
            case pb.DisconnectRequest():
                self.send(pb.DisconnectResponse())
                return False
            case pb.DisconnectResponse():
                return False
            case pb.PingRequest():
                self.send(pb.PingResponse())
            case pb.DeviceInfoRequest():
                self.send(device_info())
            case pb.ListEntitiesRequest():
                for entity in ENTITIES:
                    self.send(list_message(entity))
                self.send(pb.ListEntitiesDoneResponse())
            case pb.SubscribeStatesRequest():
                self.states = True
                for entity in ENTITIES:
                    if entity.domain != "button":
                        self.send(state_message(entity, feeder.states[entity.key]))
            case pb.SubscribeLogsRequest():
                self.log_level = message.level
                if message.dump_config:
                    for line in config_dump():
                        config = pb.LOG_LEVEL_CONFIG
                        self.send(pb.SubscribeLogsResponse(level=config, message=line.encode()))
            case pb.ButtonCommandRequest() if _is(message.key, "button"):
                feeder.press(BY_KEY[message.key])
            case pb.NumberCommandRequest() if _is(message.key, "number"):
                feeder.set_number(BY_KEY[message.key], message.state)
            case pb.SwitchCommandRequest() if _is(message.key, "switch"):
                feeder.set_switch(BY_KEY[message.key], message.state)
            case pb.GetTimeRequest():
                self.send(pb.GetTimeResponse(epoch_seconds=int(time.time())))
            case pb.DeviceCapabilitiesRequest():
                self.send(pb.DeviceCapabilitiesResponse())
            case _ if isinstance(message, IGNORED):
                pass
            case _:
                LOG.debug("Ignored %s", type(message).__name__)
        return None


def _is(key: int, domain: str) -> bool:
    return key in BY_KEY and BY_KEY[key].domain == domain


def device_info() -> pb.DeviceInfoResponse:
    return pb.DeviceInfoResponse(
        name=NAME,
        friendly_name=FRIENDLY_NAME,
        mac_address=MAC,
        esphome_version=ESPHOME_VERSION,
        compilation_time=COMPILATION_TIME,
        model=MODEL,
        manufacturer="Espressif",
        webserver_port=80,
    )


def config_dump() -> list[str]:
    lines = [
        f"[C][app]: ESPHome version {ESPHOME_VERSION} compiled on {COMPILATION_TIME}",
        f"[C][api]: Server: Address: {NAME}.local:{API_PORT}",
        "[C][api]:   Noise encryption: NO",
    ]
    for entity in ENTITIES:
        lines.append(f"[C][{entity.domain}]: '{entity.name}' (key {entity.key:#010x})")
    return lines


# -- simulator: feeder, API and control together -----------------------------------


class Simulator:
    """The fake feeder with its API server; `online` and `restart` act on both."""

    def __init__(self, state_file: Path = STATE_FILE, api_port: int = API_PORT) -> None:
        self.feeder = Feeder(state_file)
        self.api = ApiServer(self.feeder, port=api_port)
        self._restarting: asyncio.Task | None = None

    async def start(self) -> None:
        await self.feeder.start()
        await self.api.listen()

    async def stop(self) -> None:
        await self.api.close()
        await self.feeder.stop()

    async def set_online(self, online: bool) -> None:
        self.feeder.online = online
        if online:
            await self.api.listen()
        else:
            await self.api.close()

    async def restart(self) -> None:
        await self.api.close(disconnect=True)
        await self.feeder.restart()
        await asyncio.sleep(BOOT_S)
        if self.feeder.online:
            await self.api.listen()

    def public(self) -> dict[str, Any]:
        return {
            **self.feeder.public(),
            "api": {
                "port": self.api.port,
                "listening": self.api._server is not None,
                "sessions": len(self.api.sessions),
                "sessions_opened": self.api.sessions_opened,
                "clients": sorted(s.client_info for s in self.api.sessions),
            },
        }


def control_app(sim: Simulator) -> web.Application:
    feeder = sim.feeder

    async def body(request: web.Request) -> dict[str, Any]:
        if not request.can_read_body:
            return {}
        return await request.json()

    async def index(_: web.Request) -> web.FileResponse:
        return web.FileResponse(STATIC / "feeder.html")

    async def get_state(_: web.Request) -> web.Response:
        return web.json_response(sim.public())

    async def post_feeder(request: web.Request) -> web.Response:
        data = await body(request)
        feeder.control(data)
        if "online" in data:
            await sim.set_online(bool(data["online"]))
        return web.json_response(sim.public())

    async def post_button(request: web.Request) -> web.Response:
        hold = float((await body(request)).get("hold_s", 0.3))
        feeder._spawn(feeder.press_button(hold))
        await asyncio.sleep(0)
        return web.json_response(sim.public())

    async def post_refill(request: web.Request) -> web.Response:
        grams = (await body(request)).get("grams")
        feeder.refill(None if grams is None else float(grams))
        return web.json_response(sim.public())

    async def post_midnight(_: web.Request) -> web.Response:
        feeder.midnight()
        return web.json_response(sim.public())

    async def post_restart(_: web.Request) -> web.Response:
        if sim._restarting is None or sim._restarting.done():
            sim._restarting = asyncio.create_task(sim.restart())
        await asyncio.sleep(0)
        return web.json_response(sim.public())

    app = web.Application()
    app.add_routes(
        [
            web.get("/", index),
            web.get("/state", get_state),
            web.post("/feeder", post_feeder),
            web.post("/button", post_button),
            web.post("/refill", post_refill),
            web.post("/midnight", post_midnight),
            web.post("/restart", post_restart),
        ]
    )
    return app


async def start_control(sim: Simulator, port: int = CONTROL_PORT) -> web.AppRunner:
    runner = web.AppRunner(control_app(sim), access_log=None)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", port).start()
    LOG.info("Feeder control on http://127.0.0.1:%s/", port)
    return runner


@contextlib.asynccontextmanager
async def running(fresh: bool = False, state_file: Path = STATE_FILE):  # type: ignore[no-untyped-def]
    """The simulator with its control API, for other scripts."""
    if fresh:
        state_file.unlink(missing_ok=True)
    sim = Simulator(state_file)
    await sim.start()
    runner = await start_control(sim)
    try:
        yield sim
    finally:
        await runner.cleanup()
        await sim.stop()


async def _main(fresh: bool) -> None:
    async with running(fresh):
        await asyncio.Event().wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--fresh", action="store_true", help="forget the saved feeder state")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(_main(args.fresh))
