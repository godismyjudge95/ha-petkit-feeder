"""Feeds: the scoop table, the feed log, daily totals and scoop inference. See docs/feeder.md.

No Home Assistant imports. Times are Unix seconds; dates are local dates.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
import datetime as dt
from enum import StrEnum
from typing import Any

# Scoops -> the portion to set, which is also what the firmware adds to Total Fed Today.
SCOOP_PORTIONS: Mapping[int, int] = {1: 10, 2: 17, 3: 23, 4: 28, 5: 33}
# An increase of Total Fed Today this close to a portion of the table is that portion.
PORTION_MATCH = 2.0

DOOR_OPEN_SECONDS = 1.8
SCOOP_SECONDS = 2.0
SETTLE_SECONDS = 2.5
CONFIRM_SLACK_SECONDS = 15.0

RETENTION_DAYS = 90
RECENT_SECONDS = 7 * 24 * 3600
RECENT_LIMIT = 50


class Source(StrEnum):
    """Who started a feed."""

    SCHEDULE = "schedule"
    CARD = "card"
    SERVICE = "service"
    FEEDER_BUTTON = "feeder_button"
    OTHER = "other"


class FeedResult(StrEnum):
    """Whether the feeder confirmed a feed."""

    OK = "ok"
    FAILED = "failed"


class FailReason(StrEnum):
    """Why a feed failed."""

    OFFLINE = "offline"
    NO_CONFIRMATION = "no_confirmation"


def portion_for(scoops: int) -> int:
    """The firmware portion that dispenses this many scoops."""
    return SCOOP_PORTIONS[scoops]


def feed_seconds(scoops: int) -> float:
    """How long the firmware takes from the press to the new Total Fed Today."""
    return DOOR_OPEN_SECONDS + SCOOP_SECONDS * scoops + SETTLE_SECONDS


def confirm_timeout(scoops: int) -> float:
    """How long to wait for Total Fed Today to go up before a feed counts as failed."""
    return feed_seconds(scoops) + CONFIRM_SLACK_SECONDS


def scoops_from_increase(increase: float) -> int:
    """The scoops of a feed the integration did not start, from the rise of Total Fed Today."""
    scoops, portion = min(SCOOP_PORTIONS.items(), key=lambda item: abs(item[1] - increase))
    if abs(portion - increase) <= PORTION_MATCH:
        return scoops
    return max(1, round(increase / 10))


def local_date(at: float, tz: dt.tzinfo | None) -> dt.date:
    """The local date of a Unix time."""
    return dt.datetime.fromtimestamp(at, tz).date()


@dataclass(frozen=True, slots=True)
class FeedRecord:
    """One feed, as it is saved and shown."""

    id: str
    at: float
    scoops: int
    grams: float
    source: Source
    meal_id: str | None
    label: str
    result: FeedResult
    reason: FailReason | None
    food_low: bool

    @property
    def confirmed(self) -> bool:
        """True when the feeder confirmed the feed."""
        return self.result is FeedResult.OK

    def to_dict(self) -> dict[str, Any]:
        """The feed as the card and the store see it."""
        return {
            "id": self.id,
            "at": self.at,
            "scoops": self.scoops,
            "grams": self.grams,
            "source": self.source.value,
            "meal_id": self.meal_id,
            "label": self.label,
            "result": self.result.value,
            "reason": None if self.reason is None else self.reason.value,
            "food_low": self.food_low,
        }

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> FeedRecord:
        """Parse a saved feed. Raises KeyError, TypeError or ValueError when damaged."""
        reason = data.get("reason")
        meal_id = data.get("meal_id")
        return cls(
            id=str(data["id"]),
            at=float(data["at"]),
            scoops=int(data["scoops"]),
            grams=float(data["grams"]),
            source=Source(data["source"]),
            meal_id=None if meal_id is None else str(meal_id),
            label=str(data.get("label", "")),
            result=FeedResult(data["result"]),
            reason=None if reason is None else FailReason(reason),
            food_low=bool(data.get("food_low", False)),
        )


@dataclass(frozen=True, slots=True)
class DayTotal:
    """What one local date added up to."""

    date: dt.date
    scoops: int
    grams: float
    scheduled_scoops: int
    extra_scoops: int
    failed: int
    missed: int

    def to_dict(self) -> dict[str, Any]:
        """The total as the card sees it."""
        return {
            "date": self.date.isoformat(),
            "scoops": self.scoops,
            "grams": round(self.grams, 1),
            "scheduled_scoops": self.scheduled_scoops,
            "extra_scoops": self.extra_scoops,
            "failed": self.failed,
            "missed": self.missed,
        }


def feeds_on(feeds: Iterable[FeedRecord], day: dt.date, tz: dt.tzinfo | None) -> list[FeedRecord]:
    """The feeds of a local date, oldest first."""
    return sorted(
        (feed for feed in feeds if local_date(feed.at, tz) == day), key=lambda feed: feed.at
    )


def day_total(
    feeds: Iterable[FeedRecord], day: dt.date, tz: dt.tzinfo | None, missed: int = 0
) -> DayTotal:
    """The totals of one local date. Only confirmed feeds count as fed."""
    day_feeds = feeds_on(feeds, day, tz)
    confirmed = [feed for feed in day_feeds if feed.confirmed]
    scheduled = sum(feed.scoops for feed in confirmed if feed.source is Source.SCHEDULE)
    scoops = sum(feed.scoops for feed in confirmed)
    return DayTotal(
        date=day,
        scoops=scoops,
        grams=sum(feed.grams for feed in confirmed),
        scheduled_scoops=scheduled,
        extra_scoops=scoops - scheduled,
        failed=len(day_feeds) - len(confirmed),
        missed=missed,
    )


def daily_totals(
    feeds: Iterable[FeedRecord],
    missed_by_date: Mapping[str, int],
    days: int,
    today: dt.date,
    tz: dt.tzinfo | None,
) -> list[DayTotal]:
    """The totals of the last `days` local dates, oldest first, today last."""
    feeds = list(feeds)
    dates = [today - dt.timedelta(days=back) for back in range(days - 1, -1, -1)]
    return [day_total(feeds, day, tz, missed_by_date.get(day.isoformat(), 0)) for day in dates]


def oldest_kept_date(today: dt.date) -> dt.date:
    """The first local date inside the retention window."""
    return today - dt.timedelta(days=RETENTION_DAYS - 1)


def prune_feeds(
    feeds: Iterable[FeedRecord], today: dt.date, tz: dt.tzinfo | None
) -> list[FeedRecord]:
    """The feeds of the last RETENTION_DAYS local dates."""
    oldest = oldest_kept_date(today)
    return [feed for feed in feeds if local_date(feed.at, tz) >= oldest]


def prune_counts(counts: Mapping[str, int], today: dt.date) -> dict[str, int]:
    """Per-date counts of the last RETENTION_DAYS local dates."""
    oldest = oldest_kept_date(today).isoformat()
    return {day: count for day, count in counts.items() if day >= oldest}


def recent_feeds(feeds: Iterable[FeedRecord], now: float) -> list[FeedRecord]:
    """The last RECENT_LIMIT feeds of the last 7 days, newest first."""
    recent = [feed for feed in feeds if feed.at >= now - RECENT_SECONDS]
    recent.sort(key=lambda feed: feed.at, reverse=True)
    return recent[:RECENT_LIMIT]
