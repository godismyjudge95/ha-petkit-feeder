"""Feeder scenarios, driven the way users drive them and checked the way users see them.

Input goes only through the card's websocket commands, the feeder's entities, the service
and time. Output is what people observe: the card's snapshots, the sensors, the phone and
persistent notifications, what the feeder was told to do, and what is left after a restart.
"""

from __future__ import annotations

from .conftest import Rig


async def test_a_scheduled_meal_is_fed_and_confirmed(rig: Rig) -> None:
    meal_id = await rig.add_meal("08:00", scoops=2, label="Breakfast")
    assert await rig.status(meal_id) == "upcoming"
    await rig.wait_until("08:00")
    assert await rig.status(meal_id) == "feeding"
    await rig.wait(10)
    assert await rig.status(meal_id) == "fed"
    assert rig.firmware.presses == [17]
