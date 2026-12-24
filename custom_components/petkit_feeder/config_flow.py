"""Setup: pick the feeder's ESPHome device. Options: where alerts go, and when to remind."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import selector
import voluptuous as vol

from .const import (
    CONF_DASHBOARD_PATH,
    CONF_DEVICE_ID,
    CONF_NOTIFY_EVERY_FEED,
    CONF_NOTIFY_SERVICES,
    CONF_PERSISTENT_NOTIFICATION,
    CONF_REMINDER_TIMES,
    DEFAULT_DASHBOARD_PATH,
    DEFAULT_REMINDER_TIMES,
    DOMAIN,
)
from .hub import FeederConfigEntry
from .roles import ESPHOME, missing_required, resolve_roles
from .schedule import format_clock, parse_clock


class PetkitFeederConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add the feeder."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Pick the ESPHome device and check that it has the feeder's entities."""
        errors: dict[str, str] = {}
        placeholders = {"roles": ""}
        if user_input is not None:
            device_id = user_input[CONF_DEVICE_ID]
            device = dr.async_get(self.hass).async_get(device_id)
            if device is None:
                errors["base"] = "device_missing"
            elif missing := missing_required(resolve_roles(self.hass, device_id)):
                errors["base"] = "roles_missing"
                placeholders["roles"] = ", ".join(missing)
            else:
                await self.async_set_unique_id(device_id)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=device.name_by_user or device.name or "Pet feeder",
                    data={CONF_DEVICE_ID: device_id},
                )
        schema = vol.Schema(
            {
                vol.Required(CONF_DEVICE_ID): selector.DeviceSelector(
                    selector.DeviceSelectorConfig(integration=ESPHOME)
                )
            }
        )
        return self.async_show_form(
            step_id="user", data_schema=schema, errors=errors, description_placeholders=placeholders
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: FeederConfigEntry) -> OptionsFlow:
        """Where alerts go."""
        return PetkitFeederOptionsFlow()


def _mobile_notify_services(hass: HomeAssistant) -> list[str]:
    return sorted(
        service
        for service in hass.services.async_services_for_domain("notify")
        if service.startswith("mobile_app_")
    )


def _clean_times(values: list[str]) -> list[str]:
    """Reminder times as sorted "HH:MM". Raises ValueError for a bad one."""
    return sorted({format_clock(parse_clock(value.strip())) for value in values})


class PetkitFeederOptionsFlow(OptionsFlow):
    """Choose phones, the persistent notification, reminder times and the dashboard."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """One form."""
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                times = _clean_times(user_input.get(CONF_REMINDER_TIMES, []))
            except ValueError:
                errors[CONF_REMINDER_TIMES] = "invalid_time"
            else:
                return self.async_create_entry(data={**user_input, CONF_REMINDER_TIMES: times})
        options = {**self.config_entry.options, **(user_input or {})}
        times = options.get(CONF_REMINDER_TIMES, DEFAULT_REMINDER_TIMES)
        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_NOTIFY_SERVICES, default=options.get(CONF_NOTIFY_SERVICES, [])
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=_mobile_notify_services(self.hass),
                        multiple=True,
                        mode=selector.SelectSelectorMode.LIST,
                    )
                ),
                vol.Optional(
                    CONF_PERSISTENT_NOTIFICATION,
                    default=options.get(CONF_PERSISTENT_NOTIFICATION, True),
                ): selector.BooleanSelector(),
                vol.Optional(CONF_REMINDER_TIMES, default=times): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=sorted({*DEFAULT_REMINDER_TIMES, *times}),
                        multiple=True,
                        custom_value=True,
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_NOTIFY_EVERY_FEED, default=options.get(CONF_NOTIFY_EVERY_FEED, False)
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_DASHBOARD_PATH,
                    default=options.get(CONF_DASHBOARD_PATH, DEFAULT_DASHBOARD_PATH),
                ): selector.TextSelector(),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema, errors=errors)
