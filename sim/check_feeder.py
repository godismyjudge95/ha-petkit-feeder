"""Check the fake feeder with the same API client that Home Assistant uses (aioesphomeapi).

It starts its own fake feeder (with a throwaway state file), unless `--external`
says that one already runs on 127.0.0.1:6053 with its control API on :8135.

    .venv/bin/python sim/check_feeder.py
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Callable
import contextlib
import logging
from pathlib import Path
import sys
import tempfile
import time
from typing import Any

from aioesphomeapi import APIClient, APIConnectionError, EntityState
import aiohttp

sys.path.insert(0, str(Path(__file__).resolve().parent))

import feeder as fake

CONTROL = f"http://127.0.0.1:{fake.CONTROL_PORT}"


class Failure(Exception):
    pass


def check(condition: bool, what: str) -> None:
    if not condition:
        raise Failure(what)
    print(f"  ok  {what}")


class States:
    """The states the client received, by entity name, with a history."""

    def __init__(self, names: dict[int, str]) -> None:
        self.names = names
        self.now: dict[str, Any] = {}
        self.history: list[tuple[float, str, Any]] = []
        self._changed = asyncio.Event()

    def __call__(self, state: EntityState) -> None:
        name = self.names[state.key]
        value = None if getattr(state, "missing_state", False) else state.state
        self.now[name] = value
        self.history.append((time.monotonic(), name, value))
        self._changed.set()

    async def wait(self, test: Callable[[], bool], timeout: float, what: str) -> None:
        deadline = time.monotonic() + timeout
        while not test():
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise Failure(f"timed out after {timeout:.0f} s: {what}")
            self._changed.clear()
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._changed.wait(), remaining)
        print(f"  ok  {what}")

    def seen(self, name: str, value: Any, since: float) -> bool:
        return any(t >= since and n == name and v == value for t, n, v in self.history)


async def control(http: aiohttp.ClientSession, path: str, body: dict[str, Any] | None = None):
    if body is None and path == "/state":
        async with http.get(CONTROL + path) as response:
            return await response.json()
    async with http.post(CONTROL + path, json=body or {}) as response:
        response.raise_for_status()
        return await response.json()


def feed_seconds(scoops: int) -> float:
    return fake.DOOR_OPEN_DELAY_S + fake.SCOOP_S * scoops + fake.SETTLE_S


async def run_checks(http: aiohttp.ClientSession) -> None:
    await control(http, "/feeder", {"online": True, "hopper_g": 1000, "grams_per_scoop": 8})
    client = APIClient("127.0.0.1", fake.API_PORT, None, client_info="check_feeder")
    await client.connect(login=True)
    try:
        print("Device and entities")
        info, entities, _ = await client.device_info_and_list_entities()
        check(info.name == fake.NAME and info.friendly_name == fake.FRIENDLY_NAME, "device name")
        check(info.mac_address == fake.MAC, "MAC address")
        got = {(type(e).__name__, e.name, e.object_id, e.key) for e in entities}
        want_names = {e.name for e in fake.ENTITIES}
        check({e.name for e in entities} == want_names, f"{len(want_names)} entities by name")
        check(
            all(e.key == fake.fnv1_hash(e.object_id) for e in entities),
            "keys are the FNV-1 hash of the object id",
        )
        check(len({k for *_, k in got}) == len(got), "keys are unique")
        by_name = {e.name: e for e in entities}
        check(by_name["Total Fed Today"].unit_of_measurement == "g", "Total Fed Today in g")
        check(
            by_name["Manual Feed Button Enabled"].entity_category.name == "CONFIG",
            "the button switch is a config entity",
        )
        check(by_name["Food Low"].device_class == "problem", "Food Low is a problem sensor")

        print("States")
        states = States({e.key: e.name for e in entities})
        client.subscribe_states(states)
        await states.wait(
            lambda: states.now.get("Total Fed Today") is not None, 10, "Total Fed Today has a state"
        )
        await states.wait(
            lambda: states.now.get("Door Activity") is False, 10, "the door is closed"
        )
        start_total = states.now["Total Fed Today"]

        print("Feed Now from the API")
        client.number_command(by_name["Portion Size"].key, 17)
        await states.wait(lambda: states.now.get("Portion Size") == 17, 5, "portion set to 17")
        since = time.monotonic()
        client.button_command(by_name["Feed Now"].key)
        await states.wait(
            lambda: states.seen("Door Activity", True, since), 7, "the door reports open"
        )
        await states.wait(
            lambda: states.now.get("Total Fed Today") == start_total + 17,
            feed_seconds(2) + 2,
            "Total Fed Today goes up by 17 at the end of the feed",
        )
        check(states.now.get("Last Feed Amount") == 17, "Last Feed Amount is 17")
        await states.wait(lambda: states.now.get("Door Activity") is False, 7, "the door closes")
        state = await control(http, "/state")
        check(state["feeds"][-1]["dispensed_g"] == 16, "two scoops of 8 g left the hopper")

        print("The button on the feeder")
        client.number_command(by_name["Portion Size"].key, 10)
        await states.wait(lambda: states.now.get("Portion Size") == 10, 5, "portion set to 10")
        client.switch_command(by_name["Manual Feed Button Enabled"].key, False)
        await states.wait(
            lambda: states.now.get("Manual Feed Button Enabled") is False, 5, "button disabled"
        )
        feeds = len(state["feeds"])
        since = time.monotonic()
        await control(http, "/button", {"hold_s": 0.3})
        await states.wait(
            lambda: states.seen("Manual Feed Button", True, since)
            and states.now.get("Manual Feed Button") is False,
            3,
            "Manual Feed Button goes on and off",
        )
        state = await control(http, "/state")
        check(
            len(state["feeds"]) == feeds and not state["firmware"]["feeding"],
            "a disabled button does not feed",
        )
        client.switch_command(by_name["Manual Feed Button Enabled"].key, True)
        await states.wait(
            lambda: states.now.get("Manual Feed Button Enabled") is True, 5, "button enabled"
        )
        total = states.now["Total Fed Today"]
        await control(http, "/button", {"hold_s": 0.3})
        await states.wait(
            lambda: states.now.get("Total Fed Today") == total + 10,
            feed_seconds(1) + 2,
            "the button feeds the portion",
        )
        state = await control(http, "/state")
        check(state["feeds"][-1]["source"] == "button", "the feed came from the button")

        print("An empty hopper")
        await control(http, "/feeder", {"hopper_g": 20})
        await states.wait(lambda: states.now.get("Food Low") is True, 7, "Food Low goes on")
        total = states.now["Total Fed Today"]
        client.button_command(by_name["Feed Now"].key)
        await states.wait(
            lambda: states.now.get("Total Fed Today") == total + 10,
            feed_seconds(1) + 2,
            "the firmware counts the feed",
        )
        state = await control(http, "/state")
        check(
            state["feeds"][-1]["dispensed_g"] == 0 and state["hardware"]["hopper_g"] == 20,
            "the M0 did not dispense",
        )
        await control(http, "/refill")
        await states.wait(lambda: states.now.get("Food Low") is False, 7, "Food Low goes off")

        print("Offline")
        await control(http, "/feeder", {"online": False})
        await asyncio.sleep(0.5)
        connection = client._connection
        check(connection is None or not connection.is_connected, "the client is dropped")
    finally:
        await client.disconnect(force=True)

    refused = False
    try:
        probe = APIClient("127.0.0.1", fake.API_PORT, None, client_info="check_feeder")
        await asyncio.wait_for(probe.connect(login=True), 5)
        await probe.disconnect()
    except (APIConnectionError, OSError):
        refused = True
    check(refused, "an offline feeder refuses connections")
    await control(http, "/feeder", {"online": True})
    client = APIClient("127.0.0.1", fake.API_PORT, None, client_info="check_feeder")
    await client.connect(login=True)
    check((await client.device_info()).name == fake.NAME, "back online, it accepts connections")
    await client.disconnect()


async def main(external: bool) -> int:
    async with contextlib.AsyncExitStack() as stack:
        if not external:
            folder = Path(stack.enter_context(tempfile.TemporaryDirectory()))
            await stack.enter_async_context(fake.running(state_file=folder / "state.json"))
        http = await stack.enter_async_context(aiohttp.ClientSession())
        try:
            await run_checks(http)
        except Failure as err:
            print(f"FAIL {err}")
            return 1
    print("All feeder checks passed")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--external", action="store_true", help="use a feeder that already runs")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    # The offline check drops connections on purpose.
    logging.getLogger("aioesphomeapi").setLevel(logging.ERROR)
    sys.exit(asyncio.run(main(args.external)))
