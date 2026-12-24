"""Alert text in the user's unit, and delivery to phones and a persistent notification."""

from __future__ import annotations

from collections.abc import Sequence
from enum import StrEnum
import logging
from typing import Any, Literal

from homeassistant.components import persistent_notification
from homeassistant.const import UnitOfMass
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util.unit_conversion import MassConverter

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

# Android groups these in their own channel.
NOTIFICATION_CHANNEL = "Pet feeder"
FED_TAG_KIND = "fed"

type MassUnit = Literal["g", "oz"]


class AlertKind(StrEnum):
    """What an alert is about. See docs/schedule.md."""

    FOOD_LOW = "food_low"
    FEEDER_OFFLINE = "feeder_offline"
    FEED_FAILED = "feed_failed"
    MEAL_MISSED = "meal_missed"


# The others clear by themselves.
DISMISSIBLE = frozenset({AlertKind.FEED_FAILED, AlertKind.MEAL_MISSED})


def mass_unit(hass: HomeAssistant) -> MassUnit:
    """Ounces for US customary units, grams otherwise."""
    return "oz" if hass.config.units.mass_unit == UnitOfMass.POUNDS else "g"


def format_mass(hass: HomeAssistant, grams: float) -> str:
    """A weight in the user's unit: ounces with one decimal, or whole grams."""
    if mass_unit(hass) == "oz":
        ounces = MassConverter.convert(grams, UnitOfMass.GRAMS, UnitOfMass.OUNCES)
        return f"{ounces:.1f} oz"
    return f"{grams:.0f} g"


def format_scoops(scoops: int) -> str:
    """ "1 scoop", "2 scoops"."""
    return f"{scoops} scoop" if scoops == 1 else f"{scoops} scoops"


def meal_name(label: str, clock: str) -> str:
    """What to call a meal: its label, or its time."""
    return label or f"the {clock} meal"


def _join(names: Sequence[str]) -> str:
    if len(names) <= 1:
        return "".join(names)
    return f"{', '.join(names[:-1])} and {names[-1]}"


def title(pet_name: str) -> str:
    """The notification title."""
    return f"{pet_name}'s feeder" if pet_name else "Pet feeder"


def food_low_message(pet_name: str) -> str:
    """The food_low alert."""
    whose = f"{pet_name}'s food" if pet_name else "The food"
    return f"{whose} is running low. Fill the feeder."


def feeder_offline_message() -> str:
    """The feeder_offline alert."""
    return "The feeder has been offline for 30 minutes. Meals cannot be fed until it is back."


def feed_failed_message(
    hass: HomeAssistant, what: str, scoops: int, grams: float, offline: bool
) -> str:
    """The feed_failed alert. `what` is the meal's name, or None for an extra feed."""
    amount = f"{format_scoops(scoops)}, {format_mass(hass, grams)}"
    if offline:
        return f"The feeder did not take {what} ({amount}). Check the feeder."
    return f"The feeder did not confirm {what} ({amount}). Check the bowl before you feed again."


def meal_missed_message(pet_name: str, names: Sequence[str]) -> str:
    """The meal_missed alert, for every meal missed today."""
    return f"{pet_name or 'Your pet'} missed {_join(names)} today."


def fed_message(hass: HomeAssistant, name: str, scoops: int, grams: float) -> str:
    """The note for a scheduled meal fed: "Fed Breakfast: 1 scoop, 0.5 oz"."""
    return f"Fed {name}: {format_scoops(scoops)}, {format_mass(hass, grams)}"


def _capitalized(text: str) -> str:
    return text[:1].upper() + text[1:]


class AlertSender:
    """Sends alerts to the phones and the persistent notification chosen in the options."""

    def __init__(
        self,
        hass: HomeAssistant,
        notify_services: Sequence[str],
        persistent: bool,
        dashboard_path: str,
    ) -> None:
        self._hass = hass
        self._notify_services = list(notify_services)
        self._persistent = persistent
        self._dashboard_path = dashboard_path

    async def send(self, kind: str, title_text: str, message: str, *, persistent: bool) -> None:
        """Deliver one message. A failed phone is logged; the others still get it."""
        message = _capitalized(message)
        for service in self._notify_services:
            await self._notify(
                service,
                {
                    "title": title_text,
                    "message": message,
                    "data": {
                        "tag": _tag(kind),
                        "channel": NOTIFICATION_CHANNEL,
                        "clickAction": self._dashboard_path,
                        "url": self._dashboard_path,
                    },
                },
            )
        if persistent and self._persistent:
            persistent_notification.async_create(
                self._hass, message, title=title_text, notification_id=_tag(kind)
            )

    async def clear(self, kind: str, *, phones: bool) -> None:
        """Take an alert back: the persistent notification, and the phones' when asked."""
        if phones:
            for service in self._notify_services:
                await self._notify(
                    service, {"message": "clear_notification", "data": {"tag": _tag(kind)}}
                )
        if self._persistent:
            persistent_notification.async_dismiss(self._hass, _tag(kind))

    async def _notify(self, service: str, data: dict[str, Any]) -> None:
        try:
            await self._hass.services.async_call("notify", service, data, blocking=True)
        except (HomeAssistantError, ValueError) as err:
            _LOGGER.warning("Could not send the feeder alert with notify.%s: %s", service, err)


def _tag(kind: str) -> str:
    return f"{DOMAIN}_{kind}"
