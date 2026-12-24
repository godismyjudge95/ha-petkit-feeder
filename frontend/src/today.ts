import { type TemplateResult, css, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { type TimelineRow, reasonText, sourceLabel } from "./feeder";
import { type Format, scoops } from "./format";
import type { FeedView, MealView, MassUnit } from "./types";

export interface TodayProps {
  rows: TimelineRow[];
  total: string;
  fmt: Format;
  unit: MassUnit;
  skip(meal: MealView, skip: boolean): void;
  /** A skip for this meal is on its way. */
  busy(meal: MealView): boolean;
}

export function todayList(p: TodayProps): TemplateResult {
  return html`<section class="today panel">
    <div class="head">
      <h3 class="section">Today</h3>
      <span class="total num">${p.total}</span>
    </div>
    ${p.rows.length
      ? html`<ol class="rows">
          ${repeat(p.rows, (r) => r.key, (r) => row(r, p))}
        </ol>`
      : html`<div class="empty">No meals or feeds today.</div>`}
  </section>`;
}

function row(r: TimelineRow, p: TodayProps): TemplateResult {
  const meal = r.meal;
  const muted = r.status.tone === "muted";
  return html`<li class="row ${muted ? "muted" : ""}" data-key=${r.key}>
    <span class="time num">${p.fmt.clock(r.at)}</span>
    <span class="dot tone-${r.status.tone}"></span>
    <div class="what">
      <div class="title">${r.title}</div>
      <div class="sub num">${scoops(r.scoops)} · ${p.fmt.weight(r.grams, p.unit)}${r.source ? ` · ${sourceLabel(r.source)}` : ""}</div>
      ${r.feed ? notes(r.feed) : nothing}
    </div>
    <span class="status tone-${r.status.tone}"><ha-icon icon=${r.status.icon}></ha-icon>${r.status.text}</span>
    ${meal && r.skip === "skip"
      ? html`<button class="pill small skip" ?disabled=${p.busy(meal)} @click=${() => p.skip(meal, true)}>Skip</button>`
      : nothing}
    ${meal && r.skip === "unskip"
      ? html`<button class="pill small skip" ?disabled=${p.busy(meal)} @click=${() => p.skip(meal, false)}>Unskip</button>`
      : nothing}
  </li>`;
}

function notes(feed: FeedView): TemplateResult | typeof nothing {
  if (feed.result === "failed") return html`<div class="flag bad">${reasonText(feed.reason)}</div>`;
  if (feed.food_low) return html`<div class="flag warn"><ha-icon icon="mdi:alert-outline"></ha-icon>Food was low: the bowl may have less.</div>`;
  return nothing;
}

export const todayStyles = css`
  .today {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 12px 16px 6px;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding-bottom: 6px;
  }
  .total {
    font-size: 14px;
    font-weight: 600;
    color: var(--pf-text-2);
  }
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .row {
    display: grid;
    grid-template-columns: 72px 10px minmax(0, 1fr) auto auto;
    align-items: center;
    column-gap: 10px;
    min-height: 56px;
    padding: 6px 0;
    border-top: 1px solid var(--pf-hairline);
  }
  .row.muted .time,
  .row.muted .what {
    opacity: 0.55;
  }
  .time {
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--tone);
  }
  .what {
    min-width: 0;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sub {
    font-size: 13px;
    color: var(--pf-text-2);
  }
  .flag {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 2px;
    font-size: 13px;
    font-weight: 500;
    --mdc-icon-size: 15px;
  }
  .flag.warn {
    color: var(--pf-amber);
  }
  .flag.bad {
    color: var(--pf-red);
  }
  .status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    font-weight: 600;
    color: var(--tone);
    white-space: nowrap;
    --mdc-icon-size: 17px;
  }
  .status.tone-muted {
    color: var(--pf-text-2);
  }
  .skip {
    min-width: 84px;
  }
  .row:not(:has(.skip)) .status {
    grid-column: 4 / 6;
    justify-self: end;
  }
  .empty {
    padding: 20px 0;
    color: var(--pf-text-2);
    text-align: center;
  }
  @container (max-width: 460px) {
    .row {
      grid-template-columns: 70px 8px minmax(0, 1fr) auto;
      column-gap: 8px;
      row-gap: 4px;
    }
    .status {
      grid-column: 3;
      grid-row: 2;
    }
    .row:not(:has(.skip)) .status {
      grid-column: 4;
      grid-row: 1;
    }
    /* A note needs the width of the row: the status goes under it. */
    .row:has(.flag) .what {
      grid-column: 3 / -1;
    }
    .row:has(.flag) .status {
      grid-column: 3;
      grid-row: 2;
      justify-self: start;
    }
    .skip {
      grid-column: 4;
      grid-row: 1 / 3;
      min-width: 0;
    }
  }
`;
