"""Meals, the day ledger and meal statuses. See docs/schedule.md.

No Home Assistant imports. Clock times are local: `now` is an aware datetime in Home
Assistant's time zone, and dates are local dates.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
import datetime as dt
from enum import StrEnum
from typing import Any

MAX_MEALS = 12
MAX_SCOOPS = 5
# How long a due meal waits for an offline feeder, and how late a meal is still fed
# after Home Assistant starts.
WAIT = dt.timedelta(minutes=15)


class OutcomeKind(StrEnum):
    """What happened to a meal today."""

    FED = "fed"
    FAILED = "failed"
    SKIPPED = "skipped"
    MISSED = "missed"


class MealStatus(StrEnum):
    """Where a meal is today."""

    UPCOMING = "upcoming"
    FEEDING = "feeding"
    WAITING = "waiting"
    FED = "fed"
    FAILED = "failed"
    SKIPPED = "skipped"
    MISSED = "missed"
    NOT_TODAY = "not_today"
    OFF = "off"
    PAUSED = "paused"


def parse_clock(text: str) -> dt.time:
    """A "HH:MM" clock time. Raises ValueError for anything else."""
    hours, sep, minutes = text.partition(":")
    if not sep or len(hours) != 2 or len(minutes) != 2:
        raise ValueError(f"Not a HH:MM time: {text!r}")
    return dt.time(int(hours), int(minutes))


def format_clock(time: dt.time) -> str:
    """A clock time as "HH:MM"."""
    return f"{time.hour:02d}:{time.minute:02d}"


def at_local(day: dt.date, time: dt.time, tz: dt.tzinfo | None) -> dt.datetime:
    """The moment a clock time happens on a local date."""
    return dt.datetime.combine(day, time, tzinfo=tz)


def next_midnight(now: dt.datetime) -> dt.datetime:
    """The start of the next local date."""
    return at_local(now.date() + dt.timedelta(days=1), dt.time(0), now.tzinfo)


@dataclass(frozen=True, slots=True)
class Meal:
    """A time of day, the scoops to feed, and the weekdays it runs on (Monday is 0)."""

    id: str
    time: dt.time
    scoops: int
    days: tuple[int, ...]
    enabled: bool = True
    label: str = ""

    @property
    def clock(self) -> str:
        """The meal's time as "HH:MM"."""
        return format_clock(self.time)

    def runs_on(self, day: dt.date) -> bool:
        """True when the meal's weekdays include this date."""
        return day.weekday() in self.days

    def due_at(self, day: dt.date, tz: dt.tzinfo | None) -> dt.datetime:
        """The meal's moment on a local date."""
        return at_local(day, self.time, tz)

    def to_dict(self) -> dict[str, Any]:
        """The meal as the card and the store see it."""
        return {
            "id": self.id,
            "time": self.clock,
            "scoops": self.scoops,
            "days": list(self.days),
            "enabled": self.enabled,
            "label": self.label,
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> Meal:
        """Parse a saved meal. Raises KeyError, TypeError or ValueError when damaged."""
        scoops = int(data["scoops"])
        days = tuple(sorted({int(day) for day in data["days"]}))
        if not 1 <= scoops <= MAX_SCOOPS or not days or not set(days) <= set(range(7)):
            raise ValueError(f"Bad meal: {data!r}")
        return cls(
            id=str(data["id"]),
            time=parse_clock(str(data["time"])),
            scoops=scoops,
            days=days,
            enabled=bool(data.get("enabled", True)),
            label=str(data.get("label", "")),
        )


@dataclass(frozen=True, slots=True)
class Outcome:
    """The outcome of a meal today; fed and failed point to their feed."""

    kind: OutcomeKind
    feed_id: str | None = None


@dataclass(frozen=True, slots=True)
class DayLedger:
    """The outcomes of the meals of one local date."""

    date: dt.date
    outcomes: Mapping[str, Outcome] = field(default_factory=dict)

    def outcome(self, meal_id: str, day: dt.date) -> Outcome | None:
        """The meal's outcome on `day`. A ledger of another date has none."""
        return self.outcomes.get(meal_id) if day == self.date else None

    def for_date(self, day: dt.date) -> DayLedger:
        """This ledger, or an empty one when the date has changed."""
        return self if day == self.date else DayLedger(day)

    def with_outcome(self, meal_id: str, outcome: Outcome) -> DayLedger:
        """A copy with the meal's outcome set."""
        return DayLedger(self.date, {**self.outcomes, meal_id: outcome})

    def without(self, meal_id: str) -> DayLedger:
        """A copy with no outcome for the meal."""
        return DayLedger(self.date, {k: v for k, v in self.outcomes.items() if k != meal_id})

    def to_dict(self) -> dict[str, Any]:
        """The ledger for the store."""
        return {
            "date": self.date.isoformat(),
            "outcomes": {
                meal_id: {"kind": outcome.kind.value, "feed_id": outcome.feed_id}
                for meal_id, outcome in self.outcomes.items()
            },
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> DayLedger:
        """Parse a saved ledger. Raises KeyError, TypeError or ValueError when damaged."""
        outcomes = {
            str(meal_id): Outcome(OutcomeKind(item["kind"]), item.get("feed_id"))
            for meal_id, item in dict(data.get("outcomes") or {}).items()
        }
        return cls(dt.date.fromisoformat(str(data["date"])), outcomes)


@dataclass(frozen=True, slots=True)
class DayContext:
    """Everything a meal's status depends on, apart from the meal."""

    ledger: DayLedger
    schedule_enabled: bool
    now: dt.datetime
    feeding_meal_id: str | None = None
    waiting: frozenset[str] = frozenset()


_OUTCOME_STATUS: Mapping[OutcomeKind, MealStatus] = {
    OutcomeKind.FED: MealStatus.FED,
    OutcomeKind.FAILED: MealStatus.FAILED,
    OutcomeKind.SKIPPED: MealStatus.SKIPPED,
    OutcomeKind.MISSED: MealStatus.MISSED,
}

# The status table of docs/schedule.md, after the outcomes: the first rule that applies wins.
_STATUS_RULES: tuple[tuple[MealStatus, Callable[[Meal, DayContext], bool]], ...] = (
    (MealStatus.FEEDING, lambda meal, ctx: ctx.feeding_meal_id == meal.id),
    (MealStatus.WAITING, lambda meal, ctx: meal.id in ctx.waiting),
    (MealStatus.NOT_TODAY, lambda meal, ctx: not meal.runs_on(ctx.now.date())),
    (MealStatus.OFF, lambda meal, ctx: not meal.enabled),
    (MealStatus.PAUSED, lambda meal, ctx: not ctx.schedule_enabled),
)


def meal_status(meal: Meal, ctx: DayContext) -> MealStatus:
    """The status of a meal today."""
    outcome = ctx.ledger.outcome(meal.id, ctx.now.date())
    if outcome is not None:
        return _OUTCOME_STATUS[outcome.kind]
    return next(
        (status for status, applies in _STATUS_RULES if applies(meal, ctx)),
        MealStatus.UPCOMING,
    )


def runnable(meal: Meal, ledger: DayLedger, schedule_enabled: bool, day: dt.date) -> bool:
    """True when the meal is fed on `day` at its time: on, its weekday, no outcome yet."""
    return (
        schedule_enabled
        and meal.enabled
        and meal.runs_on(day)
        and ledger.outcome(meal.id, day) is None
    )


def next_at(
    meal: Meal, ledger: DayLedger, schedule_enabled: bool, now: dt.datetime
) -> dt.datetime | None:
    """The next moment the meal will be fed, or None when it or the schedule is off."""
    if not meal.enabled or not schedule_enabled:
        return None
    today = now.date()
    for offset in range(8):
        day = today + dt.timedelta(days=offset)
        if not meal.runs_on(day):
            continue
        at = meal.due_at(day, now.tzinfo)
        if offset == 0 and (at <= now or ledger.outcome(meal.id, today) is not None):
            continue
        return at
    return None


def next_meal(
    meals: Iterable[Meal], ledger: DayLedger, schedule_enabled: bool, now: dt.datetime
) -> tuple[Meal, dt.datetime] | None:
    """The meal that will be fed next, today or a later day, and when."""
    upcoming = [
        (at, meal)
        for meal in meals
        if (at := next_at(meal, ledger, schedule_enabled, now)) is not None
    ]
    if not upcoming:
        return None
    at, meal = min(upcoming, key=lambda item: (item[0], item[1].time, item[1].id))
    return meal, at


@dataclass(frozen=True, slots=True)
class Due:
    """Meals that came due: the ones to feed now, and the ones too late to feed."""

    feed: tuple[Meal, ...] = ()
    missed: tuple[Meal, ...] = ()


def due_since(
    meals: Iterable[Meal],
    ledger: DayLedger,
    schedule_enabled: bool,
    since: dt.datetime,
    now: dt.datetime,
) -> Due:
    """The meals of today that came due after `since`, up to `now`.

    A meal due no more than WAIT ago is fed (late, after a restart). An earlier one is
    missed. Meals of an earlier date are not looked at.
    """
    today = now.date()
    start = max(since, at_local(today, dt.time(0), now.tzinfo) - dt.timedelta(microseconds=1))
    feed: list[Meal] = []
    missed: list[Meal] = []
    for meal in sorted(meals, key=lambda item: (item.time, item.id)):
        if not runnable(meal, ledger, schedule_enabled, today):
            continue
        at = meal.due_at(today, now.tzinfo)
        if start < at <= now:
            (feed if now - at <= WAIT else missed).append(meal)
    return Due(tuple(feed), tuple(missed))


def planned_scoops(meals: Iterable[Meal], ctx: DayContext) -> int:
    """Scoops of today's meals that are not off, not today, or skipped."""
    excluded = {MealStatus.OFF, MealStatus.NOT_TODAY, MealStatus.SKIPPED}
    return sum(meal.scoops for meal in meals if meal_status(meal, ctx) not in excluded)
