// Screenshots of every scene and sheet at tablet and phone sizes, in
// sim/shots/. Prints how far each tablet view scrolls: the main view should not.
//
//   bun run sim:build && bun sim/shots.ts            all
//   bun run sim:build && bun sim/shots.ts alerts     names with "alerts"
import { mkdirSync } from "node:fs";
import { Page, closeBrowser, serve } from "./browser";

const OUT = `${import.meta.dir}/shots`;

const VIEWS: { name: string; query: string }[] = [
  { name: "normal", query: "scene=normal" },
  { name: "normal-dark", query: "scene=normal&theme=dark" },
  { name: "feeding", query: "scene=feeding&feedsec=600" },
  { name: "alerts", query: "scene=alerts" },
  { name: "alerts-dark", query: "scene=alerts&theme=dark" },
  { name: "failed", query: "scene=failed" },
  { name: "paused", query: "scene=paused" },
  { name: "empty", query: "scene=empty" },
  { name: "grams-24h", query: "scene=normal&unit=g&tf=24" },
  { name: "history-day", query: "scene=normal&open=day:2026-12-22" },
  { name: "history-day-dark", query: "scene=failed&open=day:2026-12-24&theme=dark" },
  { name: "schedule", query: "scene=normal&open=schedule" },
  { name: "schedule-dark", query: "scene=normal&open=schedule&theme=dark" },
  { name: "meal-form", query: "scene=normal&open=add" },
  { name: "settings", query: "scene=normal&open=settings" },
];

const SIZES = [
  { name: "tablet", width: 1280, height: 800, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
];

mkdirSync(OUT, { recursive: true });
const filter = process.argv[2];
const server = serve();
const page = await Page.open();
try {
  for (const size of SIZES) {
    await page.viewport(size.width, size.height, size.mobile);
    for (const v of VIEWS) {
      if (filter && !v.name.includes(filter)) continue;
      await page.load(server.url, v.query);
      if (/open=(schedule|settings|add)/.test(v.query)) await page.until("t.all('petkit-schedule, petkit-settings').length > 0");
      if (v.query.includes("open=day")) await page.until("t.has('.feeds') || t.has('.detail .empty')");
      await Bun.sleep(150);
      const path = `${OUT}/${v.name}-${size.name}.png`;
      await page.screenshot(path, size.name === "phone");
      const o = await page.eval<{ x: number; y: number }>("overflow()");
      console.log(`${path.replace(`${import.meta.dir}/`, "sim/")}  scroll ${o.x}×${o.y}px`);
    }
  }
} finally {
  page.close();
  server.stop();
  await closeBrowser();
}
