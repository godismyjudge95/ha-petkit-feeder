import { LitElement, type PropertyValues, type TemplateResult, css, html, nothing } from "lit";
import { type BarChart, average, barChart } from "./chart";
import { defineElement } from "./define";
import { feedTitle, reasonText, sourceLabel } from "./feeder";
import { type Format, scoops } from "./format";
import { shared } from "./styles";
import type { DayTotal, FeedView, MassUnit } from "./types";

/** Daily totals and the feeds of a chosen day. Event: `pick` (detail: a date, or null to close). */
export class HistoryView extends LitElement {
  days: DayTotal[] | null = null;
  /** Why the totals did not load, or "". */
  error = "";
  selected: string | null = null;
  /** The feeds of the selected day; null while they load. */
  feeds: FeedView[] | null = null;
  feedsError = "";
  fmt!: Format;
  unit: MassUnit = "g";
  private _chart: BarChart | null = null;

  static override properties = {
    days: { attribute: false },
    error: { attribute: false },
    selected: { attribute: false },
    feeds: { attribute: false },
    feedsError: { attribute: false },
    fmt: { attribute: false },
    unit: { attribute: false },
  };

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("days")) this._chart = this.days ? barChart(this.days) : null;
  }

  private _pick(date: string): void {
    this.dispatchEvent(new CustomEvent("pick", { detail: date === this.selected ? null : date }));
  }

  protected override render(): TemplateResult {
    const avg = this.days ? average(this.days) : null;
    return html`<section class="history panel">
      <div class="head">
        <h3 class="section">Last 14 days</h3>
        <span class="legend">
          <span class="key sched"></span>Meals<span class="key extra"></span>Extra<span class="key trouble"></span>Failed or missed
        </span>
      </div>
      ${this.error
        ? html`<div class="empty">${this.error}</div>`
        : this._chart
          ? this._bars(this._chart)
          : html`<div class="empty chart-space">Loading…</div>`}
      ${this.selected ? this._day(this.selected) : html`<div class="hint">
          ${avg !== null ? html`<span class="num">Average ${this.fmt.number(avg, 1)} scoops a day.</span> ` : nothing}Tap a day to see its feeds.
        </div>`}
    </section>`;
  }

  private _bars(c: BarChart): TemplateResult {
    const last = c.bars.length - 1;
    return html`<div class="chart">
      <div class="grid">
        ${c.ticks.map((v) => html`<span class="tick num" style="bottom:${(v / c.max) * 100}%">${v}</span>`)}
      </div>
      <div class="bars">
        ${c.bars.map((b, i) => {
          const d = b.day;
          const total = d.scheduled_scoops + d.extra_scoops;
          const label = `${this.fmt.longDay(d.date)}: ${scoops(total)}`;
          return html`<button class="day ${this.selected === d.date ? "on" : ""} ${i === last ? "today" : ""}"
            aria-label=${label} aria-pressed=${this.selected === d.date ? "true" : "false"} data-date=${d.date}
            @click=${() => this._pick(d.date)}>
            <span class="plot">
              ${b.trouble ? html`<span class="mark" style="bottom:${b.scheduled + b.extra}%"></span>` : nothing}
              <span class="stack">
                <span class="fill" style="height:${b.scheduled + b.extra}%">
                  <span class="seg extra" style="flex-grow:${d.extra_scoops}"></span>
                  <span class="seg sched" style="flex-grow:${d.scheduled_scoops}"></span>
                </span>
              </span>
            </span>
            <span class="wd">${i === last ? "Today" : this.fmt.weekday(this.fmt.weekdayOf(d.date)).slice(0, 2)}</span>
            <span class="dn num">${i === last ? "" : Number(d.date.slice(8))}</span>
          </button>`;
        })}
      </div>
    </div>`;
  }

  private _day(date: string): TemplateResult {
    const d = this.days?.find((x) => x.date === date);
    const parts: string[] = [];
    if (d) {
      if (d.scheduled_scoops) parts.push(`${d.scheduled_scoops} from meals`);
      if (d.extra_scoops) parts.push(`${d.extra_scoops} extra`);
      if (d.failed) parts.push(`${d.failed} failed`);
      if (d.missed) parts.push(`${d.missed} missed`);
    }
    return html`<div class="detail">
      <div class="detail-head">
        <div>
          <div class="detail-title">${this.fmt.longDay(date)}</div>
          ${d ? html`<div class="detail-sub num">${[`${scoops(d.scoops)} · ${this.fmt.weight(d.grams, this.unit)}`, ...parts].join(" · ")}</div>` : nothing}
        </div>
        <button class="icon-btn close" aria-label="Close day" @click=${() => this._pick(date)}><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      ${this.feedsError
        ? html`<div class="empty">${this.feedsError}</div>`
        : this.feeds === null
          ? html`<div class="empty">Loading…</div>`
          : this.feeds.length
            ? html`<ol class="feeds">${this.feeds.map((f) => this._feed(f))}</ol>`
            : html`<div class="empty">No feeds this day.</div>`}
    </div>`;
  }

  private _feed(f: FeedView): TemplateResult {
    const ok = f.result === "ok";
    return html`<li class="feed">
      <span class="time num">${this.fmt.clock(f.at)}</span>
      <div class="what">
        <div class="title">${feedTitle(f)}</div>
        ${f.source !== "schedule" ? html`<div class="src">${sourceLabel(f.source)}</div>` : nothing}
        ${!ok ? html`<div class="flag bad">${reasonText(f.reason)}</div>` : f.food_low ? html`<div class="flag warn">Food was low</div>` : nothing}
      </div>
      <span class="amount num">${scoops(f.scoops)} · ${this.fmt.weight(f.grams, this.unit)}</span>
      <ha-icon class=${ok ? "ok" : "bad"} icon=${ok ? "mdi:check-circle" : "mdi:alert-circle"}></ha-icon>
    </li>`;
  }

  static override styles = [
    shared,
    css`
      :host {
        display: block;
        min-height: 0;
      }
      .history {
        display: flex;
        flex-direction: column;
        gap: 10px;
        height: 100%;
        padding: 12px 16px 14px;
      }
      .head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 4px 12px;
      }
      .legend {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--pf-text-2);
      }
      .key {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        margin-left: 6px;
      }
      .key.sched,
      .seg.sched {
        background: var(--pf-accent);
      }
      .key.extra,
      .seg.extra {
        background: color-mix(in srgb, var(--pf-accent) 40%, var(--pf-bg));
      }
      .key.trouble {
        border-radius: 50%;
        background: var(--pf-red);
      }
      .chart {
        position: relative;
        display: flex;
        flex-direction: column;
        flex: 1 0 auto;
        max-height: 380px;
        padding-left: 22px;
      }
      .grid {
        position: absolute;
        inset: 0 0 34px 0;
        pointer-events: none;
      }
      .tick {
        position: absolute;
        left: 0;
        right: 0;
        transform: translateY(50%);
        font-size: 11px;
        line-height: 1;
        color: var(--pf-text-2);
      }
      .tick::after {
        content: "";
        position: absolute;
        left: 22px;
        right: 0;
        top: 50%;
        border-top: 1px solid var(--pf-hairline);
      }
      .bars {
        flex: 1 0 auto;
        display: grid;
        grid-template-columns: repeat(14, minmax(0, 1fr));
        gap: 2px;
      }
      .day {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: none;
        cursor: pointer;
        min-width: 0;
      }
      .plot {
        position: relative;
        display: flex;
        justify-content: center;
        flex: 1 0 140px;
      }
      .stack {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        width: min(70%, 26px);
        height: 100%;
      }
      .fill {
        display: flex;
        flex-direction: column;
        border-radius: 4px 4px 0 0;
        overflow: hidden;
      }
      .seg {
        flex: 0 1 0;
        min-height: 0;
      }
      .mark {
        position: absolute;
        left: 50%;
        width: 8px;
        height: 8px;
        margin: 0 0 4px -4px;
        border-radius: 50%;
        background: var(--pf-red);
      }
      .wd,
      .dn {
        height: 16px;
        font-size: 11px;
        line-height: 16px;
        color: var(--pf-text-2);
        text-align: center;
        white-space: nowrap;
      }
      .wd {
        margin-top: 2px;
      }
      .day.today .wd {
        font-weight: 700;
        color: var(--pf-text);
      }
      .day.on {
        background: var(--pf-accent-soft);
      }
      .day.on .wd,
      .day.on .dn {
        color: var(--pf-text);
        font-weight: 700;
      }
      .day:active {
        background: var(--pf-raised);
      }
      .hint {
        font-size: 14px;
        color: var(--pf-text-2);
      }
      .detail {
        display: flex;
        flex-direction: column;
        min-height: 0;
        padding-top: 10px;
        border-top: 1px solid var(--pf-hairline);
      }
      .detail-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }
      .detail-title {
        font-size: 16px;
        font-weight: 600;
      }
      .detail-sub {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .close {
        width: 36px;
        height: 36px;
        --mdc-icon-size: 18px;
      }
      .feeds {
        margin: 6px 0 0;
        padding: 0;
        list-style: none;
        overflow: auto;
      }
      .feed {
        display: grid;
        grid-template-columns: 72px minmax(0, 1fr) auto 20px;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        border-top: 1px solid var(--pf-hairline);
        font-size: 14px;
      }
      .time {
        font-weight: 600;
      }
      .title {
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .src {
        font-size: 12px;
        color: var(--pf-text-2);
      }
      .amount {
        color: var(--pf-text-2);
        white-space: nowrap;
      }
      .flag {
        font-size: 12px;
        font-weight: 500;
      }
      .flag.bad,
      ha-icon.bad {
        color: var(--pf-red);
      }
      .flag.warn {
        color: var(--pf-amber);
      }
      ha-icon {
        --mdc-icon-size: 18px;
      }
      ha-icon.ok {
        color: var(--pf-green);
      }
      .empty {
        padding: 16px 0;
        color: var(--pf-text-2);
        text-align: center;
      }
      .chart-space {
        min-height: 174px;
        display: grid;
        place-items: center;
      }
    `,
  ];
}

defineElement("petkit-history", HistoryView);
