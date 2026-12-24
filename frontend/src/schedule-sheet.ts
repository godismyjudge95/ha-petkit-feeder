import { LitElement, type PropertyValues, type TemplateResult, css, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { defineElement } from "./define";
import { daysText, mealTitle } from "./feeder";
import { type Format, scoops } from "./format";
import "./meal-form";
import { shared } from "./styles";
import type { MealDraft, MealView, Settings } from "./types";

/** The integration keeps at most this many meals (docs/schedule.md). */
export const MAX_MEALS = 12;

/**
 * The meals and the schedule's switch. `run` sends a command and rejects with
 * a message. `adding` opens the form for a new meal. Event: `close`.
 */
export class ScheduleSheet extends LitElement {
  meals: MealView[] = [];
  enabled = true;
  settings!: Settings;
  fmt!: Format;
  run!: (message: Record<string, unknown>) => Promise<void>;
  adding = false;
  /** The meal in the form: an id, "new", or null for the list. */
  private _editing: string | null = null;
  private _pending: ReadonlySet<string> = new Set();
  private _error = "";

  static override properties = {
    meals: { attribute: false },
    enabled: { attribute: false },
    settings: { attribute: false },
    fmt: { attribute: false },
    _editing: { state: true },
    _pending: { state: true },
    _error: { state: true },
  };

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.adding) this._editing = "new";
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    // The meal in the form was deleted on another screen.
    if (changed.has("meals") && this._editing && this._editing !== "new" && !this.meals.some((m) => m.id === this._editing)) {
      this._editing = null;
      this._error = "That meal was deleted on another screen.";
    }
  }

  private async _once(key: string, message: Record<string, unknown>): Promise<void> {
    if (this._pending.has(key)) return;
    this._pending = new Set(this._pending).add(key);
    this._error = "";
    try {
      await this.run(message);
    } catch (err) {
      this._error = String(err);
    } finally {
      const pending = new Set(this._pending);
      pending.delete(key);
      this._pending = pending;
    }
  }

  private _toggle(m: MealView): void {
    void this._once(`meal:${m.id}`, {
      type: "petkit_feeder/save_meal",
      meal_id: m.id,
      time: m.time,
      scoops: m.scoops,
      days: m.days,
      enabled: !m.enabled,
      label: m.label,
    });
  }

  private _save = async (draft: MealDraft): Promise<void> => {
    await this.run({ type: "petkit_feeder/save_meal", ...draft });
    this._editing = null;
  };

  private _remove = async (id: string): Promise<void> => {
    await this.run({ type: "petkit_feeder/delete_meal", meal_id: id });
    this._editing = null;
  };

  private _open(id: string): void {
    this._error = "";
    this._editing = id;
  }

  protected override render(): TemplateResult {
    const meal = this._editing && this._editing !== "new" ? this.meals.find((m) => m.id === this._editing) : undefined;
    if (this._editing === "new" || meal) {
      return html`<div class="sheet panel">
        <petkit-meal-form .meal=${meal ?? null} .settings=${this.settings} .fmt=${this.fmt} .save=${this._save}
          .deleteMeal=${this._remove} @close=${() => (this._editing = null)}></petkit-meal-form>
      </div>`;
    }
    const full = this.meals.length >= MAX_MEALS;
    return html`<div class="sheet panel">
      <div class="top">
        <button class="icon-btn" aria-label="Close" @click=${() => this.dispatchEvent(new CustomEvent("close"))}>
          <ha-icon icon="mdi:arrow-left"></ha-icon>
        </button>
        <h2>Schedule</h2>
        <span class="master-label">${this.enabled ? "On" : "Paused"}</span>
        <button class="switch" role="switch" aria-label="Schedule on" aria-checked=${this.enabled ? "true" : "false"}
          ?disabled=${this._pending.has("schedule")}
          @click=${() => void this._once("schedule", { type: "petkit_feeder/set_schedule_enabled", enabled: !this.enabled })}></button>
      </div>
      ${this.enabled ? nothing : html`<div class="paused">The schedule is paused: no meal is fed until it is on.</div>`}
      ${this._error ? html`<div class="error" role="alert">${this._error}</div>` : nothing}
      ${this.meals.length
        ? html`<ul class="meals">
            ${repeat(this.meals, (m) => m.id, (m) => this._row(m))}
          </ul>`
        : html`<div class="empty">No meals yet. Add the first one.</div>`}
      <div class="footer">
        ${full ? html`<span class="hint">${MAX_MEALS} meals is the most the feeder keeps.</span>` : nothing}
        <button class="pill primary add" ?disabled=${full} @click=${() => this._open("new")}>
          <ha-icon icon="mdi:plus"></ha-icon>Add meal
        </button>
      </div>
    </div>`;
  }

  private _row(m: MealView): TemplateResult {
    const off = !m.enabled || !this.enabled;
    return html`<li class="meal ${off ? "off" : ""}">
      <button class="open" aria-label=${`Change ${mealTitle(m)} at ${this.fmt.hm(m.time)}`} @click=${() => this._open(m.id)}>
        <span class="time num">${this.fmt.hm(m.time)}</span>
        <span class="what">
          <span class="title">${mealTitle(m)}</span>
          <span class="sub num">${scoops(m.scoops)} · ${this.fmt.weight(m.scoops * this.settings.grams_per_scoop, this.settings.mass_unit)} · ${daysText(m.days, this.fmt)}</span>
        </span>
        <ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>
      </button>
      <button class="switch" role="switch" aria-label=${`${mealTitle(m)} at ${this.fmt.hm(m.time)} on`}
        aria-checked=${m.enabled ? "true" : "false"} ?disabled=${this._pending.has(`meal:${m.id}`)}
        @click=${() => this._toggle(m)}></button>
    </li>`;
  }

  static override styles = [
    shared,
    css`
      :host {
        display: block;
        container-type: inline-size;
      }
      .sheet {
        display: flex;
        flex-direction: column;
        gap: 12px;
        max-width: 960px;
        margin: 0 auto;
        padding: 14px 16px 16px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      h2 {
        flex: 1;
        font-size: 20px;
        font-weight: 600;
      }
      .master-label {
        font-size: 14px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .paused {
        padding: 10px 14px;
        border-radius: var(--pf-radius-inner);
        background: color-mix(in srgb, var(--pf-amber) 14%, transparent);
        font-size: 14px;
      }
      .meals {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .meal {
        display: flex;
        align-items: center;
        gap: 12px;
        border-top: 1px solid var(--pf-hairline);
      }
      .meal:last-child {
        border-bottom: 1px solid var(--pf-hairline);
      }
      .open {
        flex: 1;
        display: flex;
        align-items: center;
        gap: 14px;
        min-width: 0;
        min-height: 64px;
        padding: 8px 4px;
        border: 0;
        background: none;
        text-align: left;
        cursor: pointer;
      }
      .open:active {
        background: var(--pf-raised);
      }
      .meal.off .time,
      .meal.off .what {
        opacity: 0.5;
      }
      .time {
        flex: none;
        min-width: 108px;
        font-size: 20px;
        font-weight: 600;
      }
      .what {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .title {
        font-size: 15px;
        font-weight: 600;
      }
      .sub {
        font-size: 13px;
        color: var(--pf-text-2);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      @container (max-width: 520px) {
        .time {
          min-width: 92px;
          font-size: 17px;
        }
        .sub {
          white-space: normal;
        }
      }
      .chev {
        margin-left: auto;
        color: var(--pf-text-3);
      }
      .footer {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 10px;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .add {
        min-height: 52px;
      }
      .empty {
        padding: 24px 0;
        text-align: center;
        color: var(--pf-text-2);
      }
    `,
  ];
}

defineElement("petkit-schedule", ScheduleSheet);
