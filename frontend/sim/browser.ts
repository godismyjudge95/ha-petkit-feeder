// The preview page in agent-browser's Chrome, driven over the DevTools
// protocol: real mouse and key input (hit testing, pointer capture, focus),
// viewports, CPU throttling and screenshots. Used by sim/buttons.ts,
// sim/perf.ts and sim/shots.ts. The page runs in America/Chicago, so the
// preview's day and times are the same on every machine.
import { join } from "node:path";

const SESSION = "petkit-feeder-sim";
const SIM_DIR = import.meta.dir;
export const TIME_ZONE = "America/Chicago";

/** Serves sim/ on a free port. */
export function serve(): { url: string; stop(): void } {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const path = new URL(req.url).pathname;
      const file = Bun.file(join(SIM_DIR, path === "/" ? "index.html" : path));
      return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
    },
  });
  return { url: `http://127.0.0.1:${server.port}/`, stop: () => server.stop(true) };
}

async function agentBrowser(...args: string[]): Promise<string> {
  const proc = Bun.spawn(["agent-browser", "--session", SESSION, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (code !== 0) throw new Error(`agent-browser ${args.join(" ")}: ${err || out}`);
  return out.trim();
}

export async function closeBrowser(): Promise<void> {
  await agentBrowser("close").catch(() => undefined);
}

type Pending = { resolve(v: unknown): void; reject(e: Error): void };

export class Page {
  private id = 0;
  private pending = new Map<number, Pending>();

  private constructor(
    private ws: WebSocket,
    private sessionId: string,
  ) {}

  /** Opens the page's own tab in the agent-browser session and attaches to it. */
  static async open(): Promise<Page> {
    await agentBrowser("open", "about:blank");
    const cdp = (await agentBrowser("get", "cdp-url")).split("\n").at(-1)!;
    const ws = new WebSocket(cdp);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error(`Cannot reach ${cdp}`));
    });
    const page = new Page(ws, "");
    ws.onmessage = (e) => {
      const msg = JSON.parse(String(e.data));
      const p = msg.id !== undefined ? page.pending.get(msg.id) : undefined;
      if (!p) return;
      page.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    };
    const { targetInfos } = (await page.send("Target.getTargets")) as { targetInfos: { targetId: string; type: string; url: string }[] };
    const target = targetInfos.find((t) => t.type === "page" && t.url === "about:blank") ?? targetInfos.find((t) => t.type === "page")!;
    const { sessionId } = (await page.send("Target.attachToTarget", { targetId: target.targetId, flatten: true })) as { sessionId: string };
    page.sessionId = sessionId;
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Emulation.setTimezoneOverride", { timezoneId: TIME_ZONE });
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: PAGE_HELPERS });
    return page;
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = ++this.id;
    const message: Record<string, unknown> = { id, method, params };
    if (this.sessionId) message.sessionId = this.sessionId;
    this.ws.send(JSON.stringify(message));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  /** Runs an expression in the page (awaiting a promise) and returns its value. */
  async eval<T = unknown>(expression: string): Promise<T> {
    const r = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result: { value?: T };
      exceptionDetails?: { exception?: { description?: string }; text: string };
    };
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value as T;
  }

  async viewport(width: number, height: number, mobile = false): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  }

  async throttle(rate: number): Promise<void> {
    await this.send("Emulation.setCPUThrottlingRate", { rate });
  }

  /** Loads the preview with URL options and waits for the card's first snapshot and its daily totals. */
  async load(base: string, query: string): Promise<void> {
    await this.send("Page.navigate", { url: `${base}index.html?${query}` });
    await this.until("window.sim && t.all('petkit-feed-panel, petkit-schedule, petkit-settings').length > 0 && sim.calls.some(c => c.message.type === 'petkit_feeder/history' && c.answeredAt)", 10000);
    await this.settle();
  }

  /** A PNG of the viewport, or of the whole page with `full`. */
  async screenshot(path: string, full = false): Promise<void> {
    let clip: Record<string, number> | undefined;
    if (full) {
      const size = await this.eval<{ w: number; h: number }>("({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight })");
      clip = { x: 0, y: 0, width: size.w, height: size.h, scale: 1 };
    }
    const { data } = (await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full, ...(clip ? { clip } : {}) })) as { data: string };
    await Bun.write(path, Buffer.from(data, "base64"));
  }

  /** Waits until a page expression is true, checking every frame. */
  async until(expression: string, timeout = 3000): Promise<void> {
    const ok = await this.eval<boolean>(`new Promise((resolve) => {
      const end = performance.now() + ${timeout};
      const check = () => {
        let v = false;
        try { v = !!(${expression}); } catch {}
        if (v) resolve(true);
        else if (performance.now() > end) resolve(false);
        else requestAnimationFrame(check);
      };
      check();
    })`);
    if (!ok) throw new Error(`Timed out waiting for: ${expression}`);
  }

  /** Two frames: Lit has rendered what the last event changed. */
  settle(): Promise<unknown> {
    return this.eval("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
  }

  /** The centre of a control, scrolled into view, after a check that a tap there reaches it. */
  async point(selector: string, text?: string): Promise<{ x: number; y: number }> {
    const r = await this.eval<{ x: number; y: number } | string>(`t.point(${JSON.stringify(selector)}, ${JSON.stringify(text ?? null)})`);
    if (typeof r === "string") throw new Error(r);
    return r;
  }

  private buttonDown = false;

  async mouse(type: "mouseMoved" | "mousePressed" | "mouseReleased", x: number, y: number, clickCount = 1): Promise<void> {
    if (type !== "mouseMoved") this.buttonDown = type === "mousePressed";
    await this.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: type === "mouseMoved" && !this.buttonDown ? "none" : "left",
      buttons: this.buttonDown ? 1 : 0,
      clickCount,
    });
  }

  async touch(type: "touchStart" | "touchEnd" | "touchCancel", x: number, y: number): Promise<void> {
    await this.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchStart" ? [{ x, y }] : [] });
  }

  async click(selector: string, text?: string, clickCount = 1): Promise<void> {
    const { x, y } = await this.point(selector, text);
    await this.mouse("mouseMoved", x, y);
    await this.mouse("mousePressed", x, y, clickCount);
    await this.mouse("mouseReleased", x, y, clickCount);
  }

  async key(key: "Enter" | " "): Promise<void> {
    const named = key === "Enter" ? { key, code: "Enter", windowsVirtualKeyCode: 13, text: "\r" } : { key, code: "Space", windowsVirtualKeyCode: 32, text: " " };
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", ...named });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...named, text: undefined });
  }

  async insertText(text: string): Promise<void> {
    await this.send("Input.insertText", { text });
  }

  close(): void {
    this.ws.close();
  }
}

// Installed in the page before its scripts: deep queries through the card's
// shadow roots, hit tests, and a log of key presses.
const PAGE_HELPERS = `
(() => {
  function* walk(root) {
    for (const el of root.querySelectorAll("*")) {
      yield el;
      if (el.shadowRoot) yield* walk(el.shadowRoot);
    }
  }
  const norm = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const label = (el) => norm(el.getAttribute("aria-label") || el.textContent);
  // The element a tap at (x, y) lands on, through shadow roots.
  function hit(x, y) {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }
  function within(node, target) {
    for (let n = node; n; n = n.parentNode || n.host) if (n === target) return true;
    return false;
  }
  const keys = [];
  addEventListener("keydown", (e) => keys.push({ key: e.key, prevented: e.defaultPrevented }));
  window.t = {
    keys,
    all: (sel) => [...walk(document)].filter((el) => el.matches(sel) && visible(el)),
    // With text: the aria-label, the whole text, or the text of one child is exactly it.
    find(sel, text) {
      return t.all(sel).find((el) => text === null || text === undefined || label(el) === text || norm(el.textContent) === text
        || [...el.children].some((c) => norm(c.textContent) === text));
    },
    has: (sel, text) => !!t.find(sel, text),
    text: (sel) => norm(t.find(sel)?.textContent),
    texts: (sel) => t.all(sel).map((el) => norm(el.textContent)),
    point(sel, text) {
      const el = t.find(sel, text);
      if (!el) return "No control " + sel + (text ? " '" + text + "'" : "") + ". On screen: " + t.all("button").map(label).join(" | ");
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const at = hit(x, y);
      if (!within(at, el)) return "A tap on " + sel + (text ? " '" + text + "'" : "") + " lands on " + (at ? at.tagName + "." + at.className : "nothing");
      return { x, y };
    },
    // Moves keyboard focus to a control inside a shadow root, as Tab would.
    focus(sel, text) {
      const el = t.find(sel, text);
      if (!el) throw new Error("No control " + sel);
      el.focus();
      return true;
    },
    focused() {
      let el = document.activeElement;
      while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      return el ? label(el) : "";
    },
  };
})();
`;
