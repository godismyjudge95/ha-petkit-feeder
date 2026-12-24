"""The schedule switch: off pauses every meal."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .entity import FeederEntity
from .hub import FeederConfigEntry, FeederHub


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FeederConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the schedule switch."""
    async_add_entities([ScheduleSwitch(entry.runtime_data)])


class ScheduleSwitch(FeederEntity, SwitchEntity):
    """On while the meal schedule runs."""

    def __init__(self, hub: FeederHub) -> None:
        super().__init__(hub, "schedule")

    @property
    def is_on(self) -> bool:
        """True while the schedule runs."""
        return self.hub.schedule_enabled

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Run the schedule."""
        self.hub.set_schedule_enabled(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Pause the schedule."""
        self.hub.set_schedule_enabled(False)
