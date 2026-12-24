"""Setup and options forms, and setup when the feeder's device is not ready."""

from __future__ import annotations

from unittest.mock import AsyncMock

from homeassistant import config_entries
from homeassistant.config_entries import ConfigEntryState
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.petkit_feeder.const import (
    CONF_DASHBOARD_PATH,
    CONF_DEVICE_ID,
    CONF_NOTIFY_EVERY_FEED,
    CONF_NOTIFY_SERVICES,
    CONF_PERSISTENT_NOTIFICATION,
    CONF_REMINDER_TIMES,
    DOMAIN,
)
from custom_components.petkit_feeder.roles import Role

from .conftest import Firmware, add_feeder_device


async def test_user_flow_picks_the_esphome_device(hass, feeder_device, firmware) -> None:
    device, _ = feeder_device
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    picker = result["data_schema"].schema[CONF_DEVICE_ID]
    assert picker.config["integration"] == "esphome"
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_DEVICE_ID: device.id}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "Petkit Mini"
    assert result["data"] == {CONF_DEVICE_ID: device.id}
    assert result["result"].unique_id == device.id
    await hass.async_block_till_done()
    assert result["result"].state is ConfigEntryState.LOADED

    # One feeder per Home Assistant.
    again = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert again["type"] is FlowResultType.ABORT
    assert again["reason"] == "single_instance_allowed"


async def test_user_flow_rejects_a_device_without_the_feeder_entities(hass) -> None:
    device, _ = add_feeder_device(hass, roles=(Role.FEED, Role.FOOD_LOW))
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_DEVICE_ID: device.id}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": "roles_missing"}
    assert result["description_placeholders"] == {"roles": "portion, total_today"}


async def test_options(hass, rig) -> None:
    hass.services.async_register("notify", "mobile_app_pixel", AsyncMock())
    hass.services.async_register("notify", "persistent_notification", AsyncMock())
    result = await hass.config_entries.options.async_init(rig.entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    phones = result["data_schema"].schema[CONF_NOTIFY_SERVICES]
    assert phones.config["options"] == ["mobile_app_phone", "mobile_app_pixel"]

    options = {
        CONF_NOTIFY_SERVICES: ["mobile_app_pixel"],
        CONF_PERSISTENT_NOTIFICATION: False,
        CONF_REMINDER_TIMES: ["9:30"],
        CONF_NOTIFY_EVERY_FEED: True,
        CONF_DASHBOARD_PATH: "/pets/feeder",
    }
    result = await hass.config_entries.options.async_configure(result["flow_id"], options)
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {CONF_REMINDER_TIMES: "invalid_time"}

    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {**options, CONF_REMINDER_TIMES: ["20:00", "07:30"]}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert rig.entry.options == {**options, CONF_REMINDER_TIMES: ["07:30", "20:00"]}
    await rig.settle()
    # The reloaded hub uses the new options.
    assert rig.entry.state is ConfigEntryState.LOADED
    assert (await rig.view())["settings"]["dashboard_path"] == "/pets/feeder"


async def test_setup_waits_for_the_feeder_entities(hass) -> None:
    device, _ = add_feeder_device(hass, roles=(Role.FEED,))
    entry = MockConfigEntry(domain=DOMAIN, unique_id=device.id, data={CONF_DEVICE_ID: device.id})
    entry.add_to_hass(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_RETRY


async def test_setup_fails_when_the_device_is_gone(hass) -> None:
    entry = MockConfigEntry(domain=DOMAIN, unique_id="gone", data={CONF_DEVICE_ID: "gone"})
    entry.add_to_hass(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert entry.state is ConfigEntryState.SETUP_ERROR


async def test_a_feeder_without_optional_entities_works(hass, hass_ws_client) -> None:
    device, roles = add_feeder_device(hass, roles=(Role.FEED, Role.PORTION, Role.TOTAL_TODAY))
    Firmware(hass, roles)
    entry = MockConfigEntry(domain=DOMAIN, unique_id=device.id, data={CONF_DEVICE_ID: device.id})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "petkit_feeder/subscribe"})
    assert (await client.receive_json())["success"]
    feeder = (await client.receive_json())["event"]["feeder"]
    assert feeder == {
        "name": "Petkit Mini",
        "online": True,
        "food_low": None,
        "food_low_since": None,
        "door_open": None,
        "power": None,
        "battery_v": None,
        "wifi_dbm": None,
        "button_enabled": None,
    }
    await client.send_json_auto_id({"type": "petkit_feeder/set_button_enabled", "enabled": False})
    reply = await client.receive_json()
    assert reply["error"]["code"] == "not_found"
