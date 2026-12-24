"""The feeder's entity roles, and where to find them on the chosen ESPHome device."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er


class Role(StrEnum):
    """What an entity of the ESPHome device is for. See docs/feeder.md."""

    FEED = "feed"
    PORTION = "portion"
    TOTAL_TODAY = "total_today"
    LAST_AMOUNT = "last_amount"
    FOOD_LOW = "food_low"
    DOOR = "door"
    AC_POWER = "ac_power"
    BATTERY_VOLTAGE = "battery_voltage"
    FEEDER_BUTTON = "feeder_button"
    BUTTON_ENABLED = "button_enabled"
    WIFI_SIGNAL = "wifi_signal"


@dataclass(frozen=True, slots=True)
class RoleSpec:
    """One row of the role table."""

    role: Role
    domain: str
    name: str
    required: bool = False

    @property
    def unique_id_suffix(self) -> str:
        """The end of the unique ID that the ESPHome integration gives this entity."""
        return f"{self.domain}/{self.name}"


ROLES: tuple[RoleSpec, ...] = (
    RoleSpec(Role.FEED, "button", "Feed Now", required=True),
    RoleSpec(Role.PORTION, "number", "Portion Size", required=True),
    RoleSpec(Role.TOTAL_TODAY, "sensor", "Total Fed Today", required=True),
    RoleSpec(Role.LAST_AMOUNT, "sensor", "Last Feed Amount"),
    RoleSpec(Role.FOOD_LOW, "binary_sensor", "Food Low"),
    RoleSpec(Role.DOOR, "binary_sensor", "Door Activity"),
    RoleSpec(Role.AC_POWER, "binary_sensor", "AC Adapter Connected"),
    RoleSpec(Role.BATTERY_VOLTAGE, "sensor", "Battery Voltage"),
    RoleSpec(Role.FEEDER_BUTTON, "binary_sensor", "Manual Feed Button"),
    RoleSpec(Role.BUTTON_ENABLED, "switch", "Manual Feed Button Enabled"),
    RoleSpec(Role.WIFI_SIGNAL, "sensor", "WiFi Signal"),
)

REQUIRED_ROLES = tuple(spec.role for spec in ROLES if spec.required)

ESPHOME = "esphome"


def match_roles(entries: Iterable[er.RegistryEntry]) -> dict[Role, str]:
    """The entity ID of each role among registry entries. A disabled entity counts as missing."""
    found: dict[Role, str] = {}
    for entry in entries:
        if entry.platform != ESPHOME or entry.disabled_by is not None:
            continue
        for spec in ROLES:
            if entry.domain == spec.domain and entry.unique_id.endswith(spec.unique_id_suffix):
                found.setdefault(spec.role, entry.entity_id)
    return found


def resolve_roles(hass: HomeAssistant, device_id: str) -> dict[Role, str]:
    """The entity ID of each role on an ESPHome device."""
    registry = er.async_get(hass)
    return match_roles(er.async_entries_for_device(registry, device_id))


def missing_required(found: Mapping[Role, str]) -> list[Role]:
    """The required roles not found."""
    return [role for role in REQUIRED_ROLES if role not in found]
