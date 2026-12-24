"""The card's websocket commands: answers, error codes, history and the feed log."""

from __future__ import annotations

import pytest

from .conftest import Rig, local

EVERY_DAY = list(range(7))


async def test_the_first_snapshot(rig: Rig) -> None:
    view = await rig.view()
    assert view["feeder"] == {
        "name": "Petkit Mini",
        "online": True,
        "food_low": False,
        "food_low_since": None,
        "door_open": False,
        "power": "ac",
        "battery_v": 5.9,
        "wifi_dbm": -61.0,
        "button_enabled": True,
    }
    assert view["settings"] == {
        "pet_name": "",
        "grams_per_scoop": 10.0,
        "mass_unit": "g",
        "max_scoops": 5,
        "dashboard_path": "/mobile-home/pet",
    }
    assert view["schedule_enabled"] is True
    assert view["meals"] == []
    assert view["next_meal"] is None
    assert view["feeding"] is None
    assert view["today"] == {"date": "2026-12-24", "scoops": 0, "grams": 0, "planned_scoops": 0}
    assert view["recent"] == []
    assert view["alerts"] == []


async def test_the_feeder_view_follows_its_entities(rig: Rig) -> None:
    hass = rig.hass
    hass.states.async_set("binary_sensor.petkit_mini_ac_adapter_connected", "off")
    hass.states.async_set("binary_sensor.petkit_mini_door_activity", "on")
    feeder = (await rig.view())["feeder"]
    assert (feeder["power"], feeder["door_open"]) == ("battery", True)
    rig.firmware.go_offline()
    feeder = (await rig.view())["feeder"]
    assert feeder["online"] is False
    assert feeder["power"] is feeder["battery_v"] is feeder["food_low"] is None


async def test_save_meal_adds_and_changes_meals_in_time_order(rig: Rig) -> None:
    dinner = await rig.add_meal("18:30", scoops=2, days=[4, 0, 0], label="  Dinner ")
    breakfast = await rig.add_meal("07:00")
    meals = (await rig.view())["meals"]
    assert [meal["id"] for meal in meals] == [breakfast, dinner]
    assert meals[1] | {"status": None, "due_at": None, "next_at": None} == {
        "id": dinner,
        "time": "18:30",
        "scoops": 2,
        "days": [0, 4],
        "enabled": True,
        "label": "Dinner",
        "status": None,
        "feed_id": None,
        "due_at": None,
        "next_at": None,
    }
    assert meals[1]["due_at"] == local("18:30").timestamp()
    await rig.ok(
        "save_meal", meal_id=dinner, time="06:00", scoops=5, days=[3], enabled=False, label=""
    )
    meals = (await rig.view())["meals"]
    assert [meal["id"] for meal in meals] == [dinner, breakfast]
    assert (meals[0]["time"], meals[0]["scoops"], meals[0]["enabled"]) == ("06:00", 5, False)


@pytest.mark.parametrize(
    "fields",
    [
        {"time": "8:00"},
        {"time": "24:00"},
        {"time": 800},
        {"scoops": 0},
        {"scoops": 6},
        {"scoops": "2"},
        {"days": []},
        {"days": [7]},
        {"enabled": "yes"},
        {"label": "x" * 41},
    ],
)
async def test_save_meal_rejects_bad_values(rig: Rig, fields: dict) -> None:
    meal = {"time": "08:00", "scoops": 1, "days": EVERY_DAY, "enabled": True, **fields}
    assert await rig.error("save_meal", **meal) == "invalid"
    assert (await rig.view())["meals"] == []


async def test_save_meal_needs_all_fields(rig: Rig) -> None:
    reply = await rig.call("save_meal", time="08:00", scoops=1, enabled=True)
    assert reply["success"] is False


async def test_twelve_meals_at_most(rig: Rig) -> None:
    for hour in range(12):
        await rig.add_meal(f"{hour + 8:02d}:00")
    assert (
        await rig.error("save_meal", time="23:00", scoops=1, days=EVERY_DAY, enabled=True)
        == "invalid"
    )
    assert len((await rig.view())["meals"]) == 12


async def test_unknown_meals(rig: Rig) -> None:
    meal = {"time": "08:00", "scoops": 1, "days": EVERY_DAY, "enabled": True}
    assert await rig.error("save_meal", meal_id="nope", **meal) == "not_found"
    assert await rig.error("delete_meal", meal_id="nope") == "not_found"


async def test_delete_meal(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00")
    await rig.ok("delete_meal", meal_id=meal_id)
    assert (await rig.view())["meals"] == []
    await rig.wait_until("08:05")
    assert rig.firmware.presses == []


async def test_feed_rejects_bad_scoops(rig: Rig) -> None:
    for scoops in (0, 6, 1.5, "1"):
        assert await rig.error("feed", scoops=scoops) == "invalid"


async def test_set_settings(rig: Rig) -> None:
    await rig.ok("set_settings", pet_name=" Mochi ")
    await rig.ok("set_settings", grams_per_scoop=7.5)
    settings = (await rig.view())["settings"]
    assert (settings["pet_name"], settings["grams_per_scoop"]) == ("Mochi", 7.5)
    for bad in ({"grams_per_scoop": 0.4}, {"grams_per_scoop": 101}, {"pet_name": "x" * 41}):
        assert await rig.error("set_settings", **bad) == "invalid"
    # The amount per scoop at feed time sets the grams of a feed.
    await rig.ok("feed", scoops=2)
    await rig.wait(10)
    assert (await rig.view())["recent"][0]["grams"] == 15.0


async def test_set_button_enabled(rig: Rig) -> None:
    await rig.ok("set_button_enabled", enabled=False)
    assert rig.firmware.button_enabled is False
    assert (await rig.view())["feeder"]["button_enabled"] is False
    await rig.ok("set_button_enabled", enabled=True)
    assert (await rig.view())["feeder"]["button_enabled"] is True


async def test_dismiss_an_unknown_alert(rig: Rig) -> None:
    assert await rig.error("dismiss_alert", alert_id="nope") == "not_found"
    await rig.ok("dismiss_alert")


async def test_history_and_feeds(rig: Rig) -> None:
    breakfast = await rig.add_meal("08:00", scoops=2, label="Breakfast")
    await rig.wait_until("08:01", step=5)
    rig.firmware.press_feeder_button(scoops=1)
    await rig.wait(10)
    rig.firmware.confirms = False
    await rig.ok("feed", scoops=3)
    await rig.wait(30)

    days = (await rig.ok("history", days=3))["days"]
    assert [day["date"] for day in days] == ["2026-12-22", "2026-12-23", "2026-12-24"]
    assert days[-1] == {
        "date": "2026-12-24",
        "scoops": 3,
        "grams": 30.0,
        "scheduled_scoops": 2,
        "extra_scoops": 1,
        "failed": 1,
        "missed": 0,
    }
    assert days[0]["scoops"] == 0

    feeds = (await rig.ok("feeds", date="2026-12-24"))["feeds"]
    assert [(feed["source"], feed["result"]) for feed in feeds] == [
        ("schedule", "ok"),
        ("feeder_button", "ok"),
        ("card", "failed"),
    ]
    assert feeds[0]["meal_id"] == breakfast
    assert feeds[0]["label"] == "Breakfast"
    assert (await rig.ok("feeds", date="2026-12-23"))["feeds"] == []

    for days in (0, 91):
        assert await rig.error("history", days=days) == "invalid"
    assert await rig.error("feeds", date="24.12.2026") == "invalid"


async def test_old_feeds_are_dropped_after_ninety_days(rig: Rig) -> None:
    await rig.ok("feed", scoops=1)
    await rig.wait(10)
    rig.freezer.tick(90 * 24 * 3600)
    await rig.wait(2)
    assert (await rig.ok("history", days=90))["days"][0]["scoops"] == 0
    assert rig.hub.feeds == []
    assert rig.saved()["feeds"] == []


async def test_commands_before_setup(hass, hass_ws_client) -> None:
    from homeassistant.setup import async_setup_component

    assert await async_setup_component(hass, "petkit_feeder", {})
    client = await hass_ws_client(hass)
    for command in (
        {"type": "petkit_feeder/subscribe"},
        {"type": "petkit_feeder/feed", "scoops": 1},
    ):
        await client.send_json_auto_id(command)
        reply = await client.receive_json()
        assert reply["error"]["code"] == "not_found"
