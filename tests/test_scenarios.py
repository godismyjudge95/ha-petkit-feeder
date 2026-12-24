"""Feeder scenarios, driven the way users drive them and checked the way users see them.

Input goes only through the card's websocket commands, the feeder's entities, the service
and time. Output is what people observe: the card's snapshots, the sensors, the phone and
persistent notifications, what the feeder was told to do, and what is left after a restart.
"""

from __future__ import annotations

import datetime as dt

from homeassistant.exceptions import HomeAssistantError
from homeassistant.util.unit_system import US_CUSTOMARY_SYSTEM
import pytest

from custom_components.petkit_feeder.const import CONF_NOTIFY_EVERY_FEED, DOMAIN

from .conftest import Rig, local

FRIDAY = dt.date(2026, 12, 25)
NEXT_MEAL = "sensor.petkit_mini_next_meal"
LAST_FED = "sensor.petkit_mini_last_fed"
FED_TODAY = "sensor.petkit_mini_fed_today"
SCHEDULE = "switch.petkit_mini_meal_schedule"


def shown_time(clock: str, day: dt.date | None = None) -> str:
    """A timestamp sensor's state for a local time."""
    return local(clock, day).astimezone(dt.UTC).isoformat()


# -- scheduled meals ---------------------------------------------------------------------


async def test_a_scheduled_meal_is_fed_and_confirmed(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00", scoops=2, label="Breakfast")
    assert await rig.status(meal_id) == "upcoming"
    assert rig.snapshot["next_meal"] == {
        "meal_id": meal_id,
        "at": local("08:00").timestamp(),
        "scoops": 2,
        "label": "Breakfast",
    }
    assert rig.snapshot["today"]["planned_scoops"] == 2

    await rig.wait_until("08:00")
    view = await rig.view()
    assert await rig.status(meal_id) == "feeding"
    assert view["feeding"]["scoops"] == 2
    assert view["feeding"]["source"] == "schedule"
    assert view["feeding"]["meal_id"] == meal_id
    assert view["feeding"]["ends_at"] == pytest.approx(local("08:00").timestamp() + 8.3)

    await rig.wait(10)
    meal = await rig.meal(meal_id)
    assert meal["status"] == "fed"
    assert rig.firmware.presses == [17]
    view = rig.snapshot
    assert view["feeding"] is None
    [feed] = view["recent"]
    assert feed["id"] == meal["feed_id"]
    assert feed | {"id": None} == {
        "id": None,
        "at": local("08:00").timestamp(),
        "scoops": 2,
        "grams": 20.0,
        "source": "schedule",
        "meal_id": meal_id,
        "label": "Breakfast",
        "result": "ok",
        "reason": None,
        "food_low": False,
    }
    assert view["today"] == {
        "date": "2026-12-24",
        "scoops": 2,
        "grams": 20.0,
        "planned_scoops": 2,
    }
    assert meal["next_at"] == local("08:00", FRIDAY).timestamp()
    assert view["next_meal"]["at"] == local("08:00", FRIDAY).timestamp()
    assert view["alerts"] == []
    # No note for a fed meal unless the option is on.
    assert rig.notified() == []


async def test_meals_follow_their_weekdays(rig: Rig) -> None:
    # Thursday is weekday 3.
    friday_only = await rig.add_meal("08:00", days=[4])
    assert await rig.status(friday_only) == "not_today"
    await rig.wait_until("08:05")
    assert rig.firmware.presses == []
    assert (await rig.meal(friday_only))["next_at"] == local("08:00", FRIDAY).timestamp()


async def test_no_confirmation_fails_alerts_and_is_not_tried_again(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00", label="Breakfast")
    rig.firmware.confirms = False
    await rig.wait_until("08:00")
    # 1.8 + 2 + 2.5 + 15 seconds without a rise of Total Fed Today.
    await rig.wait(20)
    assert await rig.status(meal_id) == "feeding"
    await rig.wait(2)
    meal = await rig.meal(meal_id)
    assert meal["status"] == "failed"
    [feed] = rig.snapshot["recent"]
    assert (feed["result"], feed["reason"], feed["id"]) == (
        "failed",
        "no_confirmation",
        meal["feed_id"],
    )
    assert rig.snapshot["today"]["scoops"] == 0
    [alert] = rig.snapshot["alerts"]
    assert alert["kind"] == "feed_failed"
    assert alert["dismissible"] is True
    message = (
        "The feeder did not confirm Breakfast (1 scoop, 10 g). "
        "Check the bowl before you feed again."
    )
    assert alert["message"] == message
    assert rig.notified() == [message]
    call = rig.phone[0].data
    assert call["title"] == "Pet feeder"
    assert call["data"]["tag"] == "petkit_feeder_feed_failed"
    assert call["data"]["clickAction"] == call["data"]["url"] == "/mobile-home/pet"
    assert call["data"]["channel"] == "Pet feeder"
    assert rig.persistent()["petkit_feeder_feed_failed"] == message

    await rig.wait(3600, step=60)
    assert rig.firmware.presses == [10]
    assert await rig.status(meal_id) == "failed"


async def test_an_offline_feeder_makes_the_meal_wait_until_it_is_back(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    rig.firmware.go_offline()
    await rig.wait_until("08:00")
    assert await rig.status(meal_id) == "waiting"
    assert rig.snapshot["feeder"]["online"] is False
    await rig.wait(14 * 60, step=60)
    assert await rig.status(meal_id) == "waiting"
    assert rig.firmware.presses == []

    rig.firmware.go_online()
    await rig.wait(10)
    assert await rig.status(meal_id) == "fed"
    assert rig.firmware.presses == [10]
    assert rig.snapshot["recent"][0]["at"] == pytest.approx(local("08:14").timestamp(), abs=5)


async def test_offline_for_the_whole_wait_misses_the_meal(rig: Rig) -> None:
    breakfast = await rig.add_meal("08:00", label="Breakfast")
    rig.firmware.go_offline()
    await rig.wait_until("08:15")
    assert await rig.status(breakfast) == "missed"
    [alert] = rig.snapshot["alerts"]
    assert alert["kind"] == "meal_missed"
    assert alert["message"] == "Your pet missed Breakfast today."
    assert rig.notified() == ["Your pet missed Breakfast today."]

    # Coming back later does not feed a missed meal.
    rig.firmware.go_online()
    await rig.wait(60)
    assert rig.firmware.presses == []
    assert (await rig.ok("history", days=1))["days"][0]["missed"] == 1


async def test_a_meal_due_during_a_running_feed_waits_for_it(rig: Rig) -> None:
    meal_id = await rig.add_meal("07:56", scoops=1)
    await rig.wait(50)
    await rig.ok("feed", scoops=5)
    # The extra feed takes 14.3 seconds; the meal comes due in the middle of it.
    await rig.wait(30)
    assert await rig.status(meal_id) == "fed"
    assert rig.firmware.presses == [33, 10]


async def test_two_meals_at_the_same_time_are_fed_one_after_the_other(rig: Rig) -> None:
    first = await rig.add_meal("08:00", scoops=1)
    second = await rig.add_meal("08:00", scoops=2)
    await rig.wait_until("08:01", step=5)
    assert {await rig.status(first), await rig.status(second)} == {"fed"}
    assert sorted(rig.firmware.presses) == [10, 17]


async def test_restart_feeds_a_meal_due_five_minutes_ago(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    assert await rig.hass.config_entries.async_unload(rig.entry.entry_id)
    rig.freezer.move_to(local("08:05"))
    assert await rig.hass.config_entries.async_setup(rig.entry.entry_id)
    await rig.wait(10)
    assert await rig.status(meal_id) == "fed"
    assert rig.firmware.presses == [10]
    assert rig.snapshot["alerts"] == []


async def test_restart_misses_meals_due_hours_ago_with_one_alert(rig: Rig) -> None:
    breakfast = await rig.add_meal("08:00", label="Breakfast")
    second = await rig.add_meal("09:00")
    later = await rig.add_meal("12:00", label="Lunch")
    assert await rig.hass.config_entries.async_unload(rig.entry.entry_id)
    rig.freezer.move_to(local("11:00"))
    assert await rig.hass.config_entries.async_setup(rig.entry.entry_id)
    await rig.wait(10)
    assert await rig.status(breakfast) == "missed"
    assert await rig.status(second) == "missed"
    assert await rig.status(later) == "upcoming"
    assert rig.firmware.presses == []
    message = "Your pet missed Breakfast and the 09:00 meal today."
    assert await rig.alert_kinds() == ["meal_missed"]
    assert rig.snapshot["alerts"][0]["message"] == message
    assert rig.notified() == [message]


async def test_restart_while_offline_lets_a_late_meal_wait(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    assert await rig.hass.config_entries.async_unload(rig.entry.entry_id)
    rig.firmware.go_offline()
    rig.freezer.move_to(local("08:05"))
    assert await rig.hass.config_entries.async_setup(rig.entry.entry_id)
    await rig.wait(5)
    assert await rig.status(meal_id) == "waiting"
    rig.firmware.go_online()
    await rig.wait(10)
    assert await rig.status(meal_id) == "fed"


async def test_a_meal_added_after_its_time_runs_from_its_next_day(rig: Rig) -> None:
    await rig.wait_until("09:00")
    meal_id = await rig.add_meal("08:00")
    meal = await rig.meal(meal_id)
    assert meal["status"] == "upcoming"
    assert meal["next_at"] == local("08:00", FRIDAY).timestamp()
    await rig.wait_until("12:00", step=600)
    assert await rig.status(meal_id) == "upcoming"
    assert rig.snapshot["alerts"] == []
    await rig.restart()
    assert await rig.status(meal_id) == "upcoming"
    assert rig.snapshot["alerts"] == []


async def test_a_meal_moved_later_after_it_was_fed_is_not_fed_again(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    await rig.wait_until("08:01", step=5)
    assert await rig.status(meal_id) == "fed"
    await rig.ok(
        "save_meal", meal_id=meal_id, time="10:00", scoops=1, days=list(range(7)), enabled=True
    )
    assert await rig.status(meal_id) == "fed"
    await rig.wait_until("10:05")
    assert rig.firmware.presses == [10]


async def test_skip_and_unskip(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    await rig.ok("skip_meal", meal_id=meal_id, skip=True)
    meal = await rig.meal(meal_id)
    assert meal["status"] == "skipped"
    assert meal["next_at"] == local("08:00", FRIDAY).timestamp()
    assert rig.snapshot["today"]["planned_scoops"] == 0
    assert await rig.error("skip_meal", meal_id=meal_id, skip=True) == "invalid"
    await rig.ok("skip_meal", meal_id=meal_id, skip=False)
    assert await rig.status(meal_id) == "upcoming"
    assert await rig.error("skip_meal", meal_id=meal_id, skip=False) == "invalid"

    await rig.ok("skip_meal", meal_id=meal_id, skip=True)
    await rig.wait_until("08:05")
    assert rig.firmware.presses == []
    assert await rig.status(meal_id) == "skipped"
    assert await rig.error("skip_meal", meal_id="nope", skip=True) == "not_found"


async def test_skip_a_waiting_meal(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    rig.firmware.go_offline()
    await rig.wait_until("08:01")
    assert await rig.status(meal_id) == "waiting"
    await rig.ok("skip_meal", meal_id=meal_id, skip=True)
    rig.firmware.go_online()
    await rig.wait_until("08:20")
    assert await rig.status(meal_id) == "skipped"
    assert rig.firmware.presses == []
    assert await rig.alert_kinds() == []


async def test_a_fed_meal_cannot_be_skipped(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    await rig.wait_until("08:01", step=5)
    assert await rig.error("skip_meal", meal_id=meal_id, skip=True) == "invalid"


async def test_a_paused_schedule_feeds_nothing(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    await rig.hass.services.async_call("switch", "turn_off", {"entity_id": SCHEDULE}, blocking=True)
    meal = await rig.meal(meal_id)
    assert rig.snapshot["schedule_enabled"] is False
    assert meal["status"] == "paused"
    assert meal["next_at"] is None
    assert rig.snapshot["next_meal"] is None
    assert rig.hass.states.get(SCHEDULE).state == "off"
    assert rig.hass.states.get(NEXT_MEAL).state == "unknown"
    await rig.wait_until("08:05")
    assert rig.firmware.presses == []
    # Running the schedule again after the meal's time does not feed it late.
    await rig.ok("set_schedule_enabled", enabled=True)
    await rig.wait(60)
    assert rig.firmware.presses == []
    assert rig.hass.states.get(SCHEDULE).state == "on"
    assert rig.hass.states.get(NEXT_MEAL).state == shown_time("08:00", FRIDAY)


async def test_a_switched_off_meal_is_not_fed(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00", enabled=False)
    meal = await rig.meal(meal_id)
    assert (meal["status"], meal["next_at"]) == ("off", None)
    await rig.wait_until("08:05")
    assert rig.firmware.presses == []


async def test_midnight_starts_a_new_day(rig: Rig) -> None:
    breakfast = await rig.add_meal("08:00", label="Breakfast")
    rig.firmware.go_offline()
    await rig.wait_until("08:16")
    assert await rig.alert_kinds() == ["meal_missed"]
    rig.firmware.go_online()
    await rig.wait_until("23:59", step=1800)
    await rig.wait(60)
    view = await rig.view()
    assert view["today"]["date"] == "2026-12-25"
    assert await rig.status(breakfast) == "upcoming"
    assert view["alerts"] == []
    assert "petkit_feeder_meal_missed" not in rig.persistent()
    await rig.wait_until("07:59", FRIDAY, step=1800)
    await rig.wait(120)
    assert await rig.status(breakfast) == "fed"
    totals = (await rig.ok("history", days=2))["days"]
    assert [(day["date"], day["scoops"], day["missed"]) for day in totals] == [
        ("2026-12-24", 0, 1),
        ("2026-12-25", 1, 0),
    ]


# -- extra feeds ---------------------------------------------------------------------------


async def test_a_card_feed_and_busy(rig: Rig) -> None:
    feed_id = (await rig.ok("feed", scoops=3))["feed_id"]
    view = await rig.view()
    assert view["feeding"]["feed_id"] == feed_id
    assert view["feeding"]["source"] == "card"
    assert await rig.error("feed", scoops=1) == "busy"
    with pytest.raises(HomeAssistantError, match="feeding now"):
        await rig.hass.services.async_call(DOMAIN, "feed", {"scoops": 1}, blocking=True)
    await rig.wait(12)
    view = await rig.view()
    assert view["feeding"] is None
    assert [(feed["id"], feed["source"], feed["scoops"]) for feed in view["recent"]] == [
        (feed_id, "card", 3)
    ]
    assert rig.firmware.presses == [23]


async def test_the_feed_service(rig: Rig) -> None:
    await rig.hass.services.async_call(DOMAIN, "feed", {"scoops": 2}, blocking=True)
    await rig.wait(10)
    [feed] = (await rig.view())["recent"]
    assert (feed["source"], feed["scoops"], feed["result"]) == ("service", 2, "ok")
    with pytest.raises(Exception, match="value must be at most 5"):
        await rig.hass.services.async_call(DOMAIN, "feed", {"scoops": 6}, blocking=True)


async def test_feeds_are_refused_while_offline(rig: Rig) -> None:
    rig.firmware.go_offline()
    assert await rig.error("feed", scoops=1) == "offline"
    with pytest.raises(HomeAssistantError, match="offline"):
        await rig.hass.services.async_call(DOMAIN, "feed", {"scoops": 1}, blocking=True)


async def test_a_feed_while_the_food_is_low_is_marked(rig: Rig) -> None:
    rig.firmware.set_food_low(True)
    await rig.ok("feed", scoops=1)
    await rig.wait(10)
    assert (await rig.view())["recent"][0]["food_low"] is True


async def test_a_feed_from_the_feeders_button_is_saved(rig: Rig) -> None:
    rig.firmware.press_feeder_button(scoops=1)
    await rig.wait(10)
    [feed] = (await rig.view())["recent"]
    assert (feed["source"], feed["scoops"], feed["grams"], feed["meal_id"]) == (
        "feeder_button",
        1,
        10.0,
        None,
    )
    assert rig.snapshot["today"]["scoops"] == 1


async def test_a_feed_from_the_device_page_is_saved_as_other(rig: Rig) -> None:
    rig.firmware.feed_from_device_page(scoops=4)
    await rig.wait(25)
    [feed] = (await rig.view())["recent"]
    assert (feed["source"], feed["scoops"]) == ("other", 4)


async def test_a_drop_of_total_fed_today_is_not_a_feed(rig: Rig) -> None:
    rig.firmware.press_feeder_button(scoops=2)
    await rig.wait(30)
    rig.firmware.reset_total()
    await rig.wait(5)
    rig.firmware.go_offline()
    rig.firmware.go_online()
    await rig.wait(5)
    assert len((await rig.view())["recent"]) == 1


# -- alerts --------------------------------------------------------------------------------


async def test_food_low_alerts_after_a_minute_reminds_and_clears(rig: Rig) -> None:
    rig.firmware.set_food_low(True)
    await rig.wait(59)
    assert await rig.alert_kinds() == []
    assert rig.snapshot["feeder"]["food_low"] is True
    assert rig.snapshot["feeder"]["food_low_since"] == pytest.approx(local("07:55").timestamp())
    await rig.wait(1)
    [alert] = (await rig.view())["alerts"]
    assert (alert["kind"], alert["dismissible"]) == ("food_low", False)
    assert alert["message"] == "The food is running low. Fill the feeder."
    assert rig.notified() == [alert["message"]]
    assert rig.phone[0].data["data"]["tag"] == "petkit_feeder_food_low"
    assert "petkit_feeder_food_low" in rig.persistent()
    assert await rig.error("dismiss_alert", alert_id=alert["id"]) == "invalid"

    # 09:00 is a reminder time.
    await rig.wait_until("09:00")
    assert rig.notified() == [alert["message"]] * 2

    rig.firmware.set_food_low(False)
    await rig.wait(59)
    assert await rig.alert_kinds() == ["food_low"]
    await rig.wait(1)
    assert await rig.alert_kinds() == []
    assert rig.notified()[-1] == "clear_notification"
    assert rig.phone[-1].data["data"] == {"tag": "petkit_feeder_food_low"}
    assert "petkit_feeder_food_low" not in rig.persistent()
    # No reminder once the food is filled.
    await rig.wait_until("12:00", step=600)
    assert rig.notified().count(alert["message"]) == 2


async def test_a_short_food_low_blip_is_not_an_alert(rig: Rig) -> None:
    rig.firmware.set_food_low(True)
    await rig.wait(30)
    rig.firmware.set_food_low(False)
    await rig.wait(30)
    rig.firmware.set_food_low(True)
    await rig.wait(59)
    assert await rig.alert_kinds() == []
    await rig.wait(1)
    assert await rig.alert_kinds() == ["food_low"]


async def test_the_pet_name_goes_into_the_alerts(rig: Rig) -> None:
    await rig.ok("set_settings", pet_name="Mochi")
    rig.firmware.set_food_low(True)
    await rig.wait(60)
    assert rig.notified() == ["Mochi's food is running low. Fill the feeder."]
    assert rig.phone[0].data["title"] == "Mochi's feeder"


async def test_feeder_offline_alerts_after_half_an_hour_and_clears(rig: Rig) -> None:
    rig.firmware.go_offline()
    await rig.wait(29 * 60, step=60)
    assert await rig.alert_kinds() == []
    await rig.wait(60)
    [alert] = (await rig.view())["alerts"]
    assert (alert["kind"], alert["dismissible"]) == ("feeder_offline", False)
    assert rig.notified() == [alert["message"]]
    assert "petkit_feeder_feeder_offline" in rig.persistent()
    rig.firmware.go_online()
    await rig.wait(1)
    assert await rig.alert_kinds() == []
    assert "petkit_feeder_feeder_offline" not in rig.persistent()


async def test_a_short_outage_is_not_an_alert(rig: Rig) -> None:
    rig.firmware.go_offline()
    await rig.wait(20 * 60, step=60)
    rig.firmware.go_online()
    await rig.wait(1)
    rig.firmware.go_offline()
    await rig.wait(20 * 60, step=60)
    assert await rig.alert_kinds() == []


async def test_dismiss_alerts(rig: Rig) -> None:
    rig.firmware.confirms = False
    await rig.ok("feed", scoops=1)
    await rig.wait(25)
    rig.firmware.confirms = True
    rig.firmware.set_food_low(True)
    await rig.wait(60)
    assert await rig.alert_kinds() == ["food_low", "feed_failed"]
    failed = rig.snapshot["alerts"][1]
    assert failed["message"].startswith("The feeder did not confirm the extra feed (1 scoop")
    await rig.ok("dismiss_alert", alert_id=failed["id"])
    assert await rig.alert_kinds() == ["food_low"]
    assert "petkit_feeder_feed_failed" not in rig.persistent()
    assert await rig.error("dismiss_alert", alert_id=failed["id"]) == "not_found"
    # Without an id: every dismissible alert; food_low stays.
    await rig.ok("dismiss_alert")
    assert await rig.alert_kinds() == ["food_low"]


async def test_alerts_without_a_persistent_notification(hass, rig: Rig) -> None:
    hass.config_entries.async_update_entry(
        rig.entry, options={**rig.entry.options, "persistent_notification": False}
    )
    await rig.settle()
    rig.firmware.set_food_low(True)
    await rig.wait(60)
    assert await rig.alert_kinds() == ["food_low"]
    assert rig.persistent() == {}


async def test_a_note_for_every_scheduled_meal_in_ounces(hass, rig: Rig) -> None:
    hass.config.units = US_CUSTOMARY_SYSTEM
    hass.config_entries.async_update_entry(
        rig.entry, options={**rig.entry.options, CONF_NOTIFY_EVERY_FEED: True}
    )
    await rig.settle()
    await rig.add_meal("08:00", scoops=1, label="Breakfast")
    await rig.add_meal("09:00", scoops=2)
    await rig.wait_until("09:01", step=5)
    assert rig.notified() == [
        "Fed Breakfast: 1 scoop, 0.4 oz",
        "Fed the 09:00 meal: 2 scoops, 0.7 oz",
    ]
    assert rig.phone[0].data["data"]["tag"] == "petkit_feeder_fed"
    assert rig.persistent() == {}
    assert (await rig.view())["settings"]["mass_unit"] == "oz"
    # Extra feeds get no note.
    await rig.ok("feed", scoops=1)
    await rig.wait(10)
    assert len(rig.notified()) == 2


# -- sensors and storage ---------------------------------------------------------------------


async def test_sensors(hass, rig: Rig) -> None:
    assert hass.states.get(NEXT_MEAL).state == "unknown"
    assert hass.states.get(LAST_FED).state == "unknown"
    fed_today = hass.states.get(FED_TODAY)
    assert float(fed_today.state) == 0
    assert fed_today.attributes["unit_of_measurement"] == "g"
    assert fed_today.attributes["state_class"] == "total_increasing"
    assert fed_today.attributes["device_class"] == "weight"

    await rig.add_meal("08:00", scoops=2)
    assert hass.states.get(NEXT_MEAL).state == shown_time("08:00")
    await rig.wait_until("08:01", step=5)
    assert hass.states.get(LAST_FED).state == shown_time("08:00")
    assert float(hass.states.get(FED_TODAY).state) == 20
    assert hass.states.get(NEXT_MEAL).state == shown_time("08:00", FRIDAY)
    rig.firmware.press_feeder_button(scoops=1)
    await rig.wait(10)
    assert float(hass.states.get(FED_TODAY).state) == 30


async def test_the_entities_join_the_esphome_device(hass, rig: Rig) -> None:
    from homeassistant.helpers import entity_registry as er

    registry = er.async_get(hass)
    device_id = rig.hub.device.id
    for entity_id in (NEXT_MEAL, LAST_FED, FED_TODAY, SCHEDULE):
        assert registry.async_get(entity_id).device_id == device_id


async def test_everything_survives_a_restart(rig: Rig) -> None:
    await rig.ok("set_settings", pet_name="Mochi", grams_per_scoop=12.5)
    breakfast = await rig.add_meal("08:00", scoops=2, label="Breakfast")
    lunch = await rig.add_meal("12:00", days=[3, 4])
    await rig.ok("skip_meal", meal_id=lunch, skip=True)
    await rig.ok("set_schedule_enabled", enabled=True)
    await rig.wait_until("08:01", step=5)
    rig.firmware.confirms = False
    await rig.ok("feed", scoops=1)
    await rig.wait(25)
    before = await rig.view()

    await rig.restart()
    after = await rig.view()
    for key in ("settings", "meals", "recent", "alerts", "today", "next_meal", "schedule_enabled"):
        assert after[key] == before[key], key
    assert after["settings"]["pet_name"] == "Mochi"
    assert after["recent"][1]["grams"] == 25.0
    assert await rig.status(breakfast) == "fed"
    assert await rig.status(lunch) == "skipped"
    assert rig.saved()["pet_name"] == "Mochi"


async def test_a_renamed_feeder_entity_reloads_and_keeps_working(hass, rig: Rig) -> None:
    from homeassistant.helpers import entity_registry as er

    registry = er.async_get(hass)
    old = rig.firmware.roles
    registry.async_update_entity(old[next(iter(old))], new_entity_id="button.cat_feed")
    rig.firmware.roles = {**old, next(iter(old)): "button.cat_feed"}
    hass.states.async_remove("button.petkit_mini_feed_now")
    rig.firmware.go_online()
    await rig.settle()
    await rig.wait(1)
    assert rig.hub.feeder.online
    await rig.ok("feed", scoops=1)
    await rig.wait(10)
    assert rig.firmware.presses == [10]
