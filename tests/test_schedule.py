"""Meal statuses, next times, catch-up and the day ledger, without Home Assistant."""

from __future__ import annotations

import datetime as dt
from zoneinfo import ZoneInfo

import pytest

from custom_components.petkit_feeder.schedule import (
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
    parse_clock,
    planned_scoops,
)

TZ = ZoneInfo("America/Chicago")
# Thursday 24 December 2026.
THURSDAY = dt.date(2026, 12, 24)
EVERY_DAY = tuple(range(7))


def at(hour: int, minute: int = 0, day: dt.date = THURSDAY) -> dt.datetime:
    return dt.datetime.combine(day, dt.time(hour, minute), tzinfo=TZ)


def meal(
    clock: str = "08:00",
    *,
    id: str = "breakfast",
    scoops: int = 1,
    days: tuple[int, ...] = EVERY_DAY,
    enabled: bool = True,
) -> Meal:
    return Meal(id=id, time=parse_clock(clock), scoops=scoops, days=days, enabled=enabled)


def ledger(**outcomes: OutcomeKind) -> DayLedger:
    return DayLedger(THURSDAY, {key: Outcome(kind, "f1") for key, kind in outcomes.items()})


STATUS_CASES = [
    # (what is true, the status)
    pytest.param({"outcome": OutcomeKind.FED}, MealStatus.FED, id="fed"),
    pytest.param({"outcome": OutcomeKind.FAILED}, MealStatus.FAILED, id="failed"),
    pytest.param({"outcome": OutcomeKind.SKIPPED}, MealStatus.SKIPPED, id="skipped"),
    pytest.param({"outcome": OutcomeKind.MISSED}, MealStatus.MISSED, id="missed"),
    pytest.param({"feeding": True}, MealStatus.FEEDING, id="feeding"),
    pytest.param({"waiting": True}, MealStatus.WAITING, id="waiting"),
    pytest.param({"days": (0, 1)}, MealStatus.NOT_TODAY, id="not-today"),
    pytest.param({"enabled": False}, MealStatus.OFF, id="off"),
    pytest.param({"paused": True}, MealStatus.PAUSED, id="paused"),
    pytest.param({}, MealStatus.UPCOMING, id="upcoming"),
    # Earlier rows of the table win over later ones.
    pytest.param(
        {"outcome": OutcomeKind.SKIPPED, "paused": True, "enabled": False},
        MealStatus.SKIPPED,
        id="outcome-wins",
    ),
    pytest.param({"days": (0,), "enabled": False}, MealStatus.NOT_TODAY, id="not-today-over-off"),
    pytest.param({"enabled": False, "paused": True}, MealStatus.OFF, id="off-over-paused"),
    pytest.param({"waiting": True, "paused": True}, MealStatus.WAITING, id="waiting-over-paused"),
]


@pytest.mark.parametrize(("case", "status"), STATUS_CASES)
def test_meal_status_table(case: dict, status: MealStatus) -> None:
    item = meal(days=case.get("days", EVERY_DAY), enabled=case.get("enabled", True))
    outcome = case.get("outcome")
    ctx = DayContext(
        ledger=ledger(breakfast=outcome) if outcome else ledger(),
        schedule_enabled=not case.get("paused", False),
        now=at(7),
        feeding_meal_id="breakfast" if case.get("feeding") else None,
        waiting=frozenset({"breakfast"}) if case.get("waiting") else frozenset(),
    )
    assert meal_status(item, ctx) is status


def test_yesterdays_ledger_counts_for_nothing_today() -> None:
    old = DayLedger(THURSDAY - dt.timedelta(days=1), {"breakfast": Outcome(OutcomeKind.FED)})
    ctx = DayContext(ledger=old, schedule_enabled=True, now=at(7))
    assert meal_status(meal(), ctx) is MealStatus.UPCOMING
    assert old.for_date(THURSDAY) == DayLedger(THURSDAY)
    assert ledger().for_date(THURSDAY) == ledger()


def test_midnight_rollover_starts_an_empty_ledger() -> None:
    today = ledger(breakfast=OutcomeKind.FED)
    friday = THURSDAY + dt.timedelta(days=1)
    tomorrow = today.for_date(friday)
    assert tomorrow.outcomes == {}
    ctx = DayContext(ledger=tomorrow, schedule_enabled=True, now=at(0, 0, friday))
    assert meal_status(meal(), ctx) is MealStatus.UPCOMING


def test_next_at_is_today_when_still_to_come() -> None:
    assert next_at(meal("08:00"), ledger(), True, at(7)) == at(8)


def test_next_at_moves_to_tomorrow_after_its_time_or_an_outcome() -> None:
    friday = THURSDAY + dt.timedelta(days=1)
    assert next_at(meal("08:00"), ledger(), True, at(8)) == at(8, 0, friday)
    skipped = ledger(breakfast=OutcomeKind.SKIPPED)
    assert next_at(meal("08:00"), skipped, True, at(7)) == at(8, 0, friday)


def test_next_at_follows_the_weekdays() -> None:
    # Thursday 09:00, a Monday-and-Wednesday meal: next Monday, 28 December.
    monday_wednesday = meal("08:00", days=(0, 2))
    assert next_at(monday_wednesday, ledger(), True, at(9)) == at(8, 0, dt.date(2026, 12, 28))
    # A Thursday-only meal after its time today runs next Thursday.
    thursday_only = meal("08:00", days=(3,))
    assert next_at(thursday_only, ledger(), True, at(9)) == at(8, 0, dt.date(2026, 12, 31))


def test_next_at_is_none_when_off_or_paused() -> None:
    assert next_at(meal(enabled=False), ledger(), True, at(7)) is None
    assert next_at(meal(), ledger(), False, at(7)) is None


def test_next_at_keeps_the_local_clock_across_daylight_saving() -> None:
    # Sunday 8 March 2026 starts daylight saving time in Chicago.
    saturday = dt.date(2026, 3, 7)
    item = meal("08:00")
    nxt = next_at(item, DayLedger(saturday), True, at(9, 0, saturday))
    assert nxt is not None
    assert (nxt.date(), nxt.hour, nxt.minute) == (dt.date(2026, 3, 8), 8, 0)
    assert nxt.timestamp() - at(8, 0, saturday).timestamp() == 23 * 3600


def test_next_meal_picks_the_soonest() -> None:
    meals = [meal("18:00", id="dinner"), meal("08:00", id="breakfast"), meal("12:00", id="lunch")]
    assert next_meal(meals, ledger(), True, at(7)) == (meals[1], at(8))
    fed = ledger(breakfast=OutcomeKind.FED)
    assert next_meal(meals, fed, True, at(7)) == (meals[2], at(12))
    assert next_meal(meals, fed, True, at(9)) == (meals[2], at(12))
    friday = THURSDAY + dt.timedelta(days=1)
    assert next_meal(meals, fed, True, at(19)) == (meals[1], at(8, 0, friday))
    assert next_meal(meals, fed, False, at(7)) is None
    assert next_meal([], fed, True, at(7)) is None


def test_due_since_feeds_a_meal_at_its_time() -> None:
    due = due_since([meal("08:00")], ledger(), True, since=at(7, 59), now=at(8))
    assert [item.id for item in due.feed] == ["breakfast"]
    assert due.missed == ()


def test_due_since_skips_meals_due_before_the_last_check() -> None:
    due = due_since([meal("08:00")], ledger(), True, since=at(8), now=at(8, 1))
    assert due.feed == due.missed == ()


@pytest.mark.parametrize(
    ("minutes_late", "fed"),
    [(0, True), (5, True), (15, True), (16, False), (180, False)],
)
def test_catch_up_after_a_restart_feeds_late_or_misses(minutes_late: int, fed: bool) -> None:
    now = at(8) + dt.timedelta(minutes=minutes_late)
    # Home Assistant went down at 07:00.
    due = due_since([meal("08:00")], ledger(), True, since=at(7), now=now)
    assert [item.id for item in due.feed] == (["breakfast"] if fed else [])
    assert [item.id for item in due.missed] == ([] if fed else ["breakfast"])


def test_catch_up_ignores_meals_with_an_outcome_off_paused_or_not_today() -> None:
    meals = [
        meal("06:00", id="fed"),
        meal("06:10", id="off", enabled=False),
        meal("06:20", id="monday", days=(0,)),
        meal("06:30", id="due"),
    ]
    done = ledger(fed=OutcomeKind.FED)
    due = due_since(meals, done, True, since=at(5), now=at(7))
    assert [item.id for item in due.missed] == ["due"]
    assert due_since(meals, done, False, since=at(5), now=at(7)) == due_since(
        [], done, True, at(5), at(7)
    )


def test_catch_up_looks_at_today_only() -> None:
    # Down since Wednesday 20:00: Wednesday's 21:00 meal is not counted, today's are.
    meals = [meal("21:00", id="late"), meal("00:00", id="midnight")]
    due = due_since(
        meals, ledger(), True, since=at(20, 0, THURSDAY - dt.timedelta(days=1)), now=at(1)
    )
    assert [item.id for item in due.missed] == ["midnight"]


def test_planned_scoops_leaves_out_off_not_today_and_skipped() -> None:
    meals = [
        meal("08:00", id="a", scoops=2),
        meal("09:00", id="b", scoops=1, enabled=False),
        meal("10:00", id="c", scoops=3, days=(0,)),
        meal("11:00", id="d", scoops=4),
        meal("12:00", id="e", scoops=5),
    ]
    ctx = DayContext(
        ledger=ledger(d=OutcomeKind.SKIPPED, e=OutcomeKind.MISSED),
        schedule_enabled=True,
        now=at(7),
    )
    assert planned_scoops(meals, ctx) == 2 + 5


def test_meal_round_trips_and_rejects_damage() -> None:
    item = Meal("m", parse_clock("07:05"), 3, (0, 4), enabled=False, label="Breakfast")
    assert Meal.from_dict(item.to_dict()) == item
    assert item.to_dict()["time"] == "07:05"
    for bad in [{"scoops": 6}, {"days": []}, {"days": [7]}, {"time": "7:05"}, {"time": "25:00"}]:
        with pytest.raises((ValueError, KeyError, TypeError)):
            Meal.from_dict({**item.to_dict(), **bad})


def test_ledger_round_trips() -> None:
    item = ledger(a=OutcomeKind.FED).with_outcome("b", Outcome(OutcomeKind.SKIPPED))
    assert DayLedger.from_dict(item.to_dict()) == item
    assert item.without("a").outcomes == {"b": Outcome(OutcomeKind.SKIPPED)}
