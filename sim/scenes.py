"""Saved meals and weeks of feeds, for screenshots and the restore path.

The history chart needs days of feeds, so the simulator cannot wait for them. A
scene writes them as Home Assistant saves them (through the integration's own
`Meal`, `DayLedger` and `FeedRecord`) while Home Assistant is stopped, with today's
ledger up to now. Home Assistant then restores them as after a restart.
"""

from __future__ import annotations

from collections.abc import Callable
import datetime as dt
from pathlib import Path
import random
import sys
from typing import Any
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from custom_components.petkit_feeder.feeds import (
    FailReason,
    FeedRecord,
    FeedResult,
    Source,
)
from custom_components.petkit_feeder.schedule import (
    DayLedger,
    Meal,
    Outcome,
    OutcomeKind,
    at_local,
    parse_clock,
)

# The simulator Home Assistant's time zone (sim/ha.py).
TIME_ZONE = ZoneInfo("America/Chicago")
EVERY_DAY = (0, 1, 2, 3, 4, 5, 6)


def _feed(
    at: dt.datetime,
    scoops: int,
    grams_per_scoop: float,
    source: Source,
    meal: Meal | None = None,
    failed: bool = False,
) -> FeedRecord:
    return FeedRecord(
        id=f"{source.value}-{at:%Y%m%d%H%M}",
        at=at.timestamp(),
        scoops=scoops,
        grams=round(scoops * grams_per_scoop, 1),
        source=source,
        meal_id=None if meal is None else meal.id,
        label="" if meal is None else meal.label,
        result=FeedResult.FAILED if failed else FeedResult.OK,
        reason=FailReason.NO_CONFIRMATION if failed else None,
        food_low=False,
    )


def showcase(now: float) -> tuple[dict[str, Any], dict[str, Any]]:
    """Miso's feeder: four meals a day, three weeks of feeds, today's meals up to now.

    Returns the saved data and the fake feeder's settings (POST /feeder).
    """
    rng = random.Random(7)
    grams = 14.2
    meals = [
        Meal("breakfast", parse_clock("07:00"), 1, EVERY_DAY, label="Breakfast"),
        Meal("lunch", parse_clock("12:00"), 1, EVERY_DAY, label="Lunch"),
        Meal("snack", parse_clock("15:30"), 1, (0, 2, 4), label="Snack"),
        Meal("dinner", parse_clock("18:00"), 2, EVERY_DAY, label="Dinner"),
        Meal("night", parse_clock("21:30"), 1, EVERY_DAY, enabled=False, label="Night"),
    ]
    local_now = dt.datetime.fromtimestamp(now, TIME_ZONE)
    today = local_now.date()
    feeds: list[FeedRecord] = []
    missed: dict[str, int] = {}
    ledger = DayLedger(today)

    def meal_feeds(
        day: dt.date, keep: Callable[[dt.datetime], bool]
    ) -> list[tuple[Meal, dt.datetime]]:
        return [
            (meal, at)
            for meal in meals
            if meal.enabled
            and meal.runs_on(day)
            and keep(at := at_local(day, meal.time, TIME_ZONE) + dt.timedelta(seconds=2))
        ]

    for back in range(21, 0, -1):
        day = today - dt.timedelta(days=back)
        for meal, at in meal_feeds(day, lambda _at: True):
            if back == 9 and meal.id == "lunch":
                missed[day.isoformat()] = 1
                continue
            failed = back == 5 and meal.id == "breakfast"
            feeds.append(_feed(at, meal.scoops, grams, Source.SCHEDULE, meal, failed))
        # Extra feeds on some days: from the card in the evening, or the feeder's button.
        if rng.random() < 0.45:
            at = at_local(day, dt.time(19, rng.randrange(0, 60, 5)), TIME_ZONE)
            source = Source.CARD if rng.random() < 0.6 else Source.FEEDER_BUTTON
            feeds.append(_feed(at, rng.choice((1, 1, 2)), grams, source))

    for meal, at in meal_feeds(today, lambda at: at.timestamp() < now):
        feed = _feed(at, meal.scoops, grams, Source.SCHEDULE, meal)
        feeds.append(feed)
        ledger = ledger.with_outcome(meal.id, Outcome(OutcomeKind.FED, feed.id))

    data = {
        "meals": [meal.to_dict() for meal in meals],
        "schedule_enabled": True,
        "pet_name": "Miso",
        "grams_per_scoop": grams,
        "ledger": ledger.to_dict(),
        "feeds": [feed.to_dict() for feed in feeds],
        "missed": missed,
        "alerts": [],
        "checked_at": now,
    }
    feeder = {"hopper_g": 900, "ac": True}
    return data, feeder


SCENES = {"showcase": showcase}
