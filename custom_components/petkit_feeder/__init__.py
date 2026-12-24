"""Petkit Feeder: meals, a feed log and alerts for a Petkit Fresh Element Mini on ESPHome."""

from __future__ import annotations

from homeassistant.const import Platform
from homeassistant.core import Event, HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ConfigEntryError, ConfigEntryNotReady, HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.entity_registry import EventEntityRegistryUpdatedData
from homeassistant.helpers.event import async_track_entity_registry_updated_event
from homeassistant.helpers.typing import ConfigType
import voluptuous as vol

from .const import CONF_DEVICE_ID, DOMAIN
from .feeds import Source
from .frontend import async_register_frontend
from .hub import FeederConfigEntry, FeederHub, HubError
from .roles import missing_required, resolve_roles
from .schedule import MAX_SCOOPS
from .websocket import async_register as async_register_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS = [Platform.SENSOR, Platform.SWITCH]

SERVICE_FEED = "feed"
FEED_SCHEMA = vol.Schema(
    {vol.Required("scoops"): vol.All(vol.Coerce(int), vol.Range(min=1, max=MAX_SCOOPS))}
)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up the parts that do not depend on a config entry."""
    await async_register_frontend(hass)
    async_register_websocket(hass)

    async def feed(call: ServiceCall) -> None:
        entries: list[FeederConfigEntry] = hass.config_entries.async_loaded_entries(DOMAIN)
        if not entries:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_found")
        try:
            await entries[0].runtime_data.feed_now(call.data["scoops"], Source.SERVICE)
        except HubError as err:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key=err.code) from err

    hass.services.async_register(DOMAIN, SERVICE_FEED, feed, schema=FEED_SCHEMA)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: FeederConfigEntry) -> bool:
    """Find the feeder's entities, restore the schedule and start the hub."""
    device = dr.async_get(hass).async_get(entry.data[CONF_DEVICE_ID])
    if device is None:
        raise ConfigEntryError(translation_domain=DOMAIN, translation_key="device_missing")
    entities = resolve_roles(hass, device.id)
    if missing := missing_required(entities):
        raise ConfigEntryNotReady(
            translation_domain=DOMAIN,
            translation_key="roles_missing",
            translation_placeholders={"roles": ", ".join(missing)},
        )
    hub = FeederHub(hass, entry, device, entities)
    entry.runtime_data = hub
    await hub.async_start()
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))

    @callback
    def entity_changed(event: Event[EventEntityRegistryUpdatedData]) -> None:
        """A feeder entity was renamed or removed: find the roles again."""
        data = event.data
        if data["action"] == "remove" or "old_entity_id" in data:
            hass.config_entries.async_schedule_reload(entry.entry_id)

    entry.async_on_unload(
        async_track_entity_registry_updated_event(hass, list(entities.values()), entity_changed)
    )
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: FeederConfigEntry) -> bool:
    """Stop the hub and save."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def _async_options_updated(hass: HomeAssistant, entry: FeederConfigEntry) -> None:
    """Reload so the hub uses the new options."""
    await hass.config_entries.async_reload(entry.entry_id)
