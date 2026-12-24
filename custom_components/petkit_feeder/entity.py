"""The base of the integration's entities: they join the ESPHome device of the feeder."""

from __future__ import annotations

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .const import SIGNAL_UPDATED
from .hub import FeederHub


class FeederEntity(Entity):
    """Updates when the hub sends its signal."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, hub: FeederHub, key: str) -> None:
        self.hub = hub
        self._attr_unique_id = f"{hub.entry.unique_id}_{key}"
        self._attr_translation_key = key
        self._attr_device_info = DeviceInfo(
            connections=hub.device.connections, identifiers=hub.device.identifiers
        )

    async def async_added_to_hass(self) -> None:
        """Follow the hub."""
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_UPDATED, self._handle_update)
        )

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()
