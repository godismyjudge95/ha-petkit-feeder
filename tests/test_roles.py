"""Finding the feeder's roles among the entities of its ESPHome device."""

from __future__ import annotations

from homeassistant.helpers import entity_registry as er

from custom_components.petkit_feeder.roles import Role, missing_required, resolve_roles

from .conftest import ENTITY_IDS, add_feeder_device


async def test_every_role_is_found_by_its_firmware_name(hass) -> None:
    device, _ = add_feeder_device(hass)
    assert resolve_roles(hass, device.id) == ENTITY_IDS
    assert missing_required(ENTITY_IDS) == []


async def test_a_renamed_entity_keeps_its_role(hass) -> None:
    device, roles = add_feeder_device(hass)
    er.async_get(hass).async_update_entity(roles[Role.FEED], new_entity_id="button.cat_food")
    assert resolve_roles(hass, device.id)[Role.FEED] == "button.cat_food"


async def test_a_disabled_entity_counts_as_missing(hass) -> None:
    device, roles = add_feeder_device(hass)
    er.async_get(hass).async_update_entity(
        roles[Role.TOTAL_TODAY], disabled_by=er.RegistryEntryDisabler.USER
    )
    found = resolve_roles(hass, device.id)
    assert Role.TOTAL_TODAY not in found
    assert missing_required(found) == [Role.TOTAL_TODAY]


async def test_entities_of_other_integrations_are_not_roles(hass) -> None:
    device, _ = add_feeder_device(hass, roles=())
    er.async_get(hass).async_get_or_create(
        "button", "template", "x/0/button/Feed Now", device_id=device.id
    )
    assert resolve_roles(hass, device.id) == {}
