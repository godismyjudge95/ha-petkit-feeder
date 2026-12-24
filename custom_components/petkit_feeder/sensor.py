"""Sensors: the next meal, the last feed, and what was fed today."""

from __future__ import annotations

from datetime import datetime

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import UnitOfMass
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .alerting import mass_unit
from .entity import FeederEntity
from .hub import FeederConfigEntry, FeederHub


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FeederConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Add the feeder's sensors."""
    hub = entry.runtime_data
    async_add_entities([NextMealSensor(hub), LastFedSensor(hub), FedTodaySensor(hub)])


class NextMealSensor(FeederEntity, SensorEntity):
    """When the next meal will be fed."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, hub: FeederHub) -> None:
        super().__init__(hub, "next_meal")

    @property
    def native_value(self) -> datetime | None:
        """The time of the next meal, or none when nothing is scheduled."""
        upcoming = self.hub.next_meal()
        return None if upcoming is None else upcoming[1]


class LastFedSensor(FeederEntity, SensorEntity):
    """When the last confirmed feed started."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, hub: FeederHub) -> None:
        super().__init__(hub, "last_fed")

    @property
    def native_value(self) -> datetime | None:
        """The time of the last confirmed feed."""
        at = self.hub.last_fed_at()
        return None if at is None else dt_util.utc_from_timestamp(at)


class FedTodaySensor(FeederEntity, SensorEntity):
    """The weight of today's confirmed feeds. Starts again at midnight."""

    _attr_device_class = SensorDeviceClass.WEIGHT
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfMass.GRAMS

    def __init__(self, hub: FeederHub) -> None:
        super().__init__(hub, "fed_today")
        ounces = mass_unit(hub.hass) == "oz"
        self._attr_suggested_unit_of_measurement = UnitOfMass.OUNCES if ounces else UnitOfMass.GRAMS
        self._attr_suggested_display_precision = 1 if ounces else 0

    @property
    def native_value(self) -> float:
        """Grams fed today."""
        return round(self.hub.today_total()[1], 1)
