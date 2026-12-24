import { LitElement, type TemplateResult, css, html, nothing } from "lit";
import { defineElement } from "./define";
import type { Format } from "./format";
import { HoldRepeat, stepper, stepperStyles } from "./stepper";
import { shared } from "./styles";
import type { Settings } from "./types";
import { MAX_SCOOP_G, MIN_SCOOP_G, nudgeScoop } from "./units";

/**
 * The pet's name, the amount per scoop and the feeder's button. `run` sends a
 * command and rejects with a message. Events: `close`, `saved`.
 */
export class SettingsSheet extends LitElement {
  settings!: Settings;
  /** The feeder's button feeds; null when the feeder has no such switch. */
  buttonEnabled: boolean | null = null;
  fmt!: Format;
  run!: (message: Record<string, unknown>) => Promise<void>;

  private _name = "";
  private _grams = 10;
  private _changedGrams = false;
  private _busy = false;
  private _buttonBusy = false;
  private _error = "";
  private _hold = new HoldRepeat();

  static override properties = {
    settings: { attribute: false },
    buttonEnabled: { attribute: false },
    fmt: { attribute: false },
    _name: { state: true },
    _grams: { state: true },
    _busy: { state: true },
    _buttonBusy: { state: true },
    _error: { state: true },
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this._name = this.settings.pet_name;
    this._grams = this.settings.grams_per_scoop;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._hold.stop();
  }

  private _close(): void {
    this.dispatchEvent(new CustomEvent("close"));
  }

  private _submit = async (): Promise<void> => {
    if (this._busy) return;
    const message: Record<string, unknown> = { type: "petkit_feeder/set_settings", pet_name: this._name.trim() };
    // Unchanged, the stored grams stay exact: ounces on screen are rounded.
    if (this._changedGrams) message.grams_per_scoop = Math.round(this._grams * 10) / 10;
    this._busy = true;
    this._error = "";
    try {
      await this.run(message);
      this.dispatchEvent(new CustomEvent("saved"));
    } catch (err) {
      this._error = String(err);
    } finally {
      this._busy = false;
    }
  };

  private _toggleButton = async (): Promise<void> => {
    if (this._buttonBusy || this.buttonEnabled === null) return;
    this._buttonBusy = true;
    this._error = "";
    try {
      await this.run({ type: "petkit_feeder/set_button_enabled", enabled: !this.buttonEnabled });
    } catch (err) {
      this._error = String(err);
    } finally {
      this._buttonBusy = false;
    }
  };

  protected override render(): TemplateResult {
    const unit = this.settings.mass_unit;
    return html`<div class="sheet panel">
      <div class="top">
        <button class="icon-btn" aria-label="Close" @click=${this._close}><ha-icon icon="mdi:arrow-left"></ha-icon></button>
        <h2>Settings</h2>
      </div>
      <section class="field">
        <h3 class="section">Pet name</h3>
        <input type="text" maxlength="30" placeholder="Feeder" .value=${this._name}
          @input=${(e: Event) => (this._name = (e.target as HTMLInputElement).value)} />
        <div class="hint">Shown at the top of the card.</div>
      </section>
      <section class="field">
        <h3 class="section">Amount per scoop</h3>
        ${stepper({
          label: "amount per scoop",
          value: this.fmt.weight(this._grams, unit),
          change: (n) => {
            this._grams = nudgeScoop(this._grams, n, unit);
            this._changedGrams = true;
          },
          canLower: this._grams > MIN_SCOOP_G && nudgeScoop(this._grams, -1, unit) < this._grams,
          canRaise: this._grams < MAX_SCOOP_G && nudgeScoop(this._grams, 1, unit) > this._grams,
          hold: this._hold,
        })}
        <div class="hint">
          To weigh one scoop: put an empty bowl on a kitchen scale, feed 1 scoop, and enter the weight. The card uses it for
          every weight it shows.
        </div>
      </section>
      ${this.buttonEnabled !== null
        ? html`<section class="field row">
            <div>
              <h3 class="section">Feeder button</h3>
              <div class="hint">
                ${this.buttonEnabled ? "A press on the button on the feeder feeds." : "The button on the feeder does nothing."}
              </div>
            </div>
            <button class="switch" role="switch" aria-label="Feeder button feeds" aria-checked=${this.buttonEnabled ? "true" : "false"}
              ?disabled=${this._buttonBusy} @click=${this._toggleButton}></button>
          </section>`
        : nothing}
      ${this._error ? html`<div class="error" role="alert">${this._error}</div>` : nothing}
      <div class="footer">
        <button class="pill primary save" ?disabled=${this._busy} @click=${this._submit}>${this._busy ? "Saving…" : "Save"}</button>
      </div>
    </div>`;
  }

  static override styles = [
    shared,
    stepperStyles,
    css`
      :host {
        display: block;
      }
      .sheet {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-width: 640px;
        margin: 0 auto;
        padding: 14px 16px 16px;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 4px;
      }
      h2 {
        font-size: 20px;
        font-weight: 600;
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
        gap: 16px;
      }
      .stepper {
        max-width: 320px;
      }
      .hint {
        font-size: 13px;
        color: var(--pf-text-2);
      }
      .footer {
        display: flex;
        justify-content: flex-end;
        padding-top: 12px;
      }
      .save {
        min-width: 140px;
        min-height: 52px;
      }
    `,
  ];
}

defineElement("petkit-settings", SettingsSheet);
