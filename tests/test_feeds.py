"""The scoop table, scoop inference, the feed log and daily totals, without Home Assistant."""

from __future__ import annotations

import datetime as dt
from zoneinfo import ZoneInfo

import pytest

from custom_components.petkit_feeder.feeds import (
    FailReason,
    FeedRecord,
    FeedResult,
    Source,
    confirm_timeout,
    daily_totals,
    feeds_on,
    portion_for,
    prune_counts,
    prune_feeds,
    recent_feeds,
    scoops_from_increase,
)

TZ = ZoneInfo("America/Chicago")
TODAY = dt.date(2026, 12, 24)


def ts(day: dt.date, hour: int = 8) -> float:
    return dt.datetime.combine(day, dt.time(hour), tzinfo=TZ).timestamp()


def feed(
    at: float,
    *,
    scoops: int = 1,
    source: Source = Source.SCHEDULE,
    result: FeedResult = FeedResult.OK,
    id: str = "f",
) -> FeedRecord:
    return FeedRecord(
        id=id,
        at=at,
        scoops=scoops,
        grams=scoops * 10.0,
        source=source,
        meal_id="m" if source is Source.SCHEDULE else None,
        label="",
        result=result,
        reason=None if result is FeedResult.OK else FailReason.NO_CONFIRMATION,
        food_low=False,
    )


@pytest.mark.parametrize(("scoops", "portion"), [(1, 10), (2, 17), (3, 23), (4, 28), (5, 33)])
def test_portion_table(scoops: int, portion: int) -> None:
    assert portion_for(scoops) == portion
    assert scoops_from_increase(portion) == scoops


@pytest.mark.parametrize(
    ("increase", "scoops"),
    [
        (10.0, 1),
        (11.5, 1),
        (16, 2),
        (19, 2),
        (24.9, 3),
        (30, 4),
        (34, 5),
        # Nothing in the table is close: one scoop per 10.
        (50, 5),
        (70, 7),
        (4, 1),
    ],
)
def test_scoops_from_increase(increase: float, scoops: int) -> None:
    assert scoops_from_increase(increase) == scoops


def test_confirm_timeout_follows_the_firmware_timings() -> None:
    assert confirm_timeout(1) == pytest.approx(1.8 + 2 + 2.5 + 15)
    assert confirm_timeout(5) == pytest.approx(1.8 + 10 + 2.5 + 15)


def test_daily_totals_count_confirmed_feeds_and_split_by_source() -> None:
    yesterday = TODAY - dt.timedelta(days=1)
    feeds = [
        feed(ts(TODAY, 8), scoops=2),
        feed(ts(TODAY, 12), scoops=1, source=Source.CARD),
        feed(ts(TODAY, 13), scoops=3, result=FeedResult.FAILED),
        feed(ts(TODAY, 14), scoops=1, source=Source.FEEDER_BUTTON),
        feed(ts(yesterday, 23), scoops=4),
    ]
    totals = daily_totals(feeds, {TODAY.isoformat(): 2}, 3, TODAY, TZ)
    assert [total.date for total in totals] == [
        TODAY - dt.timedelta(days=2),
        yesterday,
        TODAY,
    ]
    today = totals[-1]
    assert today.to_dict() == {
        "date": "2026-12-24",
        "scoops": 4,
        "grams": 40.0,
        "scheduled_scoops": 2,
        "extra_scoops": 2,
        "failed": 1,
        "missed": 2,
    }
    assert totals[1].scoops == 4
    assert totals[0].scoops == 0


def test_feeds_on_uses_the_local_date() -> None:
    # 23:30 local on the 23rd is already the 24th in UTC.
    late = feed(ts(TODAY - dt.timedelta(days=1), 23) + 1800, id="late")
    early = feed(ts(TODAY, 0) + 60, id="early")
    assert [item.id for item in feeds_on([early, late], TODAY, TZ)] == ["early"]


def test_ninety_day_retention() -> None:
    kept = feed(ts(TODAY - dt.timedelta(days=89)), id="kept")
    dropped = feed(ts(TODAY - dt.timedelta(days=90)), id="dropped")
    assert prune_feeds([dropped, kept], TODAY, TZ) == [kept]
    counts = {"2026-09-25": 1, "2026-09-26": 2, "2026-12-24": 1}
    assert prune_counts(counts, TODAY) == {"2026-09-26": 2, "2026-12-24": 1}


def test_recent_feeds_are_the_last_fifty_of_seven_days_newest_first() -> None:
    now = ts(TODAY, 20)
    old = feed(now - 7 * 24 * 3600 - 1, id="old")
    many = [feed(now - minute * 60, id=str(minute)) for minute in range(60)]
    recent = recent_feeds([old, *many], now)
    assert len(recent) == 50
    assert recent[0].id == "0"
    assert [item.at for item in recent] == sorted((item.at for item in recent), reverse=True)


def test_feed_record_round_trips() -> None:
    item = feed(ts(TODAY), result=FeedResult.FAILED)
    assert FeedRecord.from_dict(item.to_dict()) == item
    assert item.to_dict()["reason"] == "no_confirmation"
