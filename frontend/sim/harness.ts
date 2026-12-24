// The preview page: the real card with a fake `hass` and a made-up feeder.
// URL options:
//   ?scene=normal|feeding|alerts|failed|paused|empty|perf  (normal by default)
//   ?unit=g for grams (ounces by default), ?tf=24 for a 24-hour clock,
//   ?lang=de for another language, ?theme=dark for Home Assistant's dark theme,
//   ?at=HH:MM for another time of the day (14:20 by default),
//   ?w=1280&h=744 to frame the card area of a screen (the view scrolls inside
//   it; set the browser to w × h+56, plus 256 px with ?sidebar=1),
//   ?boxed=1 for the card in a normal view instead of a panel,
//   ?latency=N for the round trip of each command in ms (80 by default),
//   ?feedsec=N for how long a feed takes (the firmware's estimate by default),
//   ?open=schedule|settings|add to open a sheet, ?open=day:YYYY-MM-DD for a day of the history.
//
// For scripts (sim/buttons.ts), `window.sim` records every command the card
// sends and lets a script change the feeder and push a snapshot.
import "./clock";
import "./icons";
import "../src/card";
import type { HomeAssistant } from "../src/ha-types";
import type { Snapshot } from "../src/types";
import { WsError } from "./fake-feeder";
import { SCENES, type Scene, buildScene } from "./scenes";

const params = new URLSearchParams(location.search);
const sceneName = (params.get("scene") ?? "normal") as Scene;
if (!SCENES.includes(sceneName)) throw new Error(`Unknown scene ${sceneName}`);
const feeder = buildScene(sceneName, params.get("unit") === "g" ? "g" : "oz");
if (params.has("feedsec")) feeder.feedSeconds = Number(params.get("feedsec"));
if (feeder.feeding) setTimeout(() => feeder.finishFeed(), (feeder.feeding.ends_at - Date.now() / 1000) * 1000);
document.body.classList.add(params.get("theme") === "dark" ? "dark" : "light");

const listeners = new Set<(s: Snapshot) => void>();
function publish(): void {
  const s = feeder.snapshot();
  for (const l of listeners) l(s);
}
feeder.onChange = publish;

/** One command the card sent: when, what, and how the fake server answered. */
interface Call {
  at: number;
  message: Record<string, unknown>;
  answeredAt?: number;
  error?: { code: string; message: string };
}

const calls: Call[] = [];
let latency = Number(params.get("latency") ?? 80);
/** One-shot errors by command type, for scripts. */
const failNext = new Map<string, { code: string; message: string }>();

async function callWS<T>(message: Record<string, unknown>): Promise<T> {
  const call: Call = { at: performance.now(), message: structuredClone(message) };
  calls.push(call);
  await new Promise((r) => setTimeout(r, latency));
  try {
    const failure = failNext.get(String(message.type));
    if (failure) {
      failNext.delete(String(message.type));
      throw failure;
    }
    const result = feeder.apply(message) as T;
    if (!["petkit_feeder/history", "petkit_feeder/feeds"].includes(String(message.type))) publish();
    call.answeredAt = performance.now();
    return result;
  } catch (err) {
    const e = err instanceof WsError ? { code: err.code, message: err.message } : (err as Call["error"]);
    call.answeredAt = performance.now();
    call.error = e;
    throw e;
  }
}

// A socket that drops and comes back, as after a Home Assistant restart: the
// subscriptions go with the old socket, and the integration may still be loading.
const readyListeners = new Set<() => void>();
let notLoaded = 0;
let subscribes = 0;
function reconnect(subscribesBeforeLoaded = 0): void {
  listeners.clear();
  notLoaded = subscribesBeforeLoaded;
  for (const l of readyListeners) l();
}

const hass: HomeAssistant = {
  config: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  locale: {
    language: params.get("lang") ?? "en",
    time_format: params.get("tf") ?? "language",
    number_format: "language",
  },
  connection: {
    async subscribeMessage<T>(callback: (m: T) => void) {
      subscribes++;
      if (notLoaded > 0) {
        notLoaded--;
        throw { code: "unknown_command", message: "Unknown command." };
      }
      const l = callback as unknown as (s: Snapshot) => void;
      listeners.add(l);
      setTimeout(publish, 50);
      return async () => void listeners.delete(l);
    },
    addEventListener(event, listener) {
      if (event === "ready") readyListeners.add(listener);
    },
    removeEventListener(event, listener) {
      if (event === "ready") readyListeners.delete(listener);
    },
  },
  callWS,
};

const card = document.createElement("petkit-feeder-card") as HTMLElement & {
  hass?: HomeAssistant;
  isPanel: boolean;
  setConfig(config: Record<string, unknown>): void;
};
card.setConfig({ type: "custom:petkit-feeder-card" });
if (params.has("boxed")) document.body.classList.add("boxed");
else card.isPanel = true;
card.hass = hass;
const view = document.getElementById("view")!;
view.append(card);

if (params.get("sidebar") === "1") {
  document.body.classList.add("with-sidebar");
  document.querySelector<HTMLElement>(".sidebar")!.hidden = false;
}
if (params.has("w") && params.has("h")) {
  document.body.classList.add("framed");
  view.style.width = `${params.get("w")}px`;
  view.style.height = `${params.get("h")}px`;
}

// For automated checks: how far the card area scrolls, in px.
(window as unknown as { overflow(): { x: number; y: number } }).overflow = () => {
  const scroller = document.body.classList.contains("framed") ? view : document.documentElement;
  return { x: scroller.scrollWidth - scroller.clientWidth, y: scroller.scrollHeight - scroller.clientHeight };
};

const sim = {
  calls,
  feeder,
  get latency() {
    return latency;
  },
  set latency(ms: number) {
    latency = ms;
  },
  failNext,
  reconnect,
  get subscribers() {
    return listeners.size;
  },
  get subscribes() {
    return subscribes;
  },
  publish,
  card,
  hass,
};
(window as unknown as { sim: typeof sim }).sim = sim;

// Opens a sheet through the card's own buttons, as a tap would.
async function openFromUrl(): Promise<void> {
  const target = params.get("open");
  if (!target) return;
  for (let i = 0; i < 50; i++) {
    const root = card.shadowRoot;
    if (target.startsWith("day:")) {
      const day = root?.querySelector("petkit-history")?.shadowRoot?.querySelector<HTMLElement>(`.day[data-date="${target.slice(4)}"]`);
      if (day) return day.click();
      await new Promise((r) => setTimeout(r, 50));
      continue;
    }
    const button = root?.querySelector<HTMLElement>(target === "settings" ? 'header [aria-label="Settings"]' : 'header [aria-label="Schedule"]');
    if (button) {
      button.click();
      if (target === "add") {
        await new Promise((r) => setTimeout(r, 50));
        root!.querySelector("petkit-schedule")?.shadowRoot?.querySelector<HTMLElement>(".add")?.click();
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}
void openFromUrl();
