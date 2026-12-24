"""A phone for the simulator: `notify.mobile_app_sim_phone` records what it gets.

Petkit Feeder offers the `notify.mobile_app_*` services in its options, as the Home
Assistant app registers them. This one keeps the messages in memory, fires a
`sim_phone_notified` event for each, and returns them with `sim_phone/messages`.
"""

from __future__ import annotations

import time
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers.typing import ConfigType
import voluptuous as vol

DOMAIN = "sim_phone"
SERVICE = "mobile_app_sim_phone"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the notify service and the websocket command."""
    messages: list[dict[str, Any]] = []
    hass.data[DOMAIN] = messages

    async def notify(call: ServiceCall) -> None:
        message = {"at": time.time(), **call.data}
        messages.append(message)
        hass.bus.async_fire(f"{DOMAIN}_notified", message)

    hass.services.async_register("notify", SERVICE, notify)
    websocket_api.async_register_command(hass, ws_messages)
    return True


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/messages"})
@callback
def ws_messages(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """All messages since Home Assistant started."""
    connection.send_result(msg["id"], {"messages": hass.data[DOMAIN]})
