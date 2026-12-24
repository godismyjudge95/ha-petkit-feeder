// Presses every control of the card in the preview page with real mouse,
// touch and key input, and checks the exact command it sends and what it
// shows after. Fails when a binding in src/ has no scenario.
//
//   bun run sim:buttons             all scenarios, tablet and phone
//   bun run sim:buttons -- schedule  scenarios whose name has "schedule"
import { type Binding, bindings } from "./bindings";
import { Page, closeBrowser, serve } from "./browser";
import { GESTURE_MS } from "../src/tap-guard";

// Which control each binding in src/ belongs to. A binding missing here, or a
// control never pressed in a passing scenario, fails the run.
const CONTROLS: Record<string, string> = {
  "alerts.ts @click () => actions.dismiss(a)": "alert.dismiss",
  "alerts.ts @click actions.dismissAll": "alert.dismissAll",
  'card.ts @click () => this._openSheet({ kind: "schedule", adding: false })': "header.schedule",
  'card.ts @click () => this._openSheet({ kind: "settings" })': "header.settings",
  "card.ts @close () => (this._sheet = null)": "schedule.close",
  "card.ts @close () => (this._sheet = null) #2": "settings.close",
  "card.ts @feed this._feed": "hero.feed",
  "card.ts @pick this._pick": "history.day",
  "card.ts @resume this._resume": "hero.resume",
  "card.ts @saved () => (this._sheet = null)": "settings.save",
  "card.ts @schedule () => this._openSheet({ kind: \"schedule\", adding: s.meals.length === 0 })": "hero.schedule",
  'hero.ts @click () => this._emit("feed", n)': "hero.feed",
  'hero.ts @click () => this._emit("resume")': "hero.resume",
  'hero.ts @click () => this._emit("schedule")': "hero.schedule",
  "history.ts @click () => this._pick(d.date)": "history.day",
  "history.ts @click () => this._pick(date)": "history.close",
  "meal-form.ts @click () => (this._confirmDelete = false)": "form.keep",
  "meal-form.ts @click () => (this._confirmDelete = true)": "form.delete",
  "meal-form.ts @click () => (this._enabled = !this._enabled)": "form.enabled",
  "meal-form.ts @click () => (this._minutes = setHalf(this._minutes, false))": "form.am",
  "meal-form.ts @click () => (this._minutes = setHalf(this._minutes, true))": "form.pm",
  "meal-form.ts @click () => this._toggleDay(d)": "form.day",
  "meal-form.ts @click this._close": "form.back",
  "meal-form.ts @click this._delete": "form.confirmDelete",
  "meal-form.ts @click this._submit": "form.save",
  "meal-form.ts @input (e: Event) => (this._label = (e.target as HTMLInputElement).value)": "form.label",
  'schedule-sheet.ts @click () => this._open("new")': "schedule.add",
  "schedule-sheet.ts @click () => this._open(m.id)": "schedule.open",
  "schedule-sheet.ts @click () => this._toggle(m)": "schedule.mealSwitch",
  'schedule-sheet.ts @click () => this.dispatchEvent(new CustomEvent("close"))': "schedule.close",
  'schedule-sheet.ts @click () => void this._once("schedule", { type: "petkit_feeder/set_schedule_enabled", enabled: !this.enabled })':
    "schedule.master",
  "schedule-sheet.ts @close () => (this._editing = null)": "form.back",
  "settings-sheet.ts @click this._close": "settings.close",
  "settings-sheet.ts @click this._submit": "settings.save",
  "settings-sheet.ts @click this._toggleButton": "settings.button",
  "settings-sheet.ts @input (e: Event) => (this._name = (e.target as HTMLInputElement).value)": "settings.name",
  "stepper.ts @click minus.click": "stepper.minus.key",
  "stepper.ts @click plus.click": "stepper.plus.key",
  "stepper.ts @lostpointercapture stop": "stepper.minus.hold",
  "stepper.ts @lostpointercapture stop #2": "stepper.plus.hold",
  "stepper.ts @pointercancel stop": "stepper.cancel",
  "stepper.ts @pointercancel stop #2": "stepper.cancel",
  "stepper.ts @pointerdown minus.down": "stepper.minus.hold",
  "stepper.ts @pointerdown plus.down": "stepper.plus.hold",
  "stepper.ts @pointerup stop": "stepper.minus.hold",
  "stepper.ts @pointerup stop #2": "stepper.plus.hold",
  "today.ts @click () => p.skip(meal, true)": "today.skip",
  "today.ts @click () => p.skip(meal, false)": "today.unskip",
};

type Message = Record<string, unknown>;
const sleep = (ms: number) => Bun.sleep(ms);
const EVERY = [0, 1, 2, 3, 4, 5, 6];

class Check extends Error {}
function eq(actual: unknown, expected: unknown, what: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Check(`${what}\n      expected ${e}\n      got      ${a}`);
}
function ok(value: unknown, what: string): void {
  if (!value) throw new Check(what);
}

const pressed = new Set<string>();

/** One scenario's view of the page: presses controls and reads the result. */
class Card {
  private mark = 0;
  private lastTap = 0;
  constructor(readonly page: Page) {}

  /** A person reads the screen before the next tap: wait out the card's double-tap window. */
  private async pace(): Promise<void> {
    const wait = this.lastTap + GESTURE_MS + 50 - Date.now();
    if (wait > 0) await sleep(wait);
  }

  /** Clicks a control with the mouse and records it as pressed. */
  async press(control: string, selector: string, text?: string): Promise<void> {
    await this.pace();
    await this.page.click(selector, text);
    this.lastTap = Date.now();
    pressed.add(control);
    await this.page.settle();
  }

  /** Two taps on the same spot 80 ms apart, with a `roundTrip` ms answer. */
  async doubleTap(control: string, selector: string, text: string | undefined, roundTrip: number): Promise<void> {
    const { x, y } = await this.page.point(selector, text);
    const latency = await this.page.eval<number>("sim.latency");
    await this.page.eval(`sim.latency = ${roundTrip}`);
    await this.pace();
    for (const n of [1, 2]) {
      await this.page.mouse("mousePressed", x, y, n);
      await this.page.mouse("mouseReleased", x, y, n);
      if (n === 1) await sleep(80);
    }
    this.lastTap = Date.now();
    pressed.add(control);
    await this.idle();
    await this.page.eval(`sim.latency = ${latency}`);
  }

  async keyOn(control: string, selector: string, text: string | undefined, key: "Enter" | " "): Promise<void> {
    await this.page.eval(`t.focus(${JSON.stringify(selector)}, ${JSON.stringify(text ?? null)})`);
    await this.page.key(key);
    pressed.add(control);
    await this.page.settle();
  }

  /** Holds the mouse on a control for `ms`. */
  async hold(control: string, selector: string, text: string, ms: number): Promise<void> {
    await this.pace();
    const { x, y } = await this.page.point(selector, text);
    await this.page.mouse("mouseMoved", x, y);
    await this.page.mouse("mousePressed", x, y);
    await sleep(ms);
    await this.page.mouse("mouseReleased", x, y);
    this.lastTap = Date.now();
    pressed.add(control);
    await this.page.settle();
  }

  /** A finger on a control that the browser takes over (a scroll starting): pointercancel. */
  async touchCancel(control: string, selector: string, text: string, ms: number): Promise<void> {
    const { x, y } = await this.page.point(selector, text);
    await this.page.touch("touchStart", x, y);
    await sleep(ms);
    await this.page.touch("touchCancel", x, y);
    pressed.add(control);
    await this.page.settle();
  }

  /** Replaces the text of an input, as typing does. */
  async type(control: string, selector: string, text: string): Promise<void> {
    await this.page.eval(`(() => { const el = t.find(${JSON.stringify(selector)}); el.focus(); el.select(); return true; })()`);
    if (text) await this.page.insertText(text);
    else await this.page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    pressed.add(control);
    await this.page.settle();
  }

  /** Every command answered and rendered. */
  async idle(): Promise<void> {
    await this.page.until("sim.calls.every((c) => c.answeredAt)", 5000);
    await this.page.settle();
  }

  /** The commands since the last call, without the daily totals the card loads itself. */
  async commands(): Promise<Message[]> {
    await this.idle();
    const all = await this.page.eval<Message[]>("sim.calls.map((c) => c.message)");
    const out = all.slice(this.mark).filter((m) => m.type !== "petkit_feeder/history");
    this.mark = all.length;
    return out;
  }

  async expectCommands(expected: Message[], what: string): Promise<void> {
    eq(await this.commands(), expected, `${what}: commands sent`);
  }

  has(selector: string, text?: string): Promise<boolean> {
    return this.page.eval(`t.has(${JSON.stringify(selector)}, ${JSON.stringify(text ?? null)})`);
  }
  text(selector: string): Promise<string> {
    return this.page.eval(`t.text(${JSON.stringify(selector)})`);
  }
  texts(selector: string): Promise<string[]> {
    return this.page.eval(`t.texts(${JSON.stringify(selector)})`);
  }
  async expectText(selector: string, expected: string, what: string): Promise<void> {
    eq(await this.text(selector), expected, what);
  }
  async expectShown(selector: string, text: string | undefined, shown: boolean, what: string): Promise<void> {
    eq(await this.has(selector, text), shown, what);
  }
  disabled(selector: string, text?: string): Promise<boolean> {
    return this.page.eval(`!!t.find(${JSON.stringify(selector)}, ${JSON.stringify(text ?? null)})?.disabled`);
  }

  /** Changes the feeder in the fake integration and pushes a snapshot. */
  async push(js: string): Promise<void> {
    await this.page.eval(`(() => { const f = sim.feeder; ${js}; sim.publish(); })()`);
    await this.page.settle();
  }
}

const SCOOPS = '.stepper .value[aria-label="scoops"]';
const STEP = ".stepper .icon-btn";
const FEED = ".hero .go";
const ROW = (key: string) => `.row[data-key="${key}"]`;
const MEAL_SWITCH = ".meal .switch";
const MEAL_OPEN = ".meal .open";
const FORM_BACK = ".form .top .icon-btn";
const SHEET_CLOSE = ".sheet .top .icon-btn";
const DAY = ".days .chip";
const SAVE = ".save";

interface Scenario {
  name: string;
  query: string;
  run(c: Card): Promise<void>;
}

const scenarios: Scenario[] = [
  {
    name: "feed now",
    query: "latency=20&feedsec=1",
    async run(c) {
      await c.commands();
      await c.expectText(SCOOPS, "1 scoop≈0.5 oz", "Feed now starts at 1 scoop");
      ok(await c.disabled(STEP, "Lower scoops"), "− is off at 1 scoop");
      await c.press("stepper.plus.hold", STEP, "Raise scoops");
      await c.expectText(SCOOPS, "2 scoops≈1.0 oz", "+ gives 2 scoops with the weight");
      await c.press("hero.feed", FEED, "Feed now");
      await c.expectCommands([{ type: "petkit_feeder/feed", scoops: 2 }], "Feed now");
      await c.page.until("t.has('.feeding-title')");
      await c.expectText(".feeding-title", "Feeding 2 scoops…", "the hero shows the running feed");
      await c.expectShown("header .chip", "Door open", true, "the door chip shows while feeding");
      ok((await c.texts(".row .status")).includes("Feeding…"), "today lists the running extra feed");
      await c.page.until("!t.has('.feeding-title')", 4000);
      await c.page.settle();
      await c.expectShown("header .chip", "Door open", false, "the door chip goes when the feed ends");
      await c.expectText(".today .total", "5 scoops · 2.5 oz of 4 planned", "the total counts the new feed");
      ok((await c.texts(".row .sub")).some((s) => s === "2 scoops · 1.0 oz · From the card"), "today lists the feed from the card");

      await c.press("stepper.minus.hold", STEP, "Lower scoops");
      await c.expectText(SCOOPS, "1 scoop≈0.5 oz", "− gives 1 scoop");
      await c.hold("stepper.plus.hold", STEP, "Raise scoops", 1400);
      await c.expectText(SCOOPS, "5 scoops≈2.5 oz", "holding + runs up to the most scoops");
      ok(await c.disabled(STEP, "Raise scoops"), "+ is off at the most scoops");
      await c.hold("stepper.minus.hold", STEP, "Lower scoops", 450);
      await c.expectText(SCOOPS, "3 scoops≈1.5 oz", "holding − repeats after 400 ms");
      await c.touchCancel("stepper.cancel", STEP, "Raise scoops", 300);
      await c.expectText(SCOOPS, "4 scoops≈2.0 oz", "a touch steps once");
      await sleep(600);
      await c.expectText(SCOOPS, "4 scoops≈2.0 oz", "a cancelled touch stops the repeat");
      await c.keyOn("stepper.minus.key", STEP, "Lower scoops", "Enter");
      await c.expectText(SCOOPS, "3 scoops≈1.5 oz", "Enter steps once");
      await c.keyOn("stepper.plus.key", STEP, "Raise scoops", " ");
      await c.expectText(SCOOPS, "4 scoops≈2.0 oz", "Space steps once");
      await c.expectCommands([], "the stepper alone");

      // A double tap sends one feed: the button waits while Home Assistant answers.
      await c.doubleTap("hero.feed", FEED, "Feed now", 200);
      const feeds = (await c.commands()).filter((m) => m.type === "petkit_feeder/feed");
      eq(feeds.length, 1, "a double tap on Feed now sends one feed");
      await c.page.until("!t.has('.feeding-title')", 4000);

      await c.page.eval(`sim.failNext.set("petkit_feeder/feed", { code: "busy", message: "busy" })`);
      await c.press("hero.feed", FEED, "Feed now");
      await c.commands();
      await c.expectText(".hero .error", "A feed is running. Try again when it ends.", "busy shows inline");

      await c.push("f.feeder.online = false");
      ok(await c.disabled(FEED, "Feed now"), "Feed now is off while the feeder is offline");
      await c.expectText(".hero .note", "The feeder is offline. Feed now works when it is back.", "offline shows inline");
      await c.expectShown("header .chip", "Offline", true, "the header shows Offline");
      await c.push("f.feeder.online = true");
      await c.page.eval(`sim.failNext.set("petkit_feeder/feed", { code: "offline", message: "offline" })`);
      await c.press("hero.feed", FEED, "Feed now");
      await c.commands();
      await c.expectText(".hero .error", "The feeder is offline. Check its power and Wi-Fi.", "a refused feed for offline shows inline");
    },
  },
  {
    name: "today skip",
    query: "latency=20",
    async run(c) {
      await c.commands();
      eq(
        await c.texts(".row .time"),
        ["7:00 AM", "10:15 AM", "12:00 PM", "6:00 PM", "9:30 PM"],
        "today in time order; the snack (Mon, Wed, Fri) is not today",
      );
      eq(
        await c.texts(".row .status"),
        ["Fed 7:00 AM", "Fed 10:15 AM", "Fed 12:00 PM", "Upcoming", "Off today"],
        "the status of each row",
      );
      await c.expectText(".today .total", "3 scoops · 1.5 oz of 4 planned", "today's total");
      await c.press("today.skip", `${ROW("meal:dinner")} .skip`, "Skip");
      await c.expectCommands([{ type: "petkit_feeder/skip_meal", meal_id: "dinner", skip: true }], "Skip");
      await c.expectText(`${ROW("meal:dinner")} .status`, "Skipped", "the meal shows Skipped");
      await c.expectText(".today .total", "3 scoops · 1.5 oz of 2 planned", "a skipped meal is not planned");
      await c.expectText(".next-title", "Breakfast", "the next meal is tomorrow's breakfast");
      await c.press("today.unskip", `${ROW("meal:dinner")} .skip`, "Unskip");
      await c.expectCommands([{ type: "petkit_feeder/skip_meal", meal_id: "dinner", skip: false }], "Unskip");
      await c.expectText(`${ROW("meal:dinner")} .status`, "Upcoming", "the meal is upcoming again");

      // A fast answer turns Skip into Unskip under the finger: the second tap is dropped.
      await c.doubleTap("today.skip", `${ROW("meal:dinner")} .skip`, "Skip", 20);
      await c.expectCommands([{ type: "petkit_feeder/skip_meal", meal_id: "dinner", skip: true }], "a double tap on Skip");
      await c.expectText(`${ROW("meal:dinner")} .status`, "Skipped", "still skipped after a double tap");
      await c.press("today.unskip", `${ROW("meal:dinner")} .skip`, "Unskip");
      await c.commands();
      ok(!(await c.has(`${ROW("meal:breakfast")} .skip`)), "a fed meal has no Skip");

      // A meal added after its time today (on another screen) runs first tomorrow.
      await c.push(
        `f.apply({ type: "petkit_feeder/save_meal", time: "09:00", scoops: 1, days: [${EVERY}], enabled: true, label: "Second breakfast" })`,
      );
      const added = await c.page.eval<string>(`sim.feeder.meals.find((m) => m.label === "Second breakfast").id`);
      await c.expectText(`${ROW(`meal:${added}`)} .status`, "Starts tomorrow", "a meal added after its time starts tomorrow");
      ok(!(await c.has(`${ROW(`meal:${added}`)} .skip`)), "it has no Skip today");
      await c.expectText(".next-title", "Dinner", "the next meal is still dinner");
    },
  },
  {
    name: "alerts",
    query: "scene=failed&latency=20",
    async run(c) {
      await c.commands();
      const ids = await c.page.eval<string[]>("sim.feeder.alerts.map((a) => a.id)");
      eq(await c.texts(".alert-title"), ["Meal missed12:15 PM", "Feed failed7:01 AM"], "alerts, newest first, with their time");
      await c.expectShown(".alert-all .pill", "Dismiss all", true, "Dismiss all with two dismissible alerts");
      await c.expectText(`${ROW("meal:breakfast")} .status`, "Failed", "the failed meal");
      await c.expectText(`${ROW("meal:breakfast")} .flag`, "The feeder did not confirm it. Check the bowl.", "why it failed");
      await c.expectText(`${ROW("meal:lunch")} .status`, "Missed", "the missed meal");
      await c.press("alert.dismiss", ".alert .pill", "Dismiss");
      await c.expectCommands([{ type: "petkit_feeder/dismiss_alert", alert_id: ids[0] }], "Dismiss");
      eq(await c.texts(".alert-title"), ["Feed failed7:01 AM"], "the other alert stays");
      await c.expectShown(".alert-all .pill", "Dismiss all", false, "no Dismiss all for one alert");

      await c.push(`f.alert("meal_missed", "m2"); f.alert("food_low", "low")`);
      eq((await c.texts(".alert .pill")).length, 2, "food_low has no Dismiss: it clears by itself");
      await c.press("alert.dismissAll", ".alert-all .pill", "Dismiss all");
      await c.expectCommands([{ type: "petkit_feeder/dismiss_alert" }], "Dismiss all");
      eq(await c.texts(".alert-title .alert-at"), ["2:20 PM"], "only the food alert stays");

      // A fast answer moves the next alert up under the finger: the second tap is dropped.
      await c.push(`f.alert("feed_failed", "x1"); f.alert("feed_failed", "x2")`);
      await c.doubleTap("alert.dismiss", ".alert .pill", "Dismiss", 20);
      eq((await c.commands()).length, 1, "a double tap dismisses one alert");
      eq((await c.texts(".alert .pill")).length, 1, "the next alert stays");
    },
  },
  {
    name: "history",
    query: "latency=20",
    async run(c) {
      await c.commands();
      eq((await c.texts(".day")).length, 14, "14 days");
      await c.expectText(".hint", "Average 4.8 scoops a day. Tap a day to see its feeds.", "the average of the days before today");
      await c.press("history.day", '.day[data-date="2026-12-22"]');
      await c.expectCommands([{ type: "petkit_feeder/feeds", date: "2026-12-22" }], "a day's feeds");
      await c.expectText(".detail-title", "Tuesday, December 22", "the day's title");
      await c.expectText(".detail-sub", "6 scoops · 3.0 oz · 4 from meals · 2 extra", "the day's totals");
      eq(await c.texts(".feed .time"), ["7:00 AM", "12:00 PM", "6:00 PM", "7:45 PM"], "the day's feeds, oldest first");
      ok((await c.texts(".feed .src")).includes("Automation"), "an automation's feed says so");
      await c.press("history.day", '.day[data-date="2026-12-20"]');
      await c.expectCommands([{ type: "petkit_feeder/feeds", date: "2026-12-20" }], "another day");
      ok((await c.text(".detail-sub")).endsWith("1 failed"), "a day with a failed feed");
      ok((await c.texts(".feed .flag")).includes("The feeder did not confirm it. Check the bowl."), "the failed feed");
      await c.press("history.day", '.day[data-date="2026-12-20"]');
      await c.expectShown(".detail", undefined, false, "a second tap on the day closes it");
      await c.press("history.day", '.day[data-date="2026-12-24"]');
      await c.commands();
      await c.press("history.close", ".detail .close", "Close day");
      await c.expectShown(".detail", undefined, false, "the close button closes the day");
      await c.expectCommands([], "closing a day");
    },
  },
  {
    name: "schedule",
    query: "latency=20",
    async run(c) {
      await c.commands();
      await c.press("header.schedule", "header .pill", "Schedule");
      eq(await c.texts(".meal .time"), ["7:00 AM", "12:00 PM", "4:00 PM", "6:00 PM", "9:30 PM"], "the meals, by time");
      eq(
        await c.texts(".meal .sub"),
        [
          "1 scoop · 0.5 oz · Every day",
          "1 scoop · 0.5 oz · Every day",
          "1 scoop · 0.5 oz · Mon, Wed, Fri",
          "2 scoops · 1.0 oz · Every day",
          "1 scoop · 0.5 oz · Every day",
        ],
        "amount and days of each meal",
      );
      await c.press("schedule.master", ".top .switch", "Schedule on");
      await c.expectCommands([{ type: "petkit_feeder/set_schedule_enabled", enabled: false }], "pause the schedule");
      await c.expectText(".master-label", "Paused", "the schedule shows paused");
      await c.press("schedule.master", ".top .switch", "Schedule on");
      await c.expectCommands([{ type: "petkit_feeder/set_schedule_enabled", enabled: true }], "resume the schedule");

      await c.press("schedule.mealSwitch", MEAL_SWITCH, "Dinner at 6:00 PM on");
      await c.expectCommands(
        [{ type: "petkit_feeder/save_meal", meal_id: "dinner", time: "18:00", scoops: 2, days: EVERY, enabled: false, label: "Dinner" }],
        "switch a meal off",
      );
      eq(await c.page.eval(`t.find(".meal .switch", "Dinner at 6:00 PM on").getAttribute("aria-checked")`), "false", "the meal is off");
      await c.press("schedule.mealSwitch", MEAL_SWITCH, "Dinner at 6:00 PM on");
      await c.commands();

      await c.press("schedule.open", MEAL_OPEN, "Change Dinner at 6:00 PM");
      await c.expectText(".form h2", "Change Dinner", "the form of the meal");
      await c.expectText(".clock", "6:00 PM", "its time");
      await c.press("stepper.plus.hold", STEP, "Raise hour");
      await c.expectText(".clock", "7:00 PM", "+ hour");
      await c.press("stepper.minus.hold", STEP, "Lower minutes");
      await c.expectText(".clock", "7:55 PM", "− minutes wraps in the hour");
      await c.press("form.am", ".seg .chip", "AM");
      await c.expectText(".clock", "7:55 AM", "AM");
      await c.press("form.pm", ".seg .chip", "PM");
      await c.expectText(".clock", "7:55 PM", "PM");
      await c.press("stepper.plus.hold", STEP, "Raise meal scoops");
      await c.expectText('.stepper .value[aria-label="meal scoops"]', "3 scoops1.5 oz", "+ scoops with the weight");
      await c.press("form.day", DAY, "Sun");
      await c.type("form.label", 'input[type="text"]', "Supper");
      await c.press("form.enabled", ".field .switch", "Meal on");
      await c.expectText(".field.row .hint", "Kept, but not fed.", "the meal switched off in the form");
      await c.press("form.enabled", ".field .switch", "Meal on");
      await c.expectCommands([], "changing the form");
      await c.press("form.save", SAVE, "Save");
      await c.expectCommands(
        [{ type: "petkit_feeder/save_meal", time: "19:55", scoops: 3, days: [0, 1, 2, 3, 4, 5], enabled: true, label: "Supper", meal_id: "dinner" }],
        "save the meal",
      );
      ok((await c.texts(".meal .title")).includes("Supper"), "the list shows the saved meal");
      eq(await c.texts(".meal .time"), ["7:00 AM", "12:00 PM", "4:00 PM", "7:55 PM", "9:30 PM"], "the list keeps time order");

      await c.press("schedule.add", ".add", "Add meal");
      await c.expectText(".form h2", "New meal", "the form for a new meal");
      for (const d of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) await c.press("form.day", DAY, d);
      ok(await c.disabled(SAVE, "Add meal"), "no days: Add meal is off");
      await c.expectText(".hint.warn", "Pick at least one day.", "the form asks for a day");
      await c.press("form.day", DAY, "Sat");
      await c.press("form.day", DAY, "Sun");
      await c.type("form.label", 'input[type="text"]', "Weekend brunch");
      await c.page.eval(`sim.failNext.set("petkit_feeder/save_meal", { code: "invalid", message: "Bad meal." })`);
      await c.press("form.save", SAVE, "Add meal");
      await c.commands();
      await c.expectText(".form .error", "Bad meal.", "a refused meal keeps the form open with the reason");
      await c.press("form.save", SAVE, "Add meal");
      await c.expectCommands(
        [{ type: "petkit_feeder/save_meal", time: "08:00", scoops: 1, days: [5, 6], enabled: true, label: "Weekend brunch" }],
        "add a meal",
      );
      ok((await c.texts(".meal .sub")).includes("1 scoop · 0.5 oz · Weekends"), "the new meal is in the list");

      const id = await c.page.eval<string>(`sim.feeder.meals.find((m) => m.label === "Weekend brunch").id`);
      await c.press("schedule.open", MEAL_OPEN, "Change Weekend brunch at 8:00 AM");
      await c.press("form.delete", ".delete", "Delete");
      await c.expectText(".confirm-text", "Delete Weekend brunch at 8:00 AM?", "delete asks first");
      await c.press("form.keep", ".footer .pill", "Keep");
      await c.expectShown(".confirm-text", undefined, false, "Keep cancels");
      await c.press("form.delete", ".delete", "Delete");
      await c.press("form.confirmDelete", ".footer .pill.danger", "Delete meal");
      await c.expectCommands([{ type: "petkit_feeder/delete_meal", meal_id: id }], "delete the meal");
      ok(!(await c.texts(".meal .title")).includes("Weekend brunch"), "the deleted meal is gone");

      await c.press("schedule.open", MEAL_OPEN, "Change Breakfast at 7:00 AM");
      await c.press("stepper.plus.hold", STEP, "Raise hour");
      await c.press("form.back", FORM_BACK, "Back");
      await c.expectCommands([], "Back drops the change");
      eq((await c.texts(".meal .time"))[0], "7:00 AM", "the meal is unchanged");

      // The meal in the form is deleted on another screen.
      await c.press("schedule.open", MEAL_OPEN, "Change Breakfast at 7:00 AM");
      await c.push(`f.meals = f.meals.filter((m) => m.id !== "breakfast")`);
      await c.expectText(".sheet .error", "That meal was deleted on another screen.", "the form closes with a note");
      await c.press("schedule.close", SHEET_CLOSE, "Close");
      await c.expectShown("petkit-feed-panel", undefined, true, "the main view is back");
    },
  },
  {
    name: "schedule 24h full",
    query: "scene=perf&tf=24&unit=g&latency=20",
    async run(c) {
      await c.press("header.schedule", "header .pill", "Schedule");
      eq((await c.texts(".meal")).length, 12, "12 meals");
      ok(await c.disabled(".add", "Add meal"), "Add meal is off at 12 meals");
      await c.expectText(".footer .hint", "12 meals is the most the feeder keeps.", "why Add meal is off");
      await c.press("schedule.open", MEAL_OPEN, "Change Brunch at 04:15");
      await c.expectText(".clock", "04:15", "a 24-hour clock");
      await c.expectShown(".seg", undefined, false, "no AM and PM on a 24-hour clock");
      await c.expectText('.stepper .value[aria-label="meal scoops"]', "3 scoops42 g", "weights in grams");
      await c.press("form.back", FORM_BACK, "Back");
      await c.press("schedule.close", SHEET_CLOSE, "Close");
    },
  },
  {
    name: "settings",
    query: "latency=20",
    async run(c) {
      await c.commands();
      await c.press("header.settings", "header .icon-btn", "Settings");
      await c.expectText('.stepper .value[aria-label="amount per scoop"]', "0.5 oz", "the amount per scoop in ounces");
      await c.type("settings.name", 'input[type="text"]', "Mochi");
      await c.press("stepper.plus.hold", STEP, "Raise amount per scoop");
      await c.press("stepper.plus.hold", STEP, "Raise amount per scoop");
      await c.expectText('.stepper .value[aria-label="amount per scoop"]', "0.7 oz", "+ steps 0.1 oz");
      await c.press("settings.save", SAVE, "Save");
      await c.expectCommands([{ type: "petkit_feeder/set_settings", pet_name: "Mochi", grams_per_scoop: 19.8 }], "Save");
      await c.expectText("header h2", "Mochi", "the header shows the new name");
      await c.expectShown("petkit-settings", undefined, false, "Save closes the sheet");
      await c.expectText(".next-detail", "6:00 PM · 2 scoops · 1.4 oz", "weights use the new amount");

      await c.press("header.settings", "header .icon-btn", "Settings");
      await c.press("settings.button", ".switch", "Feeder button feeds");
      await c.expectCommands([{ type: "petkit_feeder/set_button_enabled", enabled: false }], "turn the feeder's button off");
      await c.expectText(".field.row .hint", "The button on the feeder does nothing.", "the button is off");
      await c.page.eval(`sim.failNext.set("petkit_feeder/set_settings", { code: "invalid", message: "Too long." })`);
      await c.press("settings.save", SAVE, "Save");
      await c.expectCommands([{ type: "petkit_feeder/set_settings", pet_name: "Mochi" }], "Save without a new amount keeps the grams");
      await c.expectText(".sheet .error", "Too long.", "a refused save keeps the sheet open");
      await c.press("settings.close", SHEET_CLOSE, "Close");
      await c.expectCommands([], "Close");
      await c.expectShown("petkit-feed-panel", undefined, true, "the main view is back");
    },
  },
  {
    name: "settings grams",
    query: "scene=empty&unit=g&latency=20",
    async run(c) {
      await c.press("header.settings", "header .icon-btn", "Settings");
      await c.expectShown(".switch", "Feeder button feeds", false, "no button switch when the feeder has none");
      await c.press("stepper.minus.hold", STEP, "Lower amount per scoop");
      await c.expectText('.stepper .value[aria-label="amount per scoop"]', "13 g", "− steps 1 g");
      await c.commands();
      await c.press("settings.save", SAVE, "Save");
      await c.expectCommands([{ type: "petkit_feeder/set_settings", pet_name: "", grams_per_scoop: 13 }], "Save in grams");
    },
  },
  {
    name: "hero",
    query: "scene=paused&latency=20",
    async run(c) {
      await c.commands();
      await c.expectText(".next-title", "Schedule paused", "the hero says the schedule is paused");
      await c.expectText(`${ROW("meal:dinner")} .status`, "Paused", "today shows the paused meal");
      await c.press("hero.resume", ".next .pill", "Resume schedule");
      await c.expectCommands([{ type: "petkit_feeder/set_schedule_enabled", enabled: true }], "Resume schedule");
      await c.expectText(".next-title", "Dinner", "the next meal is back");

      await c.push("f.meals.forEach((m) => (m.enabled = false))");
      await c.expectText(".next-title", "No meals on", "every meal is off");
      await c.press("hero.schedule", ".next .pill", "Open schedule");
      await c.expectShown(".sheet .meals", undefined, true, "Open schedule shows the list");
      await c.press("schedule.close", SHEET_CLOSE, "Close");

      await c.push("f.meals = []");
      await c.expectText(".next-title", "No meals", "no meals");
      await c.press("hero.schedule", ".next .pill", "Add a meal");
      await c.expectText(".form h2", "New meal", "Add a meal opens the form");
      await c.press("form.back", FORM_BACK, "Back");
      await c.expectShown(".empty", "No meals yet. Add the first one.", true, "Back shows the empty list");
      await c.expectCommands([], "opening the schedule");
    },
  },
  {
    name: "offline and reconnect",
    query: "scene=alerts&latency=20",
    async run(c) {
      eq(await c.texts(".alert-title"), ["Feeder offline2:18 PM", "Food low9:03 AM"], "offline and food-low alerts");
      eq((await c.texts(".alert .pill")).length, 0, "neither can be dismissed");
      eq(await c.texts("header .chip"), ["Offline", "Battery 5.6 V", "Food low since 9:02 AM"], "the header chips");
      await c.expectText(`${ROW("meal:afternoon")} .status`, "Waiting for feeder", "the meal waits for the feeder");
      await c.expectText(".countdown", "due now", "the hero says the waiting meal is due");
      ok((await c.texts(".flag")).includes("Food was low: the bowl may have less."), "a feed while food was low says so");

      await c.page.eval("sim.reconnect()");
      await c.page.until("sim.subscribers === 1", 2000);
      await c.push("f.feeder.online = true");
      await c.expectText("header .chip", "Online", "snapshots show after a reconnect");

      await c.page.eval("sim.reconnect(1)");
      await c.page.until("sim.subscribers === 0 && sim.card.shadowRoot.querySelector('.msg')", 2000);
      await c.expectText(".msg", "Petkit Feeder is not set up. Add it in Settings → Devices & services.", "the card says the integration is not loaded");
      await c.page.until("sim.subscribers === 1", 8000);
      await c.push("f.feeder.online = false");
      await c.expectText("header .chip", "Offline", "the card subscribes again once the integration is loaded");
      eq(await c.page.eval("sim.subscribers"), 1, "one subscription, not two");
    },
  },
];

const VIEWPORTS = [
  { name: "tablet 1280×800", width: 1280, height: 800, mobile: false },
  { name: "phone 390×844", width: 390, height: 844, mobile: true },
];

async function main(): Promise<number> {
  const filter = process.argv[2];
  const found: Binding[] = await bindings(`${import.meta.dir}/../src`);
  const server = serve();
  const page = await Page.open();
  const failures: string[] = [];
  try {
    for (const vp of VIEWPORTS) {
      await page.viewport(vp.width, vp.height, vp.mobile);
      for (const s of scenarios) {
        if (filter && !s.name.includes(filter)) continue;
        const label = `${s.name} @ ${vp.name}`;
        const started = performance.now();
        try {
          await page.load(server.url, s.query);
          await s.run(new Card(page));
          console.log(`ok    ${label}  ${Math.round(performance.now() - started)} ms`);
        } catch (err) {
          const text = err instanceof Check ? err.message : String((err as Error).stack ?? err);
          failures.push(`${label}: ${text}`);
          console.log(`FAIL  ${label}\n      ${text}`);
        }
      }
    }
  } finally {
    page.close();
    server.stop();
    await closeBrowser();
  }

  // Coverage: every binding has a control, every control was pressed.
  const keys = new Set(found.map((b) => b.key));
  for (const b of found) if (!CONTROLS[b.key]) failures.push(`uncovered: ${b.key} (src line ${b.line}); add a scenario and a CONTROLS entry`);
  for (const key of Object.keys(CONTROLS)) if (!keys.has(key)) failures.push(`stale CONTROLS entry: ${key}`);
  if (!filter) {
    for (const control of new Set(Object.values(CONTROLS))) if (!pressed.has(control)) failures.push(`never pressed: ${control}`);
  }
  console.log(`\n${found.length} bindings, ${new Set(Object.values(CONTROLS)).size} controls, ${pressed.size} pressed`);
  if (failures.length) {
    console.log(`\n${failures.length} failure(s):\n${failures.map((x) => `- ${x}`).join("\n")}`);
    return 1;
  }
  console.log("All controls pass.");
  return 0;
}

process.exit(await main());
