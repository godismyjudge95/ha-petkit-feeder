"""Websocket API for the card. See docs/websocket.md."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
import datetime as dt
import functools
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
import voluptuous as vol

from .const import DOMAIN, SIGNAL_UPDATED
from .feeds import RETENTION_DAYS, Source
from .hub import FeederConfigEntry, FeederHub, HubError
from .schedule import MAX_SCOOPS, parse_clock

SCOOPS = vol.All(int, vol.Range(min=1, max=MAX_SCOOPS))


def _clock(value: Any) -> str:
    try:
        return parse_clock(str(value)).strftime("%H:%M")
    except ValueError as err:
        raise vol.Invalid("Not a HH:MM time") from err


def _date(value: Any) -> dt.date:
    try:
        return dt.date.fromisoformat(str(value))
    except ValueError as err:
        raise vol.Invalid("Not a YYYY-MM-DD date") from err


DAYS = vol.All(
    [vol.All(int, vol.Range(min=0, max=6))], vol.Length(min=1), lambda days: sorted(set(days))
)

type Handler = Callable[[FeederHub, dict[str, Any]], Awaitable[Any]]


def _command(command: str, fields: dict[Any, Any]) -> Callable[[Handler], Any]:
    """A command whose fields are checked here, so bad values answer with the code `invalid`.

    Home Assistant only checks that the fields are present; the handler gets them cleaned.
    """
    strict = vol.Schema(fields)
    loose = {key: object for key in fields}

    def decorate(handler: Handler) -> Any:
        @websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/{command}", **loose})
        @websocket_api.async_response
        @functools.wraps(handler)
        async def run(
            hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
        ) -> None:
            if (hub := _hub(hass)) is None:
                connection.send_error(msg["id"], "not_found", "Petkit Feeder is not set up")
                return
            try:
                values = strict({key: msg[key] for key in msg if key not in ("id", "type")})
            except vol.Invalid as err:
                connection.send_error(msg["id"], "invalid", str(err))
                return
            try:
                result = await handler(hub, values)
            except HubError as err:
                connection.send_error(msg["id"], err.code, str(err))
                return
            connection.send_result(msg["id"], {} if result is None else result)

        return run

    return decorate


def _hub(hass: HomeAssistant) -> FeederHub | None:
    entries: list[FeederConfigEntry] = hass.config_entries.async_loaded_entries(DOMAIN)
    return entries[0].runtime_data if entries else None


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Send a snapshot now and after every change."""
    if (hub := _hub(hass)) is None:
        connection.send_error(msg["id"], "not_found", "Petkit Feeder is not set up")
        return

    @callback
    def send(hub: FeederHub) -> None:
        # The hub comes with the signal, so the subscription outlives a reload of the entry.
        connection.send_message(websocket_api.event_message(msg["id"], hub.snapshot()))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_UPDATED, send)
    connection.send_result(msg["id"])
    send(hub)


@_command("feed", {vol.Required("scoops"): SCOOPS})
async def ws_feed(hub: FeederHub, values: dict[str, Any]) -> dict[str, Any]:
    """Start an extra feed."""
    return {"feed_id": await hub.feed_now(values["scoops"], Source.CARD)}


@_command(
    "save_meal",
    {
        vol.Optional("meal_id"): str,
        vol.Required("time"): _clock,
        vol.Required("scoops"): SCOOPS,
        vol.Required("days"): DAYS,
        vol.Required("enabled"): bool,
        vol.Optional("label", default=""): vol.All(str, vol.Length(max=40)),
    },
)
async def ws_save_meal(hub: FeederHub, values: dict[str, Any]) -> dict[str, Any]:
    """Add a meal, or change one."""
    meal_id = hub.save_meal(
        values.get("meal_id"),
        values["time"],
        values["scoops"],
        values["days"],
        values["enabled"],
        values["label"],
    )
    return {"id": meal_id}


@_command("delete_meal", {vol.Required("meal_id"): str})
async def ws_delete_meal(hub: FeederHub, values: dict[str, Any]) -> None:
    """Remove a meal."""
    hub.delete_meal(values["meal_id"])


@_command("skip_meal", {vol.Required("meal_id"): str, vol.Required("skip"): bool})
async def ws_skip_meal(hub: FeederHub, values: dict[str, Any]) -> None:
    """Skip or unskip today's meal."""
    hub.skip_meal(values["meal_id"], values["skip"])


@_command("set_schedule_enabled", {vol.Required("enabled"): bool})
async def ws_set_schedule_enabled(hub: FeederHub, values: dict[str, Any]) -> None:
    """Pause or run the schedule."""
    hub.set_schedule_enabled(values["enabled"])


@_command(
    "set_settings",
    {
        vol.Optional("pet_name"): vol.All(str, vol.Length(max=40)),
        vol.Optional("grams_per_scoop"): vol.All(vol.Coerce(float), vol.Range(min=0.5, max=100)),
    },
)
async def ws_set_settings(hub: FeederHub, values: dict[str, Any]) -> None:
    """Change the pet's name or the amount per scoop."""
    hub.set_settings(values.get("pet_name"), values.get("grams_per_scoop"))


@_command("set_button_enabled", {vol.Required("enabled"): bool})
async def ws_set_button_enabled(hub: FeederHub, values: dict[str, Any]) -> None:
    """Turn the feeder's own button on or off."""
    await hub.set_button_enabled(values["enabled"])


@_command("dismiss_alert", {vol.Optional("alert_id"): str})
async def ws_dismiss_alert(hub: FeederHub, values: dict[str, Any]) -> None:
    """Dismiss one alert, or all dismissible ones."""
    hub.dismiss_alert(values.get("alert_id"))


@_command("history", {vol.Required("days"): vol.All(int, vol.Range(min=1, max=RETENTION_DAYS))})
async def ws_history(hub: FeederHub, values: dict[str, Any]) -> dict[str, Any]:
    """Daily totals, oldest first."""
    return {"days": hub.history(values["days"])}


@_command("feeds", {vol.Required("date"): _date})
async def ws_feeds(hub: FeederHub, values: dict[str, Any]) -> dict[str, Any]:
    """The feeds of one date, oldest first."""
    return {"feeds": hub.feeds_of(values["date"])}


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the websocket commands."""
    for command in (
        ws_subscribe,
        ws_feed,
        ws_save_meal,
        ws_delete_meal,
        ws_skip_meal,
        ws_set_schedule_enabled,
        ws_set_settings,
        ws_set_button_enabled,
        ws_dismiss_alert,
        ws_history,
        ws_feeds,
    ):
        websocket_api.async_register_command(hass, command)
