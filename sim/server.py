"""Run the simulator: the fake feeder and a real Home Assistant with Petkit Feeder.

Run:   .venv/bin/python sim/server.py              (keeps sim/.ha and sim/.feeder between runs)
       .venv/bin/python sim/server.py --fresh      (a new Home Assistant and a new feeder)
       .venv/bin/python sim/server.py --fresh --scene showcase
Open:  http://127.0.0.1:8136/mobile-home/pet        (user sim, password sim-password)
       http://127.0.0.1:8135/                       (the feeder's control page)
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import logging
import signal
import time

import feeder as fake
from ha import DASHBOARD, PASSWORD, USERNAME, VIEW, SimHomeAssistant
from scenes import SCENES


async def run(args: argparse.Namespace) -> None:
    # A plain SIGTERM would leave Home Assistant running.
    task = asyncio.current_task()
    assert task
    asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, task.cancel)
    ha = SimHomeAssistant()
    ha.prepare(fresh=args.fresh, unit_system="metric" if args.unit == "g" else "us_customary")
    async with fake.running(fresh=args.fresh) as sim:
        if args.scene:
            data, feeder = SCENES[args.scene](time.time())
            ha.write_store(data)
            sim.feeder.control(feeder)
        try:
            await ha.start()
            await ha.sign_in()
            await ha.setup(sim.api.port)
            print(
                f"\nHome Assistant: {ha.url}/{DASHBOARD}/{VIEW}"
                f"  (user {USERNAME}, password {PASSWORD})"
            )
            print(f"Feeder control: http://127.0.0.1:{fake.CONTROL_PORT}/")
            print(f"Logs: {ha.log_path}\nCtrl-C stops both.\n", flush=True)
            await asyncio.Event().wait()
        finally:
            await ha.stop()


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--fresh", action="store_true", help="start from an empty Home Assistant and feeder"
    )
    parser.add_argument(
        "--scene", choices=sorted(SCENES), help="write these meals and feeds before the start"
    )
    parser.add_argument(
        "--unit", choices=["oz", "g"], default="oz", help="Home Assistant's unit system"
    )
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    with contextlib.suppress(KeyboardInterrupt, asyncio.CancelledError):
        asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
