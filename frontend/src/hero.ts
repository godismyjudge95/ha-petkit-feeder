import { LitElement, type TemplateResult, css, html, nothing } from "lit";
import { defineElement } from "./define";
import { feedProgress, nextMealText } from "./feeder";
import { type Format, scoops } from "./format";
import { HoldRepeat, stepper, stepperStyles } from "./stepper";
import { shared } from "./styles";
import type { Snapshot } from "./types";

/**
 * The next meal and Feed now. Events: `feed` (detail: scoops), `resume`,
 * `schedule` (open the schedule).
 */
export class FeedPanel extends LitElement {
  snapshot!: Snapshot;
  fmt!: Format;
  now = 0;
  /** The feed command is on its way. */
  sending = false;
  resuming = false;
  /** Why the last feed was refused, or "". */
  error = "";
  private _scoops = 1;
  private _hold = new HoldRepeat();

  static override properties = {
    snapshot: { attribute: false },
    fmt: { attribute: false },
    now: { attribute: false },
    sending: { attribute: false },
    resuming: { attribute: false },
    error: { attribute: false },
    _scoops: { state: true },
  };

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._hold.stop();
  }

  private _emit(name: string, detail?: unknown): void {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  protected override render(): TemplateResult {
    const s = this.snapshot;
    const next = nextMealText(s, this.fmt, this.now);
    return html`<section class="hero panel">
      <div class="next ${next.state}">
        <div class="next-head">
          <span class="section">${next.state === "next" ? "Next meal" : "Schedule"}</span>
          ${next.countdown ? html`<span class="countdown num">${next.countdown}</span>` : nothing}
        </div>
        <div class="next-title">${next.title}</div>
        <div class="next-detail num">${next.detail}</div>
        ${next.state === "paused"
          ? html`<button class="pill small" ?disabled=${this.resuming} @click=${() => this._emit("resume")}>
              <ha-icon icon="mdi:play"></ha-icon>Resume schedule
            </button>`
          : next.state !== "next"
            ? html`<button class="pill small" @click=${() => this._emit("schedule")}>
                <ha-icon icon=${next.state === "none" ? "mdi:plus" : "mdi:calendar-clock"}></ha-icon>${next.state === "none" ? "Add a meal" : "Open schedule"}
              </button>`
            : nothing}
      </div>
      ${s.feeding ? this._feeding() : this._feedNow()}
    </section>`;
  }

  private _feedNow(): TemplateResult {
    const s = this.snapshot;
    const max = s.settings.max_scoops;
    const n = Math.min(this._scoops, max);
    const offline = !s.feeder.online;
    return html`<div class="feed">
      ${stepper({
        label: "scoops",
        value: html`${scoops(n)}<small>≈${this.fmt.weight(n * s.settings.grams_per_scoop, s.settings.mass_unit)}</small>`,
        change: (d) => (this._scoops = Math.min(Math.max(Math.min(this._scoops, max) + d, 1), max)),
        canLower: n > 1,
        canRaise: n < max,
        hold: this._hold,
      })}
      <button class="pill primary go" ?disabled=${offline || this.sending} aria-busy=${this.sending ? "true" : "false"}
        @click=${() => this._emit("feed", n)}>
        <ha-icon icon="mdi:bowl-mix"></ha-icon>${this.sending ? "Starting…" : "Feed now"}
      </button>
      ${offline && !this.error ? html`<div class="note" role="status">The feeder is offline. Feed now works when it is back.</div>` : nothing}
      ${this.error ? html`<div class="error" role="alert">${this.error}</div>` : nothing}
    </div>`;
  }

  private _feeding(): TemplateResult {
    const f = this.snapshot.feeding!;
    const total = Math.max(f.ends_at - f.started_at, 1);
    const elapsed = Math.min(Math.max(this.now - f.started_at, 0), total);
    const left = Math.ceil(f.ends_at - this.now);
    const meal = f.meal_id ? this.snapshot.meals.find((m) => m.id === f.meal_id) : undefined;
    const what = meal?.label ? `${meal.label}: ` : "";
    return html`<div class="feeding" role="status">
      <div class="feeding-head">
        <ha-icon icon="mdi:rotate-right" class="spin"></ha-icon>
        <span class="feeding-title">Feeding ${what}${scoops(f.scoops)}…</span>
        <span class="feeding-left num">${left > 0 ? `${left} s` : "Confirming…"}</span>
      </div>
      <div class="bar" style="--p:${feedProgress(f.started_at, f.ends_at, this.now)}">
        <span style="animation-duration:${total}s;animation-delay:-${elapsed}s"></span>
      </div>
    </div>`;
  }

  static override styles = [
    shared,
    stepperStyles,
    css`
      :host {
        display: block;
        container-type: inline-size;
      }
      .hero {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 16px;
      }
      .next {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
      }
      .next-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        align-self: stretch;
      }
      .countdown {
        font-size: 15px;
        font-weight: 600;
        color: var(--pf-accent);
      }
      .next-title {
        font-size: 26px;
        font-weight: 600;
        line-height: 1.2;
      }
      .next.paused .next-title {
        color: var(--pf-amber);
      }
      .next-detail {
        font-size: 16px;
        color: var(--pf-text-2);
      }
      .next .pill {
        margin-top: 8px;
      }
      .feed {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        align-items: center;
        gap: 12px;
        padding-top: 16px;
        border-top: 1px solid var(--pf-hairline);
      }
      .feed .note,
      .feed .error {
        grid-column: 1 / -1;
      }
      .stepper .value {
        display: flex;
        flex-direction: column;
        font-size: 19px;
      }
      .stepper small {
        font-size: 13px;
        font-weight: 500;
        color: var(--pf-text-2);
      }
      .go {
        min-height: 56px;
        font-size: 18px;
        --mdc-icon-size: 24px;
      }
      .note {
        padding: 10px 14px;
        border-radius: var(--pf-radius-inner);
        background: color-mix(in srgb, var(--pf-amber) 14%, transparent);
        color: var(--pf-text);
        font-size: 14px;
      }
      .feeding {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 16px;
        border-top: 1px solid var(--pf-hairline);
      }
      .feeding-head {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 32px;
        color: var(--pf-accent);
        --mdc-icon-size: 24px;
      }
      .feeding-title {
        flex: 1;
        font-size: 18px;
        font-weight: 600;
        color: var(--pf-text);
      }
      .feeding-left {
        font-size: 15px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .bar {
        height: 10px;
        border-radius: 999px;
        background: var(--pf-raised);
        overflow: hidden;
      }
      .bar span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--pf-accent);
        transform-origin: left;
        animation: fill linear forwards;
      }
      @keyframes fill {
        from {
          transform: scaleX(0);
        }
        to {
          transform: scaleX(1);
        }
      }
      .spin {
        animation: spin 1.2s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .spin {
          animation: none;
        }
        .bar span {
          animation: none;
          transform: scaleX(var(--p));
        }
      }
      @container (max-width: 380px) {
        .feed {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    `,
  ];
}

defineElement("petkit-feed-panel", FeedPanel);
