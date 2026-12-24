"""Runtime of one feeder: meals, the day ledger, feeds, alerts, timers and storage.

The hub is the one writer of all state. After each change it sends SIGNAL_UPDATED; the
entities and the card read it then, and change it only through its methods.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable
from dataclasses import dataclass
import datetime as dt
import logging
import time
from typing import Any
import uuid

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_point_in_time,
    async_track_time_change,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .alerting import (
    DISMISSIBLE,
    FED_TAG_KIND,
    AlertKind,
    AlertSender,
    fed_message,
    feed_failed_message,
    feeder_offline_message,
    food_low_message,
    mass_unit,
    meal_missed_message,
    meal_name,
    title,
)
from .const import (
    CONF_DASHBOARD_PATH,
    CONF_NOTIFY_EVERY_FEED,
    CONF_NOTIFY_SERVICES,
    CONF_PERSISTENT_NOTIFICATION,
    CONF_REMINDER_TIMES,
    DEFAULT_DASHBOARD_PATH,
    DEFAULT_GRAMS_PER_SCOOP,
    DEFAULT_REMINDER_TIMES,
    SIGNAL_UPDATED,
    STORAGE_KEY,
    STORAGE_VERSION,
)
from .feeder import Feeder
from .feeds import (
    FailReason,
    FeedRecord,
    FeedResult,
    Source,
    daily_totals,
    day_total,
    feed_seconds,
    feeds_on,
    prune_counts,
    prune_feeds,
    recent_feeds,
    scoops_from_increase,
)
from .roles import Role
from .schedule import (
    MAX_MEALS,
    MAX_SCOOPS,
    WAIT,
    DayContext,
    DayLedger,
    Meal,
    MealStatus,
    Outcome,
    OutcomeKind,
    due_since,
    meal_status,
    next_at,
    next_meal,
    next_midnight,
    parse_clock,
    planned_scoops,
    runnable,
)

_LOGGER = logging.getLogger(__name__)

FOOD_LOW_SECONDS = 60
OFFLINE_ALERT_SECONDS = 30 * 60
SAVE_DELAY_SECONDS = 1

type FeederConfigEntry = ConfigEntry[FeederHub]


class HubError(Exception):
    """A request the hub refuses. `code` is the websocket error code."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True, slots=True)
class ActiveAlert:
    """An alert that shows on the card until it clears or someone dismisses it."""

    id: str
    kind: AlertKind
    at: float
    message: str

    def to_dict(self) -> dict[str, Any]:
        """The alert as the card and the store see it."""
        return {
            "id": self.id,
            "kind": self.kind.value,
            "at": self.at,
            "message": self.message,
            "dismissible": self.kind in DISMISSIBLE,
        }


@dataclass(frozen=True, slots=True)
class Feeding:
    """A feed that runs now."""

    feed_id: str
    scoops: int
    source: Source
    meal: Meal | None
    day: dt.date
    started_at: float
    food_low: bool

    def to_dict(self) -> dict[str, Any]:
        """The feed as the card sees it."""
        return {
            "feed_id": self.feed_id,
            "scoops": self.scoops,
            "source": self.source.value,
            "meal_id": None if self.meal is None else self.meal.id,
            "started_at": self.started_at,
            "ends_at": self.started_at + feed_seconds(self.scoops),
        }


class FeederHub:
    """Everything the entities, the card and the alerts need."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FeederConfigEntry,
        device: dr.DeviceEntry,
        entities: dict[Role, str],
    ) -> None:
        self.hass = hass
        self.entry = entry
        self.device = device
        self.feeder = Feeder(
            hass,
            device.name_by_user or device.name or entry.title,
            entities,
            self._on_feeder_change,
            self._on_external_feed,
        )
        options = entry.options
        self.dashboard_path: str = options.get(CONF_DASHBOARD_PATH, DEFAULT_DASHBOARD_PATH)
        self._reminder_times: list[str] = options.get(CONF_REMINDER_TIMES, DEFAULT_REMINDER_TIMES)
        self._notify_every_feed: bool = options.get(CONF_NOTIFY_EVERY_FEED, False)
        self._sender = AlertSender(
            hass,
            options.get(CONF_NOTIFY_SERVICES, []),
            options.get(CONF_PERSISTENT_NOTIFICATION, True),
            self.dashboard_path,
        )
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)

        now = dt_util.now()
        self.meals: dict[str, Meal] = {}
        self.schedule_enabled = True
        self.pet_name = ""
        self.grams_per_scoop = DEFAULT_GRAMS_PER_SCOOP
        self.ledger = DayLedger(now.date())
        self.feeds: list[FeedRecord] = []
        self.missed_by_date: dict[str, int] = {}
        self.alerts: list[ActiveAlert] = []
        self.feeding: Feeding | None = None
        # Meals due while the feeder is offline, and when their wait ends.
        self._waiting: dict[str, dt.datetime] = {}
        # Scheduled meals queued behind a running feed.
        self._pending: set[str] = set()
        # Meals due up to this moment have been dealt with.
        self._checked_at = now
        self._feed_lock = asyncio.Lock()
        self._was_online = False

        self._wake_at: dt.datetime | None = None
        self._cancel_wake: CALLBACK_TYPE | None = None
        self._food_low_target: bool | None = None
        self._cancel_food_low: CALLBACK_TYPE | None = None
        self._cancel_offline: CALLBACK_TYPE | None = None
        self._cancel_reminders: list[CALLBACK_TYPE] = []
        # Set when the entry unloads: the next hub owns the store and the alerts.
        self._closed = False

    # -- lifecycle -----------------------------------------------------------------

    async def async_start(self) -> None:
        """Restore the saved state, follow the feeder, and catch up on meals due meanwhile."""
        self._restore(await self._store.async_load() or {})
        self.entry.async_on_unload(self._async_stop)
        self.feeder.start()
        for clock in self._reminder_times:
            reminder = parse_clock(clock)
            self._cancel_reminders.append(
                async_track_time_change(
                    self.hass, self._remind, hour=reminder.hour, minute=reminder.minute, second=0
                )
            )
        self._was_online = self.feeder.online
        self._check_food_low()
        self._check_offline()
        self._evaluate()

    async def _async_stop(self) -> None:
        """On unload: stop every timer and listener, and save."""
        self._closed = True
        self.feeder.stop()
        for cancel in (
            self._cancel_wake,
            self._cancel_food_low,
            self._cancel_offline,
            *self._cancel_reminders,
        ):
            if cancel is not None:
                cancel()
        await self._store.async_save(self._data_to_save())

    def _restore(self, stored: dict[str, Any]) -> None:
        """Load the saved state. A damaged part is logged and starts empty."""
        for data in list(stored.get("meals") or []):
            try:
                meal = Meal.from_dict(data)
                self.meals[meal.id] = meal
            except (KeyError, TypeError, ValueError) as err:
                _LOGGER.warning("A saved meal is damaged, so it is dropped: %r", err)
        self.schedule_enabled = bool(stored.get("schedule_enabled", True))
        self.pet_name = str(stored.get("pet_name", ""))
        try:
            self.grams_per_scoop = float(stored.get("grams_per_scoop", DEFAULT_GRAMS_PER_SCOOP))
        except (TypeError, ValueError):
            self.grams_per_scoop = DEFAULT_GRAMS_PER_SCOOP
        if (ledger := stored.get("ledger")) is not None:
            try:
                self.ledger = DayLedger.from_dict(ledger)
            except (KeyError, TypeError, ValueError) as err:
                _LOGGER.warning("The saved day ledger is damaged, so it is reset: %r", err)
        for data in list(stored.get("feeds") or []):
            try:
                self.feeds.append(FeedRecord.from_dict(data))
            except (KeyError, TypeError, ValueError) as err:
                _LOGGER.warning("A saved feed is damaged, so it is dropped: %r", err)
        try:
            self.missed_by_date = {
                str(day): int(count) for day, count in dict(stored.get("missed") or {}).items()
            }
        except (TypeError, ValueError):
            self.missed_by_date = {}
        for data in list(stored.get("alerts") or []):
            try:
                self.alerts.append(
                    ActiveAlert(
                        str(data["id"]),
                        AlertKind(data["kind"]),
                        float(data["at"]),
                        str(data["message"]),
                    )
                )
            except (KeyError, TypeError, ValueError) as err:
                _LOGGER.warning("A saved alert is damaged, so it is dropped: %r", err)
        if (checked_at := stored.get("checked_at")) is not None:
            try:
                self._checked_at = dt_util.as_local(dt_util.utc_from_timestamp(float(checked_at)))
            except (TypeError, ValueError):
                _LOGGER.warning("The saved schedule check time is damaged")

    # -- reading -------------------------------------------------------------------

    def _context(self, now: dt.datetime) -> DayContext:
        return DayContext(
            ledger=self.ledger,
            schedule_enabled=self.schedule_enabled,
            now=now,
            feeding_meal_id=self.feeding.meal.id if self.feeding and self.feeding.meal else None,
            waiting=frozenset(self._waiting),
        )

    def sorted_meals(self) -> list[Meal]:
        """The meals in time order."""
        return sorted(self.meals.values(), key=lambda meal: (meal.time, meal.id))

    def next_meal(self) -> tuple[Meal, dt.datetime] | None:
        """The meal that will be fed next, and when."""
        return next_meal(self.meals.values(), self.ledger, self.schedule_enabled, dt_util.now())

    def today_total(self) -> tuple[int, float]:
        """Confirmed scoops and grams of today."""
        total = day_total(self.feeds, dt_util.now().date(), dt_util.get_default_time_zone())
        return total.scoops, total.grams

    def last_fed_at(self) -> float | None:
        """When the last confirmed feed started."""
        return max((feed.at for feed in self.feeds if feed.confirmed), default=None)

    def snapshot(self) -> dict[str, Any]:
        """Everything the card shows. See docs/websocket.md."""
        now = dt_util.now()
        today = now.date()
        ctx = self._context(now)
        meals = []
        for meal in self.sorted_meals():
            outcome = self.ledger.outcome(meal.id, today)
            upcoming = next_at(meal, self.ledger, self.schedule_enabled, now)
            meals.append(
                {
                    **meal.to_dict(),
                    "status": meal_status(meal, ctx).value,
                    "feed_id": outcome.feed_id if outcome else None,
                    "due_at": meal.due_at(today, now.tzinfo).timestamp(),
                    "next_at": None if upcoming is None else upcoming.timestamp(),
                }
            )
        upcoming_meal = self.next_meal()
        total = day_total(self.feeds, today, now.tzinfo)
        return {
            "feeder": self.feeder.view().to_dict(),
            "settings": {
                "pet_name": self.pet_name,
                "grams_per_scoop": self.grams_per_scoop,
                "mass_unit": mass_unit(self.hass),
                "max_scoops": MAX_SCOOPS,
                "dashboard_path": self.dashboard_path,
            },
            "schedule_enabled": self.schedule_enabled,
            "meals": meals,
            "next_meal": None
            if upcoming_meal is None
            else {
                "meal_id": upcoming_meal[0].id,
                "at": upcoming_meal[1].timestamp(),
                "scoops": upcoming_meal[0].scoops,
                "label": upcoming_meal[0].label,
            },
            "feeding": None if self.feeding is None else self.feeding.to_dict(),
            "today": {
                "date": today.isoformat(),
                "scoops": total.scoops,
                "grams": round(total.grams, 1),
                "planned_scoops": planned_scoops(self.meals.values(), ctx),
            },
            "recent": [feed.to_dict() for feed in recent_feeds(self.feeds, now.timestamp())],
            "alerts": [alert.to_dict() for alert in self.alerts],
        }

    def history(self, days: int) -> list[dict[str, Any]]:
        """Daily totals of the last `days` dates, oldest first, today last."""
        now = dt_util.now()
        totals = daily_totals(self.feeds, self.missed_by_date, days, now.date(), now.tzinfo)
        return [total.to_dict() for total in totals]

    def feeds_of(self, day: dt.date) -> list[dict[str, Any]]:
        """The feeds of a date, oldest first."""
        return [feed.to_dict() for feed in feeds_on(self.feeds, day, dt_util.now().tzinfo)]

    # -- user actions --------------------------------------------------------------

    async def feed_now(self, scoops: int, source: Source) -> str:
        """Start an extra feed and return its id as soon as it starts."""
        if self._feed_lock.locked() or self._pending:
            raise HubError("busy", "A feed runs now")
        if not self.feeder.online:
            raise HubError("offline", "The feeder is offline")
        await self._feed_lock.acquire()
        feeding = self._begin_feed(scoops, source, None)
        self.entry.async_create_background_task(
            self.hass, self._finish_feed_and_release(feeding), "petkit_feeder feed"
        )
        return feeding.feed_id

    def save_meal(
        self,
        meal_id: str | None,
        clock: str,
        scoops: int,
        days: Iterable[int],
        enabled: bool,
        label: str,
    ) -> str:
        """Add a meal, or change one. A change keeps the meal's outcome for today."""
        if meal_id is None:
            if len(self.meals) >= MAX_MEALS:
                raise HubError("invalid", f"There can be at most {MAX_MEALS} meals")
            meal_id = uuid.uuid4().hex
        elif meal_id not in self.meals:
            raise HubError("not_found", "No such meal")
        meal = Meal(
            id=meal_id,
            time=parse_clock(clock),
            scoops=scoops,
            days=tuple(sorted(set(days))),
            enabled=enabled,
            label=label.strip(),
        )
        self._catch_up(dt_util.now())
        self.meals[meal_id] = meal
        self._changed()
        return meal_id

    def delete_meal(self, meal_id: str) -> None:
        """Remove a meal."""
        self._meal(meal_id)
        self._catch_up(dt_util.now())
        del self.meals[meal_id]
        self._waiting.pop(meal_id, None)
        self._changed()

    def skip_meal(self, meal_id: str, skip: bool) -> None:
        """Skip today's meal, or take the skip back."""
        meal = self._meal(meal_id)
        now = dt_util.now()
        self._catch_up(now)
        status = meal_status(meal, self._context(now))
        if skip:
            if status not in (MealStatus.UPCOMING, MealStatus.WAITING):
                raise HubError("invalid", f"A meal that is {status} cannot be skipped")
            self.ledger = self.ledger.with_outcome(meal_id, Outcome(OutcomeKind.SKIPPED))
            self._waiting.pop(meal_id, None)
        else:
            if status is not MealStatus.SKIPPED:
                raise HubError("invalid", "The meal is not skipped")
            self.ledger = self.ledger.without(meal_id)
        self._changed()

    def set_schedule_enabled(self, enabled: bool) -> None:
        """Pause the schedule, or run it again."""
        self._catch_up(dt_util.now())
        self.schedule_enabled = enabled
        if not enabled:
            self._waiting.clear()
        self._changed()

    def set_settings(self, pet_name: str | None, grams_per_scoop: float | None) -> None:
        """Change the pet's name or the amount per scoop."""
        if pet_name is not None:
            self.pet_name = pet_name.strip()
        if grams_per_scoop is not None:
            self.grams_per_scoop = grams_per_scoop
        self._changed()

    async def set_button_enabled(self, enabled: bool) -> None:
        """Let the button on the feeder feed, or not."""
        if not self.feeder.has(Role.BUTTON_ENABLED):
            raise HubError("not_found", "The feeder has no switch for its button")
        try:
            await self.feeder.set_button_enabled(enabled)
        except HomeAssistantError as err:
            raise HubError("offline", str(err)) from err

    def dismiss_alert(self, alert_id: str | None) -> None:
        """Dismiss one alert, or every dismissible one."""
        if alert_id is None:
            dismissed = [alert for alert in self.alerts if alert.kind in DISMISSIBLE]
        else:
            dismissed = [alert for alert in self.alerts if alert.id == alert_id]
            if not dismissed:
                raise HubError("not_found", "No such alert")
            if dismissed[0].kind not in DISMISSIBLE:
                raise HubError("invalid", "This alert clears by itself")
        for alert in dismissed:
            self._clear_alert(alert.kind)
        self._changed()

    def _meal(self, meal_id: str) -> Meal:
        if (meal := self.meals.get(meal_id)) is None:
            raise HubError("not_found", "No such meal")
        return meal

    # -- the schedule --------------------------------------------------------------

    @callback
    def _wake(self, _now: Any) -> None:
        self._wake_at = self._cancel_wake = None
        self._evaluate()

    @callback
    def _evaluate(self) -> None:
        if self._closed:
            return
        self._catch_up(dt_util.now())
        self._changed()

    @callback
    def _catch_up(self, now: dt.datetime) -> None:
        """Deal with everything due up to `now`: the new date, ended waits, and due meals."""
        self._roll_over(now)
        today = now.date()
        missed: list[Meal] = []
        for meal_id, deadline in list(self._waiting.items()):
            meal = self.meals.get(meal_id)
            if meal is None or not runnable(meal, self.ledger, self.schedule_enabled, today):
                del self._waiting[meal_id]
            elif now >= deadline:
                del self._waiting[meal_id]
                missed.append(meal)
        due = due_since(
            self.meals.values(), self.ledger, self.schedule_enabled, self._checked_at, now
        )
        self._checked_at = max(self._checked_at, now)
        for meal in due.feed:
            self._start_meal(meal, meal.due_at(today, now.tzinfo) + WAIT)
        self._mark_missed([*missed, *due.missed])

    @callback
    def _roll_over(self, now: dt.datetime) -> None:
        """At a new local date: an empty ledger, and no meal_missed alert."""
        today = now.date()
        if self.ledger.date == today:
            return
        if self._waiting:
            old = self.ledger.date.isoformat()
            self.missed_by_date[old] = self.missed_by_date.get(old, 0) + len(self._waiting)
            self._waiting.clear()
        self.ledger = self.ledger.for_date(today)
        self._clear_alert(AlertKind.MEAL_MISSED)
        tz = now.tzinfo
        self.feeds = prune_feeds(self.feeds, today, tz)
        self.missed_by_date = prune_counts(self.missed_by_date, today)

    @callback
    def _start_meal(self, meal: Meal, deadline: dt.datetime) -> None:
        """Feed a due meal, after any running feed. An offline feeder makes it wait."""
        if not self.feeder.online:
            self._waiting[meal.id] = deadline
            return
        self._pending.add(meal.id)
        self.entry.async_create_background_task(
            self.hass, self._feed_meal(meal.id, deadline), "petkit_feeder meal"
        )

    async def _feed_meal(self, meal_id: str, deadline: dt.datetime) -> None:
        try:
            await self._feed_lock.acquire()
        finally:
            self._pending.discard(meal_id)
        if self._closed:
            self._feed_lock.release()
            return
        now = dt_util.now()
        meal = self.meals.get(meal_id)
        if meal is None or not runnable(meal, self.ledger, self.schedule_enabled, now.date()):
            self._feed_lock.release()
            self._changed()
            return
        if not self.feeder.online:
            self._feed_lock.release()
            if now < deadline:
                self._waiting[meal_id] = deadline
            else:
                self._mark_missed([meal])
            self._changed()
            return
        feeding = self._begin_feed(meal.scoops, Source.SCHEDULE, meal)
        await self._finish_feed_and_release(feeding)

    @callback
    def _mark_missed(self, meals: list[Meal]) -> None:
        if not meals:
            return
        day = self.ledger.date
        for meal in meals:
            self.ledger = self.ledger.with_outcome(meal.id, Outcome(OutcomeKind.MISSED))
        key = day.isoformat()
        self.missed_by_date[key] = self.missed_by_date.get(key, 0) + len(meals)
        names = [
            meal_name(meal.label, meal.clock)
            for meal in self.sorted_meals()
            if (outcome := self.ledger.outcome(meal.id, day)) and outcome.kind is OutcomeKind.MISSED
        ]
        self._raise(AlertKind.MEAL_MISSED, meal_missed_message(self.pet_name, names))

    # -- feeds ---------------------------------------------------------------------

    @callback
    def _begin_feed(self, scoops: int, source: Source, meal: Meal | None) -> Feeding:
        """With the feed lock held: mark the feed as running."""
        now = dt_util.now()
        self.feeding = Feeding(
            feed_id=uuid.uuid4().hex,
            scoops=scoops,
            source=source,
            meal=meal,
            day=now.date(),
            started_at=now.timestamp(),
            food_low=bool(self.feeder.food_low),
        )
        self._changed()
        return self.feeding

    async def _finish_feed_and_release(self, feeding: Feeding) -> None:
        """Run the feed, save it and its outcome, and let the next feed go."""
        try:
            reason = await self.feeder.feed(feeding.scoops)
        finally:
            self.feeding = None
            self._feed_lock.release()
        if self._closed:
            return
        self._save_feed(feeding, reason)

    @callback
    def _save_feed(self, feeding: Feeding, reason: FailReason | None) -> None:
        meal = feeding.meal
        grams = round(feeding.scoops * self.grams_per_scoop, 1)
        self.feeds.append(
            FeedRecord(
                id=feeding.feed_id,
                at=feeding.started_at,
                scoops=feeding.scoops,
                grams=grams,
                source=feeding.source,
                meal_id=None if meal is None else meal.id,
                label="" if meal is None else meal.label,
                result=FeedResult.OK if reason is None else FeedResult.FAILED,
                reason=reason,
                food_low=feeding.food_low,
            )
        )
        if meal is not None and self.ledger.date == feeding.day:
            kind = OutcomeKind.FED if reason is None else OutcomeKind.FAILED
            self.ledger = self.ledger.with_outcome(meal.id, Outcome(kind, feeding.feed_id))
        what = "the extra feed" if meal is None else meal_name(meal.label, meal.clock)
        if reason is not None:
            message = feed_failed_message(
                self.hass, what, feeding.scoops, grams, reason is FailReason.OFFLINE
            )
            self._raise(AlertKind.FEED_FAILED, message)
        elif meal is not None and self._notify_every_feed:
            self._send_later(
                FED_TAG_KIND, fed_message(self.hass, what, feeding.scoops, grams), persistent=False
            )
        self._changed()

    @callback
    def _on_external_feed(self, increase: float, source: Source) -> None:
        """Total Fed Today went up with no feed of ours running."""
        if self._closed:
            return
        scoops = scoops_from_increase(increase)
        self.feeds.append(
            FeedRecord(
                id=uuid.uuid4().hex,
                at=time.time(),
                scoops=scoops,
                grams=round(scoops * self.grams_per_scoop, 1),
                source=source,
                meal_id=None,
                label="",
                result=FeedResult.OK,
                reason=None,
                food_low=bool(self.feeder.food_low),
            )
        )
        self._changed()

    # -- the feeder's state --------------------------------------------------------

    @callback
    def _on_feeder_change(self) -> None:
        if self._closed:
            return
        online = self.feeder.online
        if online != self._was_online:
            self._was_online = online
            self._check_offline()
            if online:
                self._feed_waiting_meals()
        self._check_food_low()
        self._notify()

    @callback
    def _feed_waiting_meals(self) -> None:
        """The feeder is back: feed the meals that still wait for it."""
        now = dt_util.now()
        self._catch_up(now)
        waiting = sorted(self._waiting.items(), key=lambda item: item[1])
        self._waiting.clear()
        for meal_id, deadline in waiting:
            self._start_meal(self.meals[meal_id], deadline)
        self._changed()

    @callback
    def _check_food_low(self) -> None:
        """Raise food_low after it is on for a minute; clear it after it is off for a minute."""
        low = self.feeder.food_low
        active = self._alert(AlertKind.FOOD_LOW) is not None
        target: bool | None = None
        if low is True and not active:
            target = True
        elif low is False and active:
            target = False
        if target == self._food_low_target:
            return
        if self._cancel_food_low is not None:
            self._cancel_food_low()
            self._cancel_food_low = None
        self._food_low_target = target
        if target is not None:
            self._cancel_food_low = async_call_later(
                self.hass, FOOD_LOW_SECONDS, self._food_low_settled
            )

    @callback
    def _food_low_settled(self, _now: Any) -> None:
        target, self._food_low_target, self._cancel_food_low = self._food_low_target, None, None
        if target:
            self._raise(AlertKind.FOOD_LOW, food_low_message(self.pet_name))
        else:
            self._clear_alert(AlertKind.FOOD_LOW, phones=True)
        self._changed()

    @callback
    def _remind(self, _now: Any) -> None:
        """At a reminder time: tell the phones again while the food stays low."""
        alert = self._alert(AlertKind.FOOD_LOW)
        if alert is not None and self.feeder.food_low:
            self._send_later(AlertKind.FOOD_LOW, alert.message, persistent=True)

    @callback
    def _check_offline(self) -> None:
        """Raise feeder_offline after 30 minutes offline; clear it when the feeder is back."""
        if self.feeder.online:
            if self._cancel_offline is not None:
                self._cancel_offline()
                self._cancel_offline = None
            if self._clear_alert(AlertKind.FEEDER_OFFLINE):
                self._changed()
        elif self._cancel_offline is None and self._alert(AlertKind.FEEDER_OFFLINE) is None:
            self._cancel_offline = async_call_later(
                self.hass, OFFLINE_ALERT_SECONDS, self._offline_too_long
            )

    @callback
    def _offline_too_long(self, _now: Any) -> None:
        self._cancel_offline = None
        if not self.feeder.online:
            self._raise(AlertKind.FEEDER_OFFLINE, feeder_offline_message())
            self._changed()

    # -- alerts --------------------------------------------------------------------

    def _alert(self, kind: AlertKind) -> ActiveAlert | None:
        return next((alert for alert in self.alerts if alert.kind is kind), None)

    @callback
    def _raise(self, kind: AlertKind, message: str) -> None:
        """Show an alert and send it. A repeat of a kind replaces the older one."""
        self.alerts = [alert for alert in self.alerts if alert.kind is not kind]
        self.alerts.insert(0, ActiveAlert(uuid.uuid4().hex, kind, time.time(), message))
        _LOGGER.info("Feeder alert: %s", message)
        self._send_later(kind, message, persistent=True)

    @callback
    def _clear_alert(self, kind: AlertKind, *, phones: bool = False) -> bool:
        """Take an alert off the card and out of the notifications. False when not shown."""
        if self._alert(kind) is None:
            return False
        self.alerts = [alert for alert in self.alerts if alert.kind is not kind]
        self.entry.async_create_background_task(
            self.hass, self._sender.clear(kind, phones=phones), "petkit_feeder clear alert"
        )
        return True

    @callback
    def _send_later(self, kind: str, message: str, *, persistent: bool) -> None:
        self.entry.async_create_background_task(
            self.hass,
            self._sender.send(kind, title(self.pet_name), message, persistent=persistent),
            "petkit_feeder alert",
        )

    # -- changes and storage -------------------------------------------------------

    @callback
    def _changed(self) -> None:
        """After any change of state: save soon, set the next wake, tell the listeners."""
        if self._closed:
            return
        self._store.async_delay_save(self._data_to_save, SAVE_DELAY_SECONDS)
        self._schedule_wake()
        self._notify()

    @callback
    def _notify(self) -> None:
        async_dispatcher_send(self.hass, SIGNAL_UPDATED, self)

    @callback
    def _schedule_wake(self) -> None:
        """Wake at the next meal, the end of a wait, or midnight, whichever is first."""
        now = dt_util.now()
        candidates = [next_midnight(now), *self._waiting.values()]
        if (upcoming := self.next_meal()) is not None:
            candidates.append(upcoming[1])
        wake_at = min(candidates)
        if wake_at == self._wake_at:
            return
        if self._cancel_wake is not None:
            self._cancel_wake()
        self._wake_at = wake_at
        self._cancel_wake = async_track_point_in_time(self.hass, self._wake, wake_at)

    def _data_to_save(self) -> dict[str, Any]:
        return {
            "meals": [meal.to_dict() for meal in self.sorted_meals()],
            "schedule_enabled": self.schedule_enabled,
            "pet_name": self.pet_name,
            "grams_per_scoop": self.grams_per_scoop,
            "ledger": self.ledger.to_dict(),
            "feeds": [feed.to_dict() for feed in self.feeds],
            "missed": self.missed_by_date,
            "alerts": [
                {"id": a.id, "kind": a.kind.value, "at": a.at, "message": a.message}
                for a in self.alerts
            ],
            "checked_at": self._checked_at.timestamp(),
        }
