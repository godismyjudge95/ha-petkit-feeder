import { LitElement, type TemplateResult, css, html, nothing } from "lit";
import { defineElement } from "./define";
import { mealTitle } from "./feeder";
import { type Format, hmOf, minutesOf, scoops } from "./format";
import { HoldRepeat, stepper, stepperStyles } from "./stepper";
import { setHalf, stepHour, stepMinute } from "./time-steps";
import { shared } from "./styles";
import type { Meal, MealDraft, Settings, Weekday } from "./types";

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];
/**
 * Adds or changes one meal. `save` sends save_meal and `deleteMeal` delete_meal;
 * each rejects with a message to keep the form open. Event: `close`.
 */
export class MealForm extends LitElement {
  /** The meal to change, or null to add one. */
  meal: Meal | null = null;
  settings!: Settings;
  fmt!: Format;
  save!: (draft: MealDraft) => Promise<void>;
  deleteMeal!: (id: string) => Promise<void>;

  private _minutes = 8 * 60;
  private _scoops = 1;
  private _days: Weekday[] = [...ALL_DAYS];
  private _enabled = true;
  private _label = "";
  private _confirmDelete = false;
  private _busy = false;
  private _error = "";
  private _hold = new HoldRepeat();

  static override properties = {
    meal: { attribute: false },
    settings: { attribute: false },
    fmt: { attribute: false },
    _minutes: { state: true },
    _scoops: { state: true },
    _days: { state: true },
    _enabled: { state: true },
    _label: { state: true },
    _confirmDelete: { state: true },
    _busy: { state: true },
    _error: { state: true },
  };

  override connectedCallback(): void {
    super.connectedCallback();
    const m = this.meal;
    if (!m) return;
    this._minutes = minutesOf(m.time);
    this._scoops = m.scoops;
    this._days = [...m.days];
    this._enabled = m.enabled;
    this._label = m.label;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._hold.stop();
  }

  private _toggleDay(d: Weekday): void {
    this._days = this._days.includes(d) ? this._days.filter((x) => x !== d) : [...this._days, d].sort() as Weekday[];
  }

  private async _run(task: () => Promise<void>): Promise<void> {
    if (this._busy) return;
    this._busy = true;
    this._error = "";
    try {
      await task();
    } catch (err) {
      this._error = String(err);
    } finally {
      this._busy = false;
    }
  }

  private _submit = (): void => {
    const draft: MealDraft = {
      time: hmOf(this._minutes),
      scoops: this._scoops,
      days: this._days,
      enabled: this._enabled,
      label: this._label.trim(),
    };
    if (this.meal) draft.meal_id = this.meal.id;
    void this._run(() => this.save(draft));
  };

  private _delete = (): void => {
    if (this.meal) void this._run(() => this.deleteMeal(this.meal!.id));
  };

  private _close(): void {
    this.dispatchEvent(new CustomEvent("close"));
  }

  protected override render(): TemplateResult {
    const unit = this.settings.mass_unit;
    const max = this.settings.max_scoops;
    const pm = this._minutes >= 720;
    return html`<div class="form">
      <div class="top">
        <button class="icon-btn" aria-label="Back" @click=${this._close}><ha-icon icon="mdi:arrow-left"></ha-icon></button>
        <h2>${this.meal ? `Change ${mealTitle(this.meal)}` : "New meal"}</h2>
      </div>
      <div class="fields">
        <section class="field time">
          <h3 class="section">Time</h3>
          <div class="clock num" aria-label="Meal time">${this.fmt.hm(hmOf(this._minutes))}</div>
          <div class="time-steps">
            ${stepper({
              label: "hour",
              value: "Hour",
              change: (n) => (this._minutes = stepHour(this._minutes, n)),
              canLower: true,
              canRaise: true,
              hold: this._hold,
            })}
            ${stepper({
              label: "minutes",
              value: "Min",
              change: (n) => (this._minutes = stepMinute(this._minutes, n)),
              canLower: true,
              canRaise: true,
              hold: this._hold,
            })}
            ${this.fmt.hour12
              ? html`<div class="seg" role="group" aria-label="AM or PM">
                  <button class="chip ${pm ? "" : "on"}" aria-pressed=${pm ? "false" : "true"} @click=${() => (this._minutes = setHalf(this._minutes, false))}>AM</button>
                  <button class="chip ${pm ? "on" : ""}" aria-pressed=${pm ? "true" : "false"} @click=${() => (this._minutes = setHalf(this._minutes, true))}>PM</button>
                </div>`
              : nothing}
          </div>
        </section>
        <section class="field">
          <h3 class="section">Amount</h3>
          ${stepper({
            label: "meal scoops",
            value: html`${scoops(this._scoops)}<small>${this.fmt.weight(this._scoops * this.settings.grams_per_scoop, unit)}</small>`,
            change: (n) => (this._scoops = Math.min(Math.max(this._scoops + n, 1), max)),
            canLower: this._scoops > 1,
            canRaise: this._scoops < max,
            hold: this._hold,
          })}
        </section>
        <section class="field">
          <h3 class="section">Days</h3>
          <div class="days" role="group" aria-label="Days">
            ${ALL_DAYS.map(
              (d) => html`<button class="chip day ${this._days.includes(d) ? "on" : ""}" aria-pressed=${this._days.includes(d) ? "true" : "false"}
                @click=${() => this._toggleDay(d)}>${this.fmt.weekday(d)}</button>`,
            )}
          </div>
          ${this._days.length ? nothing : html`<div class="hint warn">Pick at least one day.</div>`}
        </section>
        <section class="field">
          <h3 class="section">Label</h3>
          <input type="text" maxlength="30" placeholder="Breakfast, Dinner…" .value=${this._label}
            @input=${(e: Event) => (this._label = (e.target as HTMLInputElement).value)} />
        </section>
        <section class="field row">
          <div>
            <h3 class="section">On</h3>
            <div class="hint">${this._enabled ? "Fed on the days above." : "Kept, but not fed."}</div>
          </div>
          <button class="switch" role="switch" aria-label="Meal on" aria-checked=${this._enabled ? "true" : "false"}
            @click=${() => (this._enabled = !this._enabled)}></button>
        </section>
      </div>
      ${this._error ? html`<div class="error" role="alert">${this._error}</div>` : nothing}
      <div class="footer">
        ${this._confirmDelete
          ? html`<span class="confirm-text">Delete ${mealTitle(this.meal!)} at ${this.fmt.hm(this.meal!.time)}?</span>
              <button class="pill" @click=${() => (this._confirmDelete = false)}>Keep</button>
              <button class="pill danger" ?disabled=${this._busy} @click=${this._delete}>Delete meal</button>`
          : html`${this.meal
                ? html`<button class="pill delete" ?disabled=${this._busy} @click=${() => (this._confirmDelete = true)}>
                    <ha-icon icon="mdi:delete-outline"></ha-icon>Delete
                  </button>`
                : nothing}
              <button class="pill primary save" ?disabled=${this._busy || !this._days.length} @click=${this._submit}>
                ${this._busy ? "Saving…" : this.meal ? "Save" : "Add meal"}
              </button>`}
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
      .form {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      h2 {
        font-size: 20px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .fields {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0 32px;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 12px 0;
        border-bottom: 1px solid var(--pf-hairline);
      }
      .field.row {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
      .clock {
        font-size: 40px;
        font-weight: 600;
        line-height: 1.1;
      }
      .time-steps {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 18px;
        align-items: center;
      }
      .time-steps .stepper .value {
        flex: none;
        min-width: 44px;
        font-size: 14px;
        font-weight: 600;
        color: var(--pf-text-2);
      }
      .stepper .value small {
        display: block;
        font-size: 13px;
        font-weight: 500;
        color: var(--pf-text-2);
      }
      .seg {
        display: flex;
        gap: 6px;
      }
      .chip {
        min-width: 56px;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--pf-hairline);
        background: var(--pf-raised);
        color: var(--pf-text-2);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
      }
      .chip.on {
        background: var(--pf-accent);
        border-color: var(--pf-accent);
        color: var(--pf-on-accent);
      }
      .days {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 6px;
      }
      .day {
        min-width: 0;
        padding: 0;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .hint.warn {
        color: var(--pf-amber);
        font-weight: 600;
      }
      .footer {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 10px;
      }
      .confirm-text {
        flex: 1 1 200px;
        font-weight: 600;
      }
      .delete {
        margin-right: auto;
        color: var(--pf-red);
      }
      .save {
        min-width: 140px;
        min-height: 52px;
      }
      @container (min-width: 720px) {
        .fields {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .field.time {
          grid-row: span 2;
        }
      }
    `,
  ];
}

defineElement("petkit-meal-form", MealForm);
