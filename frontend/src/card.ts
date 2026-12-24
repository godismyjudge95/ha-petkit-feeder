import { LitElement, type TemplateResult, css, html, nothing } from "lit";
import { alertBanner, alertStyles } from "./alerts";
import { defineElement } from "./define";
import { feedError, timeline, todayTotal, wsError } from "./feeder";
import { Format } from "./format";
import { trackHeaderHeight } from "./ha-header";
import type { HomeAssistant } from "./ha-types";
import "./hero";
import "./history";
import "./schedule-sheet";
import "./settings-sheet";
import { shared, tokens } from "./styles";
import { guardTaps } from "./tap-guard";
import { todayList, todayStyles } from "./today";
import type { AlertView, DayTotal, FeedView, MealView, Snapshot } from "./types";

declare const __CARD_VERSION__: string;

interface CardConfig {
  type: string;
}

/** How soon to ask again when the integration is not loaded yet (Home Assistant starting). */
const RETRY_MS = 5000;

const HISTORY_DAYS = 14;

const now = () => Date.now() / 1000;

type Sheet = { kind: "schedule"; adding: boolean } | { kind: "settings" };

class PetkitFeederCard extends LitElement {
  static version = __CARD_VERSION__;
  private _hass?: HomeAssistant;
  private _unsubscribe?: Promise<() => Promise<void>>;
  private _snapshot: Snapshot | null = null;
  private _fmt = new Format(undefined, Intl.DateTimeFormat().resolvedOptions().timeZone);
  private _fmtKey = "";
  private _days: DayTotal[] | null = null;
  private _daysError = "";
  /** What the loaded totals were built from: a change of it loads them again. */
  private _daysKey = "";
  private _daysLoading = false;
  private _selected: string | null = null;
  private _feeds: FeedView[] | null = null;
  private _feedsError = "";
  private _sheet: Sheet | null = null;
  /** Commands on their way, by what they act on: "feed", "resume", "alert:<id>", "alerts", "skip:<meal>". */
  private _pending: ReadonlySet<string> = new Set();
  private _feedError = "";
  private _now = now();
  private _timer?: ReturnType<typeof setInterval>;
  private _period = 0;
  private _notice = "";
  private _noticeTimer?: ReturnType<typeof setTimeout>;
  private _error = "";

  static override properties = {
    _snapshot: { state: true },
    _fmt: { state: true },
    _days: { state: true },
    _daysError: { state: true },
    _selected: { state: true },
    _feeds: { state: true },
    _feedsError: { state: true },
    _sheet: { state: true },
    _pending: { state: true },
    _feedError: { state: true },
    _now: { state: true },
    _notice: { state: true },
    _error: { state: true },
  };

  // `hass` changes on every state change in Home Assistant. The card renders
  // from its own subscription, so this only keeps the connection and the locale.
  set hass(hass: HomeAssistant) {
    this._hass = hass;
    const l = hass.locale;
    const key = [l?.language, l?.time_format, l?.number_format, hass.config?.time_zone].join("|");
    if (key !== this._fmtKey) {
      this._fmtKey = key;
      this._fmt = new Format(l, hass.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone);
    }
    this._subscribe();
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  setConfig(config: CardConfig): void {
    if (!config) throw new Error("Invalid configuration");
  }

  getCardSize(): number {
    return 10;
  }

  getGridOptions(): Record<string, unknown> {
    return { columns: "full", min_columns: 6 };
  }

  static getStubConfig(): CardConfig {
    return { type: "custom:petkit-feeder-card" };
  }

  private _stopHeaderTracking?: () => void;
  private _stopTapGuard?: () => void;
  private _retryTimer?: ReturnType<typeof setTimeout>;
  private _listening?: HomeAssistant["connection"];

  set isPanel(panel: boolean) {
    this.toggleAttribute("panel", panel);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._stopHeaderTracking = trackHeaderHeight(this);
    this._stopTapGuard = guardTaps(this);
    this._subscribe();
    this._syncTimer();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopHeaderTracking?.();
    this._stopTapGuard?.();
    this._unsubscribe?.then((unsubscribe) => unsubscribe()).catch(() => undefined);
    this._unsubscribe = undefined;
    clearTimeout(this._retryTimer);
    this._listening?.removeEventListener("ready", this._onReconnect);
    this._listening = undefined;
    clearInterval(this._timer);
    this._timer = undefined;
    this._period = 0;
  }

  // The card subscribes again itself after a reconnect: the library's own
  // resubscribe drops its error, and after a Home Assistant restart the
  // integration may not be loaded yet, so the card would stop updating.
  private _subscribe(): void {
    if (!this._hass || !this.isConnected || this._unsubscribe) return;
    const connection = this._hass.connection;
    if (this._listening !== connection) {
      this._listening?.removeEventListener("ready", this._onReconnect);
      connection.addEventListener("ready", this._onReconnect);
      this._listening = connection;
    }
    clearTimeout(this._retryTimer);
    const subscription = connection.subscribeMessage<Snapshot>((s) => this._onSnapshot(s), { type: "petkit_feeder/subscribe" }, { resubscribe: false });
    this._unsubscribe = subscription;
    subscription.catch((err: unknown) => {
      if (this._unsubscribe !== subscription) return;
      this._unsubscribe = undefined;
      const e = wsError(err);
      const notLoaded = e.code === "not_found" || e.code === "unknown_command";
      this._error = notLoaded ? "Petkit Feeder is not set up. Add it in Settings → Devices & services." : e.message;
      if (notLoaded && this.isConnected) this._retryTimer = setTimeout(() => this._subscribe(), RETRY_MS);
    });
  }

  /** The socket is back: the old subscription is gone, and feeds may have been missed. */
  private _onReconnect = (): void => {
    this._unsubscribe = undefined;
    this._daysKey = "";
    this._subscribe();
  };

  private _onSnapshot(snapshot: Snapshot): void {
    this._snapshot = snapshot;
    this._error = "";
    this._now = now();
    if (!snapshot.feeder.online && this._feedError) this._feedError = "";
    this._loadDays(snapshot);
    this._syncTimer();
  }

  // The totals change with a new feed or a new day: load them again then.
  private _loadDays(s: Snapshot): void {
    const t = s.today;
    const key = [t.date, t.scoops, s.recent[0]?.id ?? "", s.recent.filter((f) => f.result === "failed").length, s.alerts.length].join("|");
    if (key === this._daysKey || this._daysLoading || !this._hass) return;
    this._daysKey = key;
    this._daysLoading = true;
    this._hass
      .callWS<{ days: DayTotal[] }>({ type: "petkit_feeder/history", days: HISTORY_DAYS })
      .then((r) => {
        this._days = r.days;
        this._daysError = "";
        if (this._selected === t.date) void this._loadFeeds(t.date);
      })
      .catch((err) => {
        this._daysKey = "";
        if (!this._days) this._daysError = wsError(err).message;
      })
      .finally(() => {
        this._daysLoading = false;
        if (this._snapshot && this._snapshot !== s) this._loadDays(this._snapshot);
      });
  }

  private async _loadFeeds(date: string): Promise<void> {
    if (!this._hass) return;
    try {
      const { feeds } = await this._hass.callWS<{ feeds: FeedView[] }>({ type: "petkit_feeder/feeds", date });
      if (this._selected === date) {
        this._feeds = feeds;
        this._feedsError = "";
      }
    } catch (err) {
      if (this._selected === date) this._feedsError = wsError(err).message;
    }
  }

  private _pick = (e: CustomEvent<string | null>): void => {
    this._selected = e.detail;
    this._feeds = null;
    this._feedsError = "";
    if (e.detail) void this._loadFeeds(e.detail);
  };

  // A 1 s tick while a feed runs; a slow one for "in 3 h 12 min".
  private _syncTimer(): void {
    const period = !this.isConnected ? 0 : this._snapshot?.feeding ? 1000 : 30000;
    if (period === this._period) return;
    clearInterval(this._timer);
    this._timer = period ? setInterval(() => (this._now = now()), period) : undefined;
    this._period = period;
  }

  private _showNotice(text: string): void {
    this._notice = text;
    clearTimeout(this._noticeTimer);
    this._noticeTimer = setTimeout(() => (this._notice = ""), 6000);
  }

  /** Sends a command; true when it is done. `done` codes mean the change is already there. */
  private async _call(message: Record<string, unknown>, done: string[] = []): Promise<boolean> {
    if (!this._hass) return false;
    try {
      await this._hass.callWS(message);
      return true;
    } catch (err) {
      const e = wsError(err);
      if (done.includes(e.code)) return true;
      this._showNotice(e.message);
      return false;
    }
  }

  /**
   * Runs a task once at a time per key. Its buttons show they wait until Home
   * Assistant answers, so a second tap does not send it again.
   */
  private async _once(key: string, task: () => Promise<unknown>): Promise<void> {
    if (this._pending.has(key)) return;
    this._pending = new Set(this._pending).add(key);
    try {
      await task();
    } finally {
      const pending = new Set(this._pending);
      pending.delete(key);
      this._pending = pending;
    }
  }

  /** For the sheets: rejects with a message to keep them open. */
  private _run = async (message: Record<string, unknown>): Promise<void> => {
    if (!this._hass) throw "Home Assistant is offline.";
    try {
      await this._hass.callWS(message);
    } catch (err) {
      throw wsError(err).message;
    }
  };

  private _feed = (e: CustomEvent<number>): void => {
    this._feedError = "";
    void this._once("feed", async () => {
      if (!this._hass) return;
      try {
        await this._hass.callWS({ type: "petkit_feeder/feed", scoops: e.detail });
      } catch (err) {
        const x = wsError(err);
        this._feedError = feedError(x.code, x.message);
      }
    });
  };

  private _resume = (): void => {
    void this._once("resume", () => this._call({ type: "petkit_feeder/set_schedule_enabled", enabled: true }));
  };

  private _skip = (meal: MealView, skip: boolean): void => {
    void this._once(`skip:${meal.id}`, () => this._call({ type: "petkit_feeder/skip_meal", meal_id: meal.id, skip }));
  };

  // not_found: another screen dismissed it first.
  private _dismiss = (alert: AlertView): void => {
    void this._once(`alert:${alert.id}`, () => this._call({ type: "petkit_feeder/dismiss_alert", alert_id: alert.id }, ["not_found"]));
  };

  private _dismissAll = (): void => {
    void this._once("alerts", () => this._call({ type: "petkit_feeder/dismiss_alert" }));
  };

  private _alertBusy = (alert: AlertView | null): boolean =>
    this._pending.has("alerts") || (alert !== null && this._pending.has(`alert:${alert.id}`));

  private _openSheet(sheet: Sheet): void {
    this._sheet = sheet;
    // Opening a sheet on a phone, far down the page, starts it at its top.
    if (this.getBoundingClientRect().top < 0) this.scrollIntoView({ block: "start" });
  }

  protected override render(): TemplateResult {
    const s = this._snapshot;
    return html`<div class="card">
      ${this._header(s)}
      ${s && !this._sheet
        ? alertBanner(s.alerts, this._fmt, this._now, { dismiss: this._dismiss, dismissAll: this._dismissAll, busy: this._alertBusy })
        : nothing}
      ${this._notice
        ? html`<div class="notice" role="status"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>${this._notice}</div>`
        : nothing}
      ${this._error ? html`<div class="msg">${this._error}</div>` : !s ? html`<div class="msg">Loading…</div>` : this._body(s)}
    </div>`;
  }

  private _header(s: Snapshot | null): TemplateResult {
    const f = s?.feeder;
    return html`<header>
      <div class="name">
        <ha-icon icon="mdi:cat"></ha-icon>
        <h2>${s?.settings.pet_name || "Feeder"}</h2>
      </div>
      ${f
        ? html`<div class="chips">
            <span class="chip ${f.online ? "tone-ok" : "tone-bad"}"><span class="led"></span>${f.online ? "Online" : "Offline"}</span>
            ${f.power === "ac"
              ? html`<span class="chip"><ha-icon icon="mdi:power-plug"></ha-icon>AC power</span>`
              : f.power === "battery"
                ? html`<span class="chip tone-warn"><ha-icon icon="mdi:battery"></ha-icon>Battery${f.battery_v !== null ? html` <span class="num">${this._fmt.number(f.battery_v, 1)} V</span>` : nothing}</span>`
                : nothing}
            ${f.food_low === true
              ? html`<span class="chip tone-warn"><ha-icon icon="mdi:alert-outline"></ha-icon>Food low${f.food_low_since !== null ? ` since ${this._fmt.when(f.food_low_since, this._now)}` : ""}</span>`
              : f.food_low === false
                ? html`<span class="chip"><ha-icon icon="mdi:bowl-outline"></ha-icon>Food OK</span>`
                : nothing}
            ${f.door_open ? html`<span class="chip tone-info"><ha-icon icon="mdi:door-open"></ha-icon>Door open</span>` : nothing}
          </div>
          ${this._sheet
            ? nothing
            : html`<div class="actions">
                <button class="pill small" aria-label="Schedule" @click=${() => this._openSheet({ kind: "schedule", adding: false })}>
                  <ha-icon icon="mdi:calendar-clock"></ha-icon><span class="label">Schedule</span>
                </button>
                <button class="icon-btn" aria-label="Settings" @click=${() => this._openSheet({ kind: "settings" })}>
                  <ha-icon icon="mdi:cog-outline"></ha-icon>
                </button>
              </div>`}`
        : nothing}
    </header>`;
  }

  private _body(s: Snapshot): TemplateResult {
    if (this._sheet?.kind === "schedule") {
      return html`<petkit-schedule .meals=${s.meals} .enabled=${s.schedule_enabled} .settings=${s.settings} .fmt=${this._fmt}
        .run=${this._run} .adding=${this._sheet.adding} @close=${() => (this._sheet = null)}></petkit-schedule>`;
    }
    if (this._sheet?.kind === "settings") {
      return html`<petkit-settings .settings=${s.settings} .buttonEnabled=${s.feeder.button_enabled} .fmt=${this._fmt}
        .run=${this._run} @close=${() => (this._sheet = null)} @saved=${() => (this._sheet = null)}></petkit-settings>`;
    }
    return html`<div class="main">
      <div class="col">
        <petkit-feed-panel .snapshot=${s} .fmt=${this._fmt} .now=${this._now} .sending=${this._pending.has("feed")}
          .resuming=${this._pending.has("resume")} .error=${this._feedError} @feed=${this._feed} @resume=${this._resume}
          @schedule=${() => this._openSheet({ kind: "schedule", adding: s.meals.length === 0 })}></petkit-feed-panel>
        ${todayList({
          rows: timeline(s, this._fmt, this._now),
          total: todayTotal(s.today, s.settings, this._fmt),
          fmt: this._fmt,
          unit: s.settings.mass_unit,
          skip: this._skip,
          busy: (m) => this._pending.has(`skip:${m.id}`),
        })}
      </div>
      <div class="col">
        <petkit-history .days=${this._days} .error=${this._daysError} .selected=${this._selected} .feeds=${this._feeds}
          .feedsError=${this._feedsError} .fmt=${this._fmt} .unit=${s.settings.mass_unit} @pick=${this._pick}></petkit-history>
      </div>
    </div>`;
  }

  static override styles = [
    tokens,
    shared,
    alertStyles,
    todayStyles,
    css`
      :host {
        --pf-header: calc(var(--header-height, 56px) + var(--safe-area-inset-top, 0px));
        container-type: inline-size;
      }
      .card {
        display: flex;
        flex-direction: column;
        gap: var(--pf-gap);
        padding: var(--pf-gap);
        border-radius: var(--pf-radius);
        border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--pf-hairline));
        background: var(--pf-bg);
        box-shadow: var(--ha-card-box-shadow, none);
      }
      :host([panel]) .card {
        min-height: calc(100dvh - var(--pf-header));
        border-radius: 0;
        border: 0;
      }
      header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 12px;
        min-height: 44px;
      }
      .name {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        color: var(--pf-accent);
        --mdc-icon-size: 26px;
      }
      h2 {
        font-size: 22px;
        font-weight: 600;
        color: var(--pf-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        flex: 1 1 auto;
        min-width: 0;
      }
      .chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 30px;
        padding: 0 10px;
        border-radius: 999px;
        background: var(--pf-surface);
        border: 1px solid var(--pf-hairline);
        color: var(--pf-text-2);
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        --mdc-icon-size: 16px;
      }
      .chip[class*="tone-"] {
        color: var(--tone);
        border-color: color-mix(in srgb, var(--tone) 35%, transparent);
        background: color-mix(in srgb, var(--tone) 10%, var(--pf-bg));
      }
      .led {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--tone);
      }
      .actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }
      .main {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--pf-gap);
        container-type: inline-size;
      }
      .col {
        display: flex;
        flex-direction: column;
        gap: var(--pf-gap);
        min-width: 0;
      }
      .msg {
        padding: 48px 16px;
        text-align: center;
        color: var(--pf-text-2);
        font-size: 16px;
      }
      .notice {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        padding: 8px 14px;
        border-radius: var(--pf-radius-inner);
        border: 1px solid color-mix(in srgb, var(--pf-amber) 40%, transparent);
        background: color-mix(in srgb, var(--pf-amber) 10%, var(--pf-bg));
        font-size: 14px;
        font-weight: 500;
        --mdc-icon-size: 20px;
      }
      @container (min-width: 720px) {
        .main {
          grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
        }
        petkit-history {
          flex: 1;
        }
      }
      @container (max-width: 520px) {
        .card {
          padding: 10px;
          gap: 10px;
        }
        .chips {
          order: 3;
          flex-basis: 100%;
        }
        .actions .label {
          display: none;
        }
        .actions .pill {
          width: 44px;
          min-height: 44px;
          padding: 0;
        }
      }
    `,
  ];
}

defineElement("petkit-feeder-card", PetkitFeederCard);

const windowWithCards = window as Window & {
  customCards?: { type: string; name: string; description: string }[];
};
windowWithCards.customCards = windowWithCards.customCards ?? [];
windowWithCards.customCards.push({
  type: "petkit-feeder-card",
  name: "Petkit Feeder",
  description: "Meals, Feed now, today's feeds and history for the Petkit Fresh Element Mini feeder.",
});
