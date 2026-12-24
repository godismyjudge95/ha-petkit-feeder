"""Constants for Petkit Feeder."""

from typing import Final

DOMAIN: Final = "petkit_feeder"

CONF_DEVICE_ID: Final = "device_id"
CONF_NOTIFY_SERVICES: Final = "notify_services"
CONF_PERSISTENT_NOTIFICATION: Final = "persistent_notification"
CONF_REMINDER_TIMES: Final = "reminder_times"
CONF_NOTIFY_EVERY_FEED: Final = "notify_every_feed"
CONF_DASHBOARD_PATH: Final = "dashboard_path"

DEFAULT_REMINDER_TIMES: Final = ["09:00", "12:00", "21:00"]
DEFAULT_DASHBOARD_PATH: Final = "/mobile-home/pet"
DEFAULT_GRAMS_PER_SCOOP: Final = 10.0

# Dispatcher signal after every change of the hub, with the hub. Entities and the card listen.
SIGNAL_UPDATED: Final = f"{DOMAIN}_updated"

STORAGE_KEY: Final = f"{DOMAIN}.data"
STORAGE_VERSION: Final = 1

FRONTEND_URL_BASE: Final = f"/{DOMAIN}"
CARD_FILENAME: Final = "petkit-feeder-card.js"
