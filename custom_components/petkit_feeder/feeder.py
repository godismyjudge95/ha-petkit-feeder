"""The feeder, read and driven through the entities of its ESPHome device. See docs/feeder.md.

All knowledge of the firmware stays in this module and in the role table.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass
import logging
import time
from typing import Any, Literal

from homeassistant.const import STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import (
    CALLBACK_TYPE,
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_call_later, async_track_state_change_event

from .feeds import FailReason, Source, confirm_timeout, portion_for
from .roles import Role

_LOGGER = logging.getLogger(__name__)

# A rise of Total Fed Today this soon after the feeder's own button was on came from it.
BUTTON_WINDOW_SECONDS = 20.0

type Power = Literal["ac", "battery"]


@dataclass(frozen=True, slots=True)
class FeederView:
    """What the card shows about the feeder itself."""

    name: str
    online: bool
    food_low: bool | None
    food_low_since: float | None
    door_open: bool | None
    power: Power | None
    battery_v: float | None
    wifi_dbm: float | None
    button_enabled: bool | None

    def to_dict(self) -> dict[str, Any]:
        """The view as the card sees it."""
        return asdict(self)


def _known(state: State | None) -> State | None:
    if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
        return None
    return state


def _number(state: State | None) -> float | None:
    if (state := _known(state)) is None:
        return None
    try:
        return float(state.state)
    except ValueError:
        return None


def _flag(state: State | None) -> bool | None:
    if (state := _known(state)) is None:
        return None
    return state.state == STATE_ON


class Feeder:
    """The ESPHome feeder: its state, its feeds, and the feeds someone else started."""

    def __init__(
        self,
        hass: HomeAssistant,
        name: str,
        entities: Mapping[Role, str],
        on_change: Callable[[], None],
        on_external_feed: Callable[[float, Source], None],
    ) -> None:
        self.hass = hass
        self.name = name
        self._entities = dict(entities)
        self._roles = {entity_id: role for role, entity_id in self._entities.items()}
        self._on_change = on_change
        self._on_external_feed = on_external_feed
        self._unsub: CALLBACK_TYPE | None = None
        # The last numeric Total Fed Today: increases are measured from it.
        self._last_total: float | None = None
        self._button_on_at: float | None = None
        # Set while a feed of ours waits for Total Fed Today to go up.
        self._confirm: asyncio.Future[float | None] | None = None

    @callback
    def start(self) -> None:
        """Follow the device's entities."""
        self._last_total = _number(self._state(Role.TOTAL_TODAY))
        self._unsub = async_track_state_change_event(
            self.hass, list(self._entities.values()), self._on_state
        )

    @callback
    def stop(self) -> None:
        """Stop following the entities; a running feed ends as not confirmed."""
        if self._unsub is not None:
            self._unsub()
            self._unsub = None
        if self._confirm is not None and not self._confirm.done():
            self._confirm.set_result(None)

    def has(self, role: Role) -> bool:
        """True when the device has the entity of this role."""
        return role in self._entities

    def _state(self, role: Role) -> State | None:
        entity_id = self._entities.get(role)
        return None if entity_id is None else self.hass.states.get(entity_id)

    @property
    def online(self) -> bool:
        """The feeder is online when its feed button is available."""
        state = self._state(Role.FEED)
        return state is not None and state.state != STATE_UNAVAILABLE

    @property
    def food_low(self) -> bool | None:
        """True when the hopper is low; None when unknown."""
        return _flag(self._state(Role.FOOD_LOW))

    def view(self) -> FeederView:
        """The feeder as the card shows it."""
        food_low_state = _known(self._state(Role.FOOD_LOW))
        food_low = _flag(food_low_state)
        ac_power = _flag(self._state(Role.AC_POWER))
        return FeederView(
            name=self.name,
            online=self.online,
            food_low=food_low,
            food_low_since=(
                food_low_state.last_changed.timestamp() if food_low and food_low_state else None
            ),
            door_open=_flag(self._state(Role.DOOR)),
            power=None if ac_power is None else ("ac" if ac_power else "battery"),
            battery_v=_number(self._state(Role.BATTERY_VOLTAGE)),
            wifi_dbm=_number(self._state(Role.WIFI_SIGNAL)),
            button_enabled=_flag(self._state(Role.BUTTON_ENABLED)),
        )

    async def feed(self, scoops: int) -> FailReason | None:
        """Dispense scoops and wait for the firmware to count them. None when confirmed."""
        confirm: asyncio.Future[float | None] = self.hass.loop.create_future()
        self._confirm = confirm
        try:
            try:
                await self.hass.services.async_call(
                    "number",
                    "set_value",
                    {"entity_id": self._entities[Role.PORTION], "value": portion_for(scoops)},
                    blocking=True,
                )
                await self.hass.services.async_call(
                    "button", "press", {"entity_id": self._entities[Role.FEED]}, blocking=True
                )
            except HomeAssistantError as err:
                _LOGGER.warning("The feeder did not take the feed: %s", err)
                return FailReason.OFFLINE

            @callback
            def give_up(_now: Any) -> None:
                if not confirm.done():
                    confirm.set_result(None)

            cancel = async_call_later(self.hass, confirm_timeout(scoops), give_up)
            try:
                increase = await confirm
            finally:
                cancel()
        finally:
            self._confirm = None
        return None if increase is not None else FailReason.NO_CONFIRMATION

    async def set_button_enabled(self, enabled: bool) -> None:
        """Let the button on the feeder feed, or not."""
        await self.hass.services.async_call(
            "switch",
            "turn_on" if enabled else "turn_off",
            {"entity_id": self._entities[Role.BUTTON_ENABLED]},
            blocking=True,
        )

    @callback
    def _on_state(self, event: Event[EventStateChangedData]) -> None:
        role = self._roles.get(event.data["entity_id"])
        new_state = event.data["new_state"]
        if role is Role.TOTAL_TODAY:
            self._on_total(_number(new_state))
        elif role is Role.FEEDER_BUTTON:
            old_on = _flag(event.data["old_state"])
            if _flag(new_state) or old_on:
                self._button_on_at = time.time()
        self._on_change()

    @callback
    def _on_total(self, value: float | None) -> None:
        if value is None:
            return
        previous, self._last_total = self._last_total, value
        confirm = self._confirm
        if confirm is not None and not confirm.done():
            if previous is None or value > previous:
                confirm.set_result(value - (previous or 0.0))
            return
        # A drop (midnight, or a feeder restart) is not a feed.
        if previous is not None and value > previous:
            self._on_external_feed(value - previous, self._external_source())

    def _external_source(self) -> Source:
        if _flag(self._state(Role.FEEDER_BUTTON)):
            return Source.FEEDER_BUTTON
        pressed = self._button_on_at
        if pressed is not None and time.time() - pressed <= BUTTON_WINDOW_SECONDS:
            return Source.FEEDER_BUTTON
        return Source.OTHER
