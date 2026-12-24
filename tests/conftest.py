"""Shared fixtures: a fake ESPHome feeder in the registries, its firmware, and a card."""

from __future__ import annotations

import asyncio
from collections.abc import Generator
import datetime as dt
from typing import Any
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

from freezegun.api import FrozenDateTimeFactory
from homeassistant.components import persistent_notification
from homeassistant.components.switch import DATA_COMPONENT as SWITCH_COMPONENT
from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_call_later
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
    async_mock_service,
)

from custom_components.petkit_feeder.const import (
    CONF_DEVICE_ID,
    CONF_NOTIFY_SERVICES,
    CONF_PERSISTENT_NOTIFICATION,
    DOMAIN,
    STORAGE_KEY,
)
from custom_components.petkit_feeder.feeds import SCOOP_PORTIONS, feed_seconds
from custom_components.petkit_feeder.hub import FeederHub
from custom_components.petkit_feeder.roles import ROLES, Role

MAC = "C8:2B:96:29:7C:34"
# The tests start at 07:55 on Thursday 24 December 2026, in the test time zone (US/Pacific).
START_CLOCK = "07:55"
TZ = ZoneInfo("US/Pacific")

ENTITY_IDS = {
    Role.FEED: "button.petkit_mini_feed_now",
    Role.PORTION: "number.petkit_mini_portion_size",
    Role.TOTAL_TODAY: "sensor.petkit_mini_total_fed_today",
    Role.LAST_AMOUNT: "sensor.petkit_mini_last_feed_amount",
    Role.FOOD_LOW: "binary_sensor.petkit_mini_food_low",
    Role.DOOR: "binary_sensor.petkit_mini_door_activity",
    Role.AC_POWER: "binary_sensor.petkit_mini_ac_adapter_connected",
    Role.BATTERY_VOLTAGE: "sensor.petkit_mini_battery_voltage",
    Role.FEEDER_BUTTON: "binary_sensor.petkit_mini_manual_feed_button",
    Role.BUTTON_ENABLED: "switch.petkit_mini_manual_feed_button_enabled",
    Role.WIFI_SIGNAL: "sensor.petkit_mini_wifi_signal",
}


def local(clock: str, day: dt.date | None = None) -> dt.datetime:
    """A local time today (24 December 2026) or on `day`."""
    hour, minute = (int(part) for part in clock.split(":"))
    day = day or dt.date(2026, 12, 24)
    return dt.datetime.combine(day, dt.time(hour, minute), tzinfo=TZ)


@pytest.fixture(autouse=True)
def start_clock(freezer: FrozenDateTimeFactory) -> None:
    """Start every test at 07:55 local time, before Home Assistant and its tokens exist."""
    freezer.move_to(local(START_CLOCK))


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: None) -> None:
    """Let Home Assistant load the integration from custom_components."""


@pytest.fixture(autouse=True)
def patch_frontend() -> Generator[None]:
    """The card register needs HTTP and Lovelace storage, which tests do not set up."""
    with patch("custom_components.petkit_feeder.async_register_frontend", new=AsyncMock()):
        yield


class Firmware:
    """The feeder's ESPHome firmware, as Home Assistant sees it through its entities."""

    def __init__(self, hass: HomeAssistant, roles: dict[Role, str]) -> None:
        self.hass = hass
        self.roles = roles
        self.online = True
        # False: the feeder takes the press, but Total Fed Today never goes up.
        self.confirms = True
        self.total = 0.0
        self.presses: list[float] = []
        self.food_low = False
        self.button_enabled = True
        hass.services.async_register("number", "set_value", self._set_value)
        hass.services.async_register("button", "press", self._press)
        self._publish_all()

    def take_switch_services(self) -> None:
        """Answer switch services for the feeder's switch, after Home Assistant's switch set up.

        Other switches, such as the meal schedule, still go to their entities.
        """
        self.hass.services.async_register("switch", "turn_on", self._switch)
        self.hass.services.async_register("switch", "turn_off", self._switch)

    def _set(self, role: Role, state: Any, **attributes: Any) -> None:
        if role in self.roles:
            value = state if self.online else STATE_UNAVAILABLE
            self.hass.states.async_set(self.roles[role], value, attributes)

    def _publish_all(self) -> None:
        self._set(Role.FEED, STATE_UNKNOWN)
        self._set(Role.PORTION, "10", min=1, max=50, unit_of_measurement="g")
        self._set(Role.TOTAL_TODAY, str(self.total), unit_of_measurement="g")
        self._set(Role.LAST_AMOUNT, "0", unit_of_measurement="g")
        self._set(Role.FOOD_LOW, STATE_ON if self.food_low else STATE_OFF)
        self._set(Role.DOOR, STATE_OFF)
        self._set(Role.AC_POWER, STATE_ON)
        self._set(Role.BATTERY_VOLTAGE, "5.9", unit_of_measurement="V")
        self._set(Role.FEEDER_BUTTON, STATE_OFF)
        self._set(Role.BUTTON_ENABLED, STATE_ON if self.button_enabled else STATE_OFF)
        self._set(Role.WIFI_SIGNAL, "-61", unit_of_measurement="dBm")

    @property
    def portion(self) -> float:
        return float(self.hass.states.get(self.roles[Role.PORTION]).state)

    async def _set_value(self, call: ServiceCall) -> None:
        assert call.data["entity_id"] == self.roles[Role.PORTION]
        self._set(Role.PORTION, str(call.data["value"]), min=1, max=50)

    async def _press(self, call: ServiceCall) -> None:
        assert call.data["entity_id"] == self.roles[Role.FEED]
        if not self.online:
            return
        portion = self.portion
        self.presses.append(portion)
        scoops = next(key for key, value in SCOOP_PORTIONS.items() if value == portion)
        self._dispense(scoops, portion)

    async def _switch(self, call: ServiceCall) -> None:
        entity_id = call.data["entity_id"]
        if isinstance(entity_id, list):
            [entity_id] = entity_id
        if entity_id != self.roles.get(Role.BUTTON_ENABLED):
            entity = self.hass.data[SWITCH_COMPONENT].get_entity(entity_id)
            await (entity.async_turn_on() if call.service == "turn_on" else entity.async_turn_off())
            return
        self.button_enabled = call.service == "turn_on"
        self._set(Role.BUTTON_ENABLED, STATE_ON if self.button_enabled else STATE_OFF)

    def _dispense(self, scoops: int, portion: float) -> None:
        @callback
        def done(_now: Any) -> None:
            if self.confirms and self.online:
                self.total += portion
                self._set(Role.TOTAL_TODAY, str(self.total))
                self._set(Role.LAST_AMOUNT, str(portion))

        async_call_later(self.hass, feed_seconds(scoops), done)

    # -- what people and the world do ----------------------------------------------

    def go_offline(self) -> None:
        self.online = False
        self._publish_all()

    def go_online(self) -> None:
        self.online = True
        self._publish_all()

    def set_food_low(self, low: bool) -> None:
        self.food_low = low
        self._set(Role.FOOD_LOW, STATE_ON if low else STATE_OFF)

    def press_feeder_button(self, scoops: int = 1) -> None:
        """Someone presses the button on the feeder for a short moment."""
        self._set(Role.FEEDER_BUTTON, STATE_ON)
        self._set(Role.FEEDER_BUTTON, STATE_OFF)
        self._dispense(scoops, SCOOP_PORTIONS[scoops])

    def feed_from_device_page(self, scoops: int = 1) -> None:
        """Someone presses Feed Now on the ESPHome device page."""
        self._set(Role.PORTION, str(SCOOP_PORTIONS[scoops]))
        self._dispense(scoops, SCOOP_PORTIONS[scoops])

    def reset_total(self) -> None:
        """Midnight, or a feeder restart."""
        self.total = 0.0
        self._set(Role.TOTAL_TODAY, "0.0")


def add_feeder_device(
    hass: HomeAssistant, roles: tuple[Role, ...] = tuple(ENTITY_IDS)
) -> tuple[dr.DeviceEntry, dict[Role, str]]:
    """The ESPHome device "Petkit Mini" with the entities of these roles."""
    esphome = MockConfigEntry(domain="esphome", title="Petkit Mini", unique_id=MAC.lower())
    esphome.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=esphome.entry_id,
        connections={(dr.CONNECTION_NETWORK_MAC, MAC.lower())},
        name="Petkit Mini",
        manufacturer="Espressif",
        model="esp_wroom_02",
    )
    registry = er.async_get(hass)
    found: dict[Role, str] = {}
    for spec in ROLES:
        if spec.role not in roles:
            continue
        entry = registry.async_get_or_create(
            spec.domain,
            "esphome",
            f"{MAC}/0/{spec.domain}/{spec.name}",
            config_entry=esphome,
            device_id=device.id,
            suggested_object_id=ENTITY_IDS[spec.role].split(".", 1)[1],
        )
        found[spec.role] = entry.entity_id
    # An entity of another device with the same firmware name is not the feeder's.
    registry.async_get_or_create(
        "button", "esphome", "AA:BB:CC:DD:EE:FF/0/button/Feed Now", config_entry=esphome
    )
    return device, found


@pytest.fixture
def feeder_device(hass: HomeAssistant) -> tuple[dr.DeviceEntry, dict[Role, str]]:
    """The ESPHome feeder with every entity of the role table."""
    return add_feeder_device(hass)


@pytest.fixture
def firmware(hass: HomeAssistant, feeder_device) -> Firmware:
    """The feeder's firmware, online, with no food fed today."""
    return Firmware(hass, feeder_device[1])


@pytest.fixture
def entry(hass: HomeAssistant, feeder_device) -> MockConfigEntry:
    """An entry that sends alerts to one phone and a persistent notification."""
    device, _ = feeder_device
    mock = MockConfigEntry(
        domain=DOMAIN,
        title="Petkit Mini",
        unique_id=device.id,
        data={CONF_DEVICE_ID: device.id},
        options={CONF_NOTIFY_SERVICES: ["mobile_app_phone"], CONF_PERSISTENT_NOTIFICATION: True},
    )
    mock.add_to_hass(hass)
    return mock


class Rig:
    """One Home Assistant with Petkit Feeder, a subscribed card, a phone and a feeder."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        client: Any,
        firmware: Firmware,
        freezer: FrozenDateTimeFactory,
        storage: dict[str, Any],
    ) -> None:
        self.hass = hass
        self.entry = entry
        self.firmware = firmware
        self.freezer = freezer
        self.storage = storage
        self.phone = async_mock_service(hass, "notify", "mobile_app_phone")
        firmware.take_switch_services()
        self.snapshot: dict[str, Any] = {}
        self._client = client

    @property
    def hub(self) -> FeederHub:
        return self.entry.runtime_data

    # -- input ---------------------------------------------------------------------

    async def call(self, command: str, **fields: Any) -> dict[str, Any]:
        """Send a card command; return its result message."""
        await self._client.send_json_auto_id({"type": f"petkit_feeder/{command}", **fields})
        while True:
            reply = await self._client.receive_json()
            if reply["type"] == "result":
                await self.settle()
                return reply
            self.snapshot = reply["event"]

    async def ok(self, command: str, **fields: Any) -> dict[str, Any]:
        reply = await self.call(command, **fields)
        assert reply["success"], reply
        return reply["result"]

    async def error(self, command: str, **fields: Any) -> str:
        reply = await self.call(command, **fields)
        assert not reply["success"], reply
        return reply["error"]["code"]

    async def add_meal(self, clock: str = "08:00", scoops: int = 1, **fields: Any) -> str:
        fields = {"days": list(range(7)), "enabled": True, **fields}
        return (await self.ok("save_meal", time=clock, scoops=scoops, **fields))["id"]

    async def wait(self, seconds: float, step: float = 1) -> None:
        """Let time pass, firing timers on the way."""
        left = seconds
        while left > 0:
            tick = min(step, left)
            self.freezer.tick(dt.timedelta(seconds=tick))
            async_fire_time_changed(self.hass)
            left -= tick
            # Read the socket, so the card answers the server's heartbeat after a jump.
            await self.view()

    async def wait_until(self, clock: str, day: dt.date | None = None, step: float = 60) -> None:
        """Let time pass up to a local time."""
        target = local(clock, day)
        await self.wait((target - dt_util.now()).total_seconds(), step)

    async def settle(self) -> None:
        # Feeds run as background tasks that wait for the firmware, so let them step too.
        for _ in range(3):
            await self.hass.async_block_till_done()
            await asyncio.sleep(0)

    async def restart(self) -> None:
        assert await self.hass.config_entries.async_reload(self.entry.entry_id)
        await self.settle()

    # -- output --------------------------------------------------------------------

    async def view(self) -> dict[str, Any]:
        """The card's newest snapshot."""
        await self.settle()
        # Home Assistant answers in order, so every snapshot sent so far comes before the pong.
        await self._client.send_json_auto_id({"type": "ping"})
        while (message := await self._client.receive_json())["type"] != "pong":
            if message["type"] == "event":
                self.snapshot = message["event"]
        return self.snapshot

    async def meal(self, meal_id: str) -> dict[str, Any]:
        return next(meal for meal in (await self.view())["meals"] if meal["id"] == meal_id)

    async def status(self, meal_id: str) -> str:
        return (await self.meal(meal_id))["status"]

    async def alert_kinds(self) -> list[str]:
        return [alert["kind"] for alert in (await self.view())["alerts"]]

    def notified(self) -> list[str]:
        """Phone messages so far, oldest first."""
        return [call.data["message"] for call in self.phone]

    def persistent(self) -> dict[str, str]:
        """Persistent notifications by id: their messages."""
        shown = persistent_notification._async_get_or_create_notifications(self.hass)
        return {key: item["message"] for key, item in shown.items()}

    def saved(self) -> dict[str, Any]:
        return self.storage[STORAGE_KEY]["data"]


@pytest.fixture
async def rig(hass, hass_ws_client, entry, firmware, freezer, hass_storage) -> Rig:
    """Petkit Feeder set up at 07:55 on Thursday 24 December, with the card subscribed."""
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    rig = Rig(hass, entry, client, firmware, freezer, hass_storage)
    assert (await rig.call("subscribe"))["success"]
    await rig.view()
    return rig
