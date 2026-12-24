// Measures the card in the preview page: the cost of one snapshot and of one
// clock tick with 12 meals and two weeks of feeds, in the main view, with a
// day open and in the schedule, with the CPU slowed 4× as on a wall tablet;
// the first render; the bundle size; and how long a tap shows nothing when a
// command takes 150 ms to answer.
//
//   bun run sim:perf
//   bun run sim:perf -- render|first|bundle|taps
import { gzipSync } from "bun";
import { Page, closeBrowser, serve } from "./browser";

const RUNS = Number(process.env.RUNS ?? 40);
const TAPS = Number(process.env.TAPS ?? 5);
const THROTTLE = 4;

function stats(xs: number[]): string {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return `median ${q(0.5).toFixed(2)} ms, p90 ${q(0.9).toFixed(2)}, min ${s[0].toFixed(2)}, max ${s.at(-1)!.toFixed(2)} (n=${s.length})`;
}

// One change, then the card and its child elements rendered and laid out.
const MEASURE = `async (n, step) => {
  const children = () => [...sim.card.shadowRoot.querySelectorAll("petkit-feed-panel, petkit-history, petkit-schedule, petkit-settings")];
  const out = [];
  for (let i = 0; i < n; i++) {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const t0 = performance.now();
    step();
    await sim.card.updateComplete;
    for (const el of children()) await el.updateComplete;
    sim.card.shadowRoot.querySelector(".card").getBoundingClientRect();
    out.push(performance.now() - t0);
  }
  return out;
}`;

async function renderCost(page: Page, base: string): Promise<void> {
  await page.viewport(1280, 800);
  await page.load(base, "scene=perf&latency=20");
  const run = (step: string) => page.eval<number[]>(`(${MEASURE})(${RUNS}, () => { ${step} })`);
  console.log(`Render cost, CPU ×${THROTTLE}, 12 meals, ${await page.eval("sim.feeder.feeds.length")} feeds`);
  await page.throttle(THROTTLE);
  console.log(`  main, snapshot          ${stats(await run("sim.publish()"))}`);
  console.log(`  main, clock tick        ${stats(await run("sim.card._now = Date.now() / 1000"))}`);
  await page.throttle(1);
  await page.click('.day[data-date="2026-12-22"]');
  await page.until("t.all('.feeds li').length > 0");
  await page.throttle(THROTTLE);
  console.log(`  day open, snapshot      ${stats(await run("sim.publish()"))}`);
  await page.throttle(1);
  await page.click("header .pill", "Schedule");
  await page.until("t.all('.meal').length === 12");
  await page.throttle(THROTTLE);
  console.log(`  schedule, snapshot      ${stats(await run("sim.publish()"))}`);
  await page.throttle(1);
}

async function firstRender(page: Page, base: string): Promise<void> {
  await page.viewport(1280, 800);
  await page.load(base, "scene=perf&latency=20");
  await page.throttle(THROTTLE);
  // A second card with the snapshot and the totals at hand: its first full render.
  const times = await page.eval<number[]>(`(async () => {
    const out = [];
    const snapshot = sim.feeder.snapshot();
    for (let i = 0; i < 10; i++) {
      const el = document.createElement("petkit-feeder-card");
      el.setConfig({ type: "custom:petkit-feeder-card" });
      el._fmt = sim.card._fmt;
      el._days = sim.card._days;
      el._daysKey = "x";
      const t0 = performance.now();
      document.body.append(el);
      el._onSnapshot(snapshot);
      await el.updateComplete;
      for (const c of el.shadowRoot.querySelectorAll("petkit-feed-panel, petkit-history")) await c.updateComplete;
      el.shadowRoot.querySelector(".card").getBoundingClientRect();
      out.push(performance.now() - t0);
      el.remove();
    }
    return out;
  })()`);
  await page.throttle(1);
  console.log(`First render of a card, CPU ×${THROTTLE}: ${stats(times)}`);
}

async function bundle(): Promise<void> {
  const file = Bun.file(`${import.meta.dir}/../../custom_components/petkit_feeder/frontend/petkit-feeder-card.js`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  console.log(`Bundle (last bun run build): ${(bytes.length / 1024).toFixed(1)} KiB, ${(gzipSync(bytes).length / 1024).toFixed(1)} KiB gzip`);
}

// How long after a tap the card first shows a change on the control, and
// when the result shows, with a 150 ms round trip.
const WATCH = `(sel, text, result) => {
  const el = t.find(sel, text);
  const w = { el, text: el.textContent, disabled: el.disabled, busy: el.getAttribute("aria-busy"), checked: el.getAttribute("aria-checked"), pressed: el.getAttribute("aria-pressed"), result };
  window.__w = w;
  addEventListener("click", () => (w.at = performance.now()), { capture: true, once: true });
  return true;
}`;
const RESPONSE = `new Promise((resolve) => {
  const w = window.__w;
  let feedback;
  const done = () => { try { return !!eval(w.result); } catch { return false; } };
  const check = () => {
    if (w.at !== undefined) {
      const gone = !w.el.isConnected || !w.el.getClientRects().length;
      const changed = gone || w.el.disabled !== w.disabled || w.el.getAttribute("aria-busy") !== w.busy
        || w.el.getAttribute("aria-checked") !== w.checked || w.el.getAttribute("aria-pressed") !== w.pressed
        || w.el.textContent !== w.text;
      if (changed && feedback === undefined) feedback = performance.now() - w.at;
      if (done()) return resolve([feedback ?? performance.now() - w.at, performance.now() - w.at]);
    }
    requestAnimationFrame(check);
  };
  check();
})`;

interface Tap {
  name: string;
  query?: string;
  before?: [string, string?][];
  control: [string, string?];
  /** A page expression that is true once the result shows. */
  result: string;
}

const TAP_LIST: Tap[] = [
  { name: "Feed now", query: "feedsec=30", control: [".hero .go", "Feed now"], result: "t.has('.feeding-title')" },
  { name: "Skip", control: ['.row[data-key="meal:dinner"] .skip', "Skip"], result: "t.has('.row .skip', 'Unskip')" },
  { name: "alert Dismiss", query: "scene=failed", control: [".alert .pill", "Dismiss"], result: "t.all('.alert').length === 1" },
  { name: "Dismiss all", query: "scene=failed", control: [".alert-all .pill", "Dismiss all"], result: "!t.has('.alert')" },
  { name: "history day (local+load)", control: ['.day[data-date="2026-12-22"]'], result: "t.all('.feeds li').length > 0" },
  { name: "Resume schedule", query: "scene=paused", control: [".next .pill", "Resume schedule"], result: "t.text('.next-title') === 'Dinner'" },
  {
    name: "meal switch",
    before: [["header .pill", "Schedule"]],
    control: [".meal .switch", "Dinner at 6:00 PM on"],
    result: "sim.feeder.meals.find((m) => m.id === 'dinner').enabled === false && !t.find('.meal .switch', 'Dinner at 6:00 PM on').disabled",
  },
  {
    name: "Save meal",
    before: [["header .pill", "Schedule"], [".meal .open", "Change Dinner at 6:00 PM"]],
    control: [".save", "Save"],
    result: "t.has('.meal')",
  },
  {
    name: "Save settings",
    before: [["header .icon-btn", "Settings"]],
    control: [".save", "Save"],
    result: "t.has('petkit-feed-panel')",
  },
];

async function responseTimes(page: Page, base: string): Promise<void> {
  console.log(`Tap response, 150 ms round trip, CPU ×1, ${TAPS} runs each: first change on the control / result`);
  await page.viewport(1280, 800);
  for (const tap of TAP_LIST) {
    const first: number[] = [];
    const done: number[] = [];
    for (let i = 0; i < TAPS; i++) {
      await page.load(base, `latency=150${tap.query ? `&${tap.query}` : ""}`);
      for (const [sel, text] of tap.before ?? []) {
        await page.click(sel, text);
        await page.until("sim.calls.every((c) => c.answeredAt)");
        await page.settle();
        await Bun.sleep(450);
      }
      await page.eval(`(${WATCH})(${JSON.stringify(tap.control[0])}, ${JSON.stringify(tap.control[1] ?? null)}, ${JSON.stringify(tap.result)})`);
      await page.click(tap.control[0], tap.control[1]);
      const [feedback, result] = await page.eval<[number, number]>(RESPONSE);
      first.push(feedback);
      done.push(result);
    }
    const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const range = (xs: number[]) => `${Math.min(...xs).toFixed(0)}–${Math.max(...xs).toFixed(0)}`;
    console.log(`  ${tap.name.padEnd(26)} first change ${med(first).toFixed(0).padStart(4)} ms (${range(first)})   result ${med(done).toFixed(0).padStart(4)} ms (${range(done)})`);
  }
}

const server = serve();
const page = await Page.open();
try {
  const only = process.argv[2];
  if (!only || only === "render") await renderCost(page, server.url);
  if (!only || only === "first") await firstRender(page, server.url);
  if (!only || only === "bundle") await bundle();
  if (!only || only === "taps") await responseTimes(page, server.url);
} finally {
  page.close();
  server.stop();
  await closeBrowser();
}
