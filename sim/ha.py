"""A real Home Assistant for the simulator, from this repository's `.venv`.

`SimHomeAssistant` writes a small configuration to `sim/.ha/`, links Petkit Feeder
and the simulator phone into it, and runs `hass` as a child process on port 8136. It
onboards the user `sim` and adds Home Assistant's own ESPHome integration for the
fake feeder (`feeder.py`) through its config flow, as a user does. `setup` then adds
Petkit Feeder through its config flow (it picks the ESPHome device), sets its options
(alerts to the simulator phone, a persistent notification, reminder times), and makes
the "Pet" dashboard at /mobile-home/pet with the card as a panel view, the path that
the alerts open.

    .venv/bin/python sim/ha.py --check

starts the fake feeder and a new Home Assistant, adds the feeder, and checks that its
entities come with live states and that `button.press` on Feed Now raises Total Fed
Today in Home Assistant.
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Callable
import contextlib
import json
import logging
import os
from pathlib import Path
import shutil
import signal
import sys
import time
from typing import Any

import aiohttp

LOG = logging.getLogger("sim.ha")
SIM = Path(__file__).resolve().parent
ROOT = SIM.parent
VENV_HASS = ROOT / ".venv" / "bin" / "hass"
VENV_PYTHON = ROOT / ".venv" / "bin" / "python"
CONFIG_DIR = SIM / ".ha"
# `hass`, but the process ends with os._exit once Home Assistant has stopped and saved.
# On Python 3.14 the interpreter's own clean-up after Home Assistant segfaults
# (in finalize_modules), and macOS then shows a crash report for each stop.
RUN_HASS = (
    "import os, sys; from homeassistant.__main__ import main; code = main(); "
    "sys.stdout.flush(); sys.stderr.flush(); os._exit(code)"
)

PORT = 8136
USERNAME = "sim"
PASSWORD = "sim-password"
CUSTOM_COMPONENTS = {
    "petkit_feeder": ROOT / "custom_components" / "petkit_feeder",
    "sim_phone": SIM / "sim_phone",
}
DASHBOARD = "mobile-home"
VIEW = "pet"
PHONE_SERVICE = "mobile_app_sim_phone"
REMINDER_TIMES = ["08:30", "18:30"]
STORE_KEY = "petkit_feeder.data"

CONFIGURATION = """\
homeassistant:
  name: Petkit Feeder simulator
  unit_system: {unit_system}
  time_zone: America/Chicago
  latitude: 41.88
  longitude: -87.63
  elevation: 180
  currency: USD
  country: US
  language: en
frontend:
config:
sim_phone:
logger:
  default: warning
  logs:
    custom_components.petkit_feeder: debug
    homeassistant.components.esphome: info
    # Core integrations whose Python packages the test venv does not have.
    homeassistant.setup: critical
    homeassistant.loader: error
"""

# What the ESPHome integration makes of the fake feeder: device `petkit-mini`,
# friendly name "Petkit Mini".
FEEDER_ENTITIES = (
    "button.petkit_mini_feed_now",
    "number.petkit_mini_portion_size",
    "sensor.petkit_mini_total_fed_today",
    "sensor.petkit_mini_last_feed_amount",
    "sensor.petkit_mini_battery_voltage",
    "binary_sensor.petkit_mini_food_low",
    "binary_sensor.petkit_mini_door_activity",
    "binary_sensor.petkit_mini_ac_adapter_connected",
    "binary_sensor.petkit_mini_manual_feed_button",
    "switch.petkit_mini_manual_feed_button_enabled",
)
# Entities whose state is `unknown` until something happens (a press, a feed).
UNKNOWN_UNTIL_USED = {"button.petkit_mini_feed_now", "sensor.petkit_mini_last_feed_amount"}


class HomeAssistantError(Exception):
    """Home Assistant answered with an error."""


class SimHomeAssistant:
    """One Home Assistant process with its configuration directory."""

    def __init__(self, config_dir: Path = CONFIG_DIR, port: int = PORT) -> None:
        self.config_dir = config_dir
        self.port = port
        self.url = f"http://127.0.0.1:{port}"
        # The frontend uses its own origin as the OAuth client id.
        self.client_id = f"{self.url}/"
        self.tokens: dict[str, Any] = {}
        self._process: asyncio.subprocess.Process | None = None
        self._http: aiohttp.ClientSession | None = None

    # -- files ---------------------------------------------------------------------

    def prepare(self, fresh: bool, unit_system: str = "us_customary") -> None:
        """Write the configuration. `fresh` starts from an empty Home Assistant."""
        if fresh and self.config_dir.exists():
            shutil.rmtree(self.config_dir)
        components = self.config_dir / "custom_components"
        components.mkdir(parents=True, exist_ok=True)
        for name, source in CUSTOM_COMPONENTS.items():
            link = components / name
            if not link.is_symlink():
                link.symlink_to(source)
        (self.config_dir / "configuration.yaml").write_text(
            CONFIGURATION.format(unit_system=unit_system)
        )
        self._write_http_store()

    def _write_http_store(self) -> None:
        """The port and address, where Home Assistant keeps them since 2026.10.

        `http:` in YAML would be moved here at the first start, and the frontend
        would then ask to confirm the new server settings.
        """
        config = {
            "server_port": self.port,
            "server_host": ["127.0.0.1"],
            "cors_allowed_origins": ["https://cast.home-assistant.io"],
            "login_attempts_threshold": -1,
            "ip_ban_enabled": True,
            "ssl_profile": "modern",
            "use_x_frame_options": True,
            "created_at": "2026-01-01T00:00:00+00:00",
            "error": None,
            "error_message": None,
        }
        store = {
            "version": 2,
            "minor_version": 2,
            "key": "http",
            "data": {"stable": config, "pending": None, "yaml_migration_done": True},
        }
        path = self.config_dir / ".storage" / "http"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(store, indent=2))

    @property
    def store_path(self) -> Path:
        return self.config_dir / ".storage" / STORE_KEY

    def read_store(self) -> dict[str, Any] | None:
        """Petkit Feeder's saved data, or None before the first save."""
        if not self.store_path.exists():
            return None
        return json.loads(self.store_path.read_text())["data"]

    def write_store(self, data: dict[str, Any]) -> None:
        """Replace Petkit Feeder's saved data. Home Assistant must be stopped."""
        if self.running:
            raise RuntimeError("Stop Home Assistant before writing its storage")
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        store = {"version": 1, "minor_version": 1, "key": STORE_KEY, "data": data}
        self.store_path.write_text(json.dumps(store, indent=2))

    @property
    def log_path(self) -> Path:
        return self.config_dir / "home-assistant.log"

    def log_lines(self, logger: str = "custom_components.petkit_feeder") -> list[str]:
        """Lines of the Home Assistant log from one logger."""
        if not self.log_path.exists():
            return []
        return [line for line in self.log_path.read_text().splitlines() if f"[{logger}" in line]

    # -- process -------------------------------------------------------------------

    @property
    def running(self) -> bool:
        return self._process is not None and self._process.returncode is None

    async def start(self, timeout: float = 120) -> None:
        """Start Home Assistant and wait until its API answers."""
        if not VENV_HASS.exists():
            raise RuntimeError(f"{VENV_HASS} is missing: make the .venv first")
        with contextlib.suppress(OSError):
            _, writer = await asyncio.open_connection("127.0.0.1", self.port)
            writer.close()
            raise RuntimeError(f"Port {self.port} is in use: is another simulator running?")
        out = (self.config_dir / "hass.out").open("ab")
        self._process = await asyncio.create_subprocess_exec(
            str(VENV_PYTHON),
            "-c",
            RUN_HASS,
            "-c",
            str(self.config_dir),
            "--skip-pip",
            cwd=self.config_dir,
            stdout=out,
            stderr=asyncio.subprocess.STDOUT,
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
        )
        out.close()
        self._http = aiohttp.ClientSession()
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if not self.running:
                raise RuntimeError(f"Home Assistant stopped; see {self.config_dir / 'hass.out'}")
            with contextlib.suppress(aiohttp.ClientError):
                async with self._http.get(f"{self.url}/manifest.json") as response:
                    if response.status == 200:
                        LOG.info("Home Assistant answers on %s", self.url)
                        return
            await asyncio.sleep(0.5)
        raise TimeoutError("Home Assistant did not start")

    async def stop(self) -> None:
        """Stop Home Assistant the way a restart does, so it saves its storage."""
        if self._http:
            await self._http.close()
            self._http = None
        if not self.running:
            return
        assert self._process
        self._process.send_signal(signal.SIGTERM)
        try:
            await asyncio.wait_for(self._process.wait(), 60)
        except TimeoutError:
            self._process.kill()
            await self._process.wait()
        self._process = None

    # -- auth ----------------------------------------------------------------------

    async def sign_in(self) -> dict[str, Any]:
        """Onboard on first start, else log in. Returns the frontend's token data."""
        # After the onboarding, Home Assistant no longer serves this view (404).
        assert self._http
        async with self._http.get(f"{self.url}/api/onboarding") as response:
            status = await response.json() if response.status == 200 else []
        user_done = next((s["done"] for s in status if s["step"] == "user"), True)
        if not user_done:
            code = await self._post(
                "/api/onboarding/users",
                {
                    "client_id": self.client_id,
                    "name": "Sim Feeder",
                    "username": USERNAME,
                    "password": PASSWORD,
                    "language": "en",
                },
                auth=False,
            )
            await self._token({"grant_type": "authorization_code", "code": code["auth_code"]})
            for step in ("core_config", "analytics"):
                await self._post(f"/api/onboarding/{step}", {})
            await self._post(
                "/api/onboarding/integration",
                {"client_id": self.client_id, "redirect_uri": f"{self.url}/?auth_callback=1"},
            )
        else:
            await self._login()
        await self._wait_running()
        return self.frontend_tokens()

    async def _wait_running(self, timeout: float = 120) -> None:
        """The API answers before all integrations are loaded; wait for those too."""
        deadline = time.monotonic() + timeout
        while (await self._get("/api/config"))["state"] != "RUNNING":
            if time.monotonic() > deadline:
                raise TimeoutError("Home Assistant did not finish its start")
            await asyncio.sleep(0.5)

    async def _login(self) -> None:
        flow = await self._post(
            "/auth/login_flow",
            {
                "client_id": self.client_id,
                "handler": ["homeassistant", None],
                "redirect_uri": f"{self.url}/?auth_callback=1",
            },
            auth=False,
        )
        result = await self._post(
            f"/auth/login_flow/{flow['flow_id']}",
            {"client_id": self.client_id, "username": USERNAME, "password": PASSWORD},
            auth=False,
        )
        await self._token({"grant_type": "authorization_code", "code": result["result"]})

    async def _token(self, form: dict[str, str]) -> None:
        assert self._http
        async with self._http.post(
            f"{self.url}/auth/token", data={**form, "client_id": self.client_id}
        ) as response:
            if response.status != 200:
                raise HomeAssistantError(await response.text())
            self.tokens = await response.json()
            self.tokens["expires"] = time.time() * 1000 + self.tokens["expires_in"] * 1000

    def frontend_tokens(self) -> dict[str, Any]:
        """What the frontend keeps in localStorage `hassTokens`."""
        return {
            "hassUrl": self.url,
            "clientId": self.client_id,
            "access_token": self.tokens["access_token"],
            "refresh_token": self.tokens["refresh_token"],
            "expires_in": self.tokens["expires_in"],
            "expires": self.tokens["expires"],
            "token_type": "Bearer",
        }

    # -- REST ----------------------------------------------------------------------

    def _headers(self, auth: bool) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens['access_token']}"} if auth else {}

    async def _get(self, path: str, auth: bool = True) -> Any:
        assert self._http
        async with self._http.get(f"{self.url}{path}", headers=self._headers(auth)) as response:
            if response.status >= 400:
                raise HomeAssistantError(f"GET {path}: {response.status} {await response.text()}")
            return await response.json()

    async def _post(self, path: str, data: dict[str, Any], auth: bool = True) -> Any:
        assert self._http
        async with self._http.post(
            f"{self.url}{path}", json=data, headers=self._headers(auth)
        ) as response:
            if response.status >= 400:
                raise HomeAssistantError(f"POST {path}: {response.status} {await response.text()}")
            return await response.json()

    async def config_flow(self, handler: str, *steps: dict[str, Any]) -> dict[str, Any]:
        """Run a config flow with one user input per step. Returns the last step."""
        result = await self._post("/api/config/config_entries/flow", {"handler": handler})
        for data in steps:
            if result.get("type") != "form":
                break
            result = await self._post(f"/api/config/config_entries/flow/{result['flow_id']}", data)
        return result

    async def options_flow(self, entry_id: str, data: dict[str, Any]) -> dict[str, Any]:
        flow = await self._post("/api/config/config_entries/options/flow", {"handler": entry_id})
        return await self._post(f"/api/config/config_entries/options/flow/{flow['flow_id']}", data)

    async def entries(self, domain: str) -> list[dict[str, Any]]:
        return await self._get(f"/api/config/config_entries/entry?domain={domain}")

    async def states(self) -> dict[str, dict[str, Any]]:
        return {s["entity_id"]: s for s in await self._get("/api/states")}

    async def state(self, entity_id: str) -> dict[str, Any] | None:
        with contextlib.suppress(HomeAssistantError):
            return await self._get(f"/api/states/{entity_id}")
        return None

    async def call_service(self, domain: str, service: str, data: dict[str, Any]) -> Any:
        return await self._post(f"/api/services/{domain}/{service}", data)

    async def wait_for(
        self, test: Callable[[dict[str, dict[str, Any]]], bool], timeout: float, what: str
    ) -> float:
        """Poll the states until `test` holds. Returns the seconds it took."""
        start = time.monotonic()
        while not test(await self.states()):
            if time.monotonic() - start > timeout:
                raise TimeoutError(f"Timed out after {timeout:.0f} s: {what}")
            await asyncio.sleep(0.25)
        return time.monotonic() - start

    # -- websocket -----------------------------------------------------------------

    @contextlib.asynccontextmanager
    async def websocket(self):  # type: ignore[no-untyped-def]
        assert self._http
        async with self._http.ws_connect(f"{self.url}/api/websocket") as ws:
            client = WebSocketClient(ws)
            await client.authenticate(self.tokens["access_token"])
            try:
                yield client
            finally:
                client.close()

    # -- setup ---------------------------------------------------------------------

    async def add_esphome(self, host: str, port: int) -> str:
        """Add the ESPHome device at host:port, unless it exists. Returns the entry id."""
        if entries := await self.entries("esphome"):
            return entries[0]["entry_id"]
        result = await self.config_flow("esphome", {"host": host, "port": port})
        if result.get("type") != "create_entry":
            raise HomeAssistantError(f"The ESPHome config flow did not finish: {result}")
        return result["result"]["entry_id"]

    async def esphome_device_id(self, esphome_entry_id: str) -> str:
        """The device registry id of the ESPHome device of this config entry."""
        async with self.websocket() as ws:
            devices = await ws.call({"type": "config/device_registry/list"})
        for device in devices:
            if esphome_entry_id in device["config_entries"]:
                return device["id"]
        raise HomeAssistantError(f"No device for the ESPHome entry {esphome_entry_id}")

    async def add_feeder(self, device_id: str) -> tuple[str, dict[str, Any]]:
        """Add Petkit Feeder for the device, unless it exists. Returns the entry id and the
        last step of the config flow (empty when the entry existed)."""
        if entries := await self.entries("petkit_feeder"):
            return entries[0]["entry_id"], {}
        result = await self.config_flow("petkit_feeder", {"device_id": device_id})
        if result.get("type") != "create_entry":
            raise HomeAssistantError(f"The Petkit Feeder config flow did not finish: {result}")
        entry_id = result["result"]["entry_id"]
        options = await self.options_flow(
            entry_id,
            {
                "notify_services": [PHONE_SERVICE],
                "persistent_notification": True,
                "reminder_times": REMINDER_TIMES,
                "notify_every_feed": False,
                "dashboard_path": f"/{DASHBOARD}/{VIEW}",
            },
        )
        if options.get("type") != "create_entry":
            raise HomeAssistantError(f"The Petkit Feeder options did not save: {options}")
        return entry_id, result

    async def add_dashboard(self) -> None:
        """The "Pet" dashboard with the card as a panel view, unless it exists."""
        async with self.websocket() as ws:
            dashboards = await ws.call({"type": "lovelace/dashboards/list"})
            if any(d["url_path"] == DASHBOARD for d in dashboards):
                return
            await ws.call(
                {
                    "type": "lovelace/dashboards/create",
                    "url_path": DASHBOARD,
                    "title": "Pet",
                    "icon": "mdi:cat",
                    "mode": "storage",
                    "require_admin": False,
                    "show_in_sidebar": True,
                }
            )
            view = {
                "title": "Pet",
                "path": VIEW,
                "type": "panel",
                "cards": [{"type": "custom:petkit-feeder-card"}],
            }
            await ws.call(
                {
                    "type": "lovelace/config/save",
                    "url_path": DASHBOARD,
                    "config": {"title": "Pet", "views": [view]},
                }
            )

    async def setup(self, feeder_port: int) -> dict[str, Any]:
        """ESPHome, Petkit Feeder with its options, and the dashboard, unless they exist.

        Returns the last step of Petkit Feeder's config flow (empty when it existed).
        """
        esphome = await self.add_esphome("127.0.0.1", feeder_port)
        await self.wait_for(
            lambda states: _live(states, "button.petkit_mini_feed_now"),
            60,
            "the feeder's ESPHome entities",
        )
        _, flow = await self.add_feeder(await self.esphome_device_id(esphome))
        await self.add_dashboard()
        return flow


class WebSocketClient:
    """Calls and subscriptions on Home Assistant's websocket API."""

    def __init__(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        self._ws = ws
        self._id = 0
        self._pending: dict[int, asyncio.Future[Any]] = {}
        self._subscriptions: dict[int, Callable[[Any], None]] = {}
        self._reader: asyncio.Task | None = None

    async def authenticate(self, token: str) -> None:
        await self._ws.receive_json()  # auth_required
        await self._ws.send_json({"type": "auth", "access_token": token})
        answer = await self._ws.receive_json()
        if answer["type"] != "auth_ok":
            raise HomeAssistantError(f"Websocket auth failed: {answer}")
        self._reader = asyncio.create_task(self._read())

    def close(self) -> None:
        if self._reader:
            self._reader.cancel()

    async def _read(self) -> None:
        async for message in self._ws:
            data = json.loads(message.data)
            msg_id = data.get("id")
            if data["type"] == "event" and msg_id in self._subscriptions:
                self._subscriptions[msg_id](data["event"])
            elif data["type"] == "result" and msg_id in self._pending:
                future = self._pending.pop(msg_id)
                if data["success"]:
                    future.set_result(data.get("result"))
                else:
                    future.set_exception(HomeAssistantError(data["error"]))

    async def call(self, message: dict[str, Any]) -> Any:
        self._id += 1
        future: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
        self._pending[self._id] = future
        await self._ws.send_json({**message, "id": self._id})
        return await asyncio.wait_for(future, 30)

    async def subscribe(self, message: dict[str, Any], callback: Callable[[Any], None]) -> None:
        self._id += 1
        self._subscriptions[self._id] = callback
        future: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
        self._pending[self._id] = future
        await self._ws.send_json({**message, "id": self._id})
        await asyncio.wait_for(future, 30)


# -- the check ---------------------------------------------------------------------


def _live(states: dict[str, dict[str, Any]], entity_id: str) -> bool:
    state = states.get(entity_id, {}).get("state")
    if entity_id in UNKNOWN_UNTIL_USED:
        return state not in (None, "unavailable")
    return state not in (None, "unavailable", "unknown")


def _number(states: dict[str, dict[str, Any]], entity_id: str) -> float | None:
    with contextlib.suppress(KeyError, TypeError, ValueError):
        return float(states[entity_id]["state"])
    return None


async def check_esphome(ha: SimHomeAssistant, feeder_port: int) -> None:
    """Add the fake feeder through the ESPHome config flow and drive it from Home Assistant."""
    started = time.monotonic()
    entry_id = await ha.add_esphome("127.0.0.1", feeder_port)
    print(f"  ok  ESPHome config entry {entry_id} in {time.monotonic() - started:.1f} s")
    took = await ha.wait_for(
        lambda states: all(_live(states, e) for e in FEEDER_ENTITIES),
        60,
        "the feeder's entities have live states",
    )
    print(f"  ok  {len(FEEDER_ENTITIES)} feeder entities live {took:.1f} s after the entry")

    async with ha.websocket() as ws:
        registry = await ws.call({"type": "config/entity_registry/list"})
    unique_ids = {e["entity_id"]: e["unique_id"] for e in registry if e["platform"] == "esphome"}
    feed_id = unique_ids.get("button.petkit_mini_feed_now", "")
    if not feed_id.endswith("button/Feed Now"):
        raise AssertionError(f"Feed Now's unique_id does not end with button/Feed Now: {feed_id}")
    print(f"  ok  {len(unique_ids)} ESPHome entities; Feed Now's unique_id is {feed_id}")

    states = await ha.states()
    total = _number(states, "sensor.petkit_mini_total_fed_today")
    assert total is not None
    await ha.call_service(
        "number", "set_value", {"entity_id": "number.petkit_mini_portion_size", "value": 17}
    )
    await ha.wait_for(
        lambda s: _number(s, "number.petkit_mini_portion_size") == 17, 10, "portion 17"
    )
    await ha.call_service("button", "press", {"entity_id": "button.petkit_mini_feed_now"})
    took = await ha.wait_for(
        lambda s: _number(s, "sensor.petkit_mini_total_fed_today") == total + 17,
        20,
        "Total Fed Today goes up by 17",
    )
    print(f"  ok  button.press fed 17 g: Total Fed Today {total} → {total + 17} in {took:.1f} s")

    errors = [
        line for line in ha.log_lines("homeassistant.components.esphome") if " ERROR " in line
    ]
    if errors:
        raise AssertionError("ESPHome errors in the log:\n" + "\n".join(errors))
    print("  ok  no ESPHome errors in the log")


async def run_check() -> int:
    sys.path.insert(0, str(SIM))
    import feeder as fake

    ha = SimHomeAssistant()
    ha.prepare(fresh=True)
    async with fake.running(state_file=CONFIG_DIR / "feeder-state.json") as sim:
        try:
            started = time.monotonic()
            await ha.start()
            await ha.sign_in()
            print(f"  ok  Home Assistant running in {time.monotonic() - started:.1f} s")
            await check_esphome(ha, sim.api.port)
        except (AssertionError, TimeoutError, HomeAssistantError, RuntimeError) as err:
            print(f"FAIL {err}\nLog: {ha.log_path}")
            return 1
        finally:
            await ha.stop()
    print("Home Assistant check passed")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="The simulator's Home Assistant")
    parser.add_argument(
        "--check",
        action="store_true",
        help="start a new Home Assistant and the fake feeder, add the feeder, and check it",
    )
    args = parser.parse_args()
    if not args.check:
        parser.error("nothing to do: pass --check")
    logging.basicConfig(level=logging.WARNING)
    sys.exit(asyncio.run(run_check()))
