import { type TemplateResult, css, html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { Format } from "./format";
import type { AlertKind, AlertView } from "./types";

export interface BannerActions {
  dismiss(alert: AlertView): void;
  dismissAll(): void;
  /** A command for this alert (or for all, with null) is on its way: its button waits. */
  busy(alert: AlertView | null): boolean;
}

const KINDS: Record<AlertKind, { title: string; icon: string; tone: "warn" | "bad" }> = {
  food_low: { title: "Food low", icon: "mdi:alert-outline", tone: "warn" },
  feeder_offline: { title: "Feeder offline", icon: "mdi:wifi-off", tone: "bad" },
  feed_failed: { title: "Feed failed", icon: "mdi:alert-circle-outline", tone: "bad" },
  meal_missed: { title: "Meal missed", icon: "mdi:clock-alert-outline", tone: "bad" },
};

export function alertBanner(alerts: AlertView[], fmt: Format, now: number, actions: BannerActions): TemplateResult | typeof nothing {
  if (!alerts.length) return nothing;
  const dismissible = alerts.filter((a) => a.dismissible).length;
  return html`<section class="alerts" role="alert">
    ${repeat(
      alerts,
      (a) => a.id,
      (a) => {
        const kind = KINDS[a.kind];
        return html`<div class="alert tone-${kind.tone}" data-kind=${a.kind}>
          <span class="alert-icon"><ha-icon icon=${kind.icon}></ha-icon></span>
          <div class="alert-text">
            <div class="alert-title">${kind.title}<span class="alert-at num">${fmt.when(a.at, now)}</span></div>
            <div class="alert-msg">${a.message}</div>
          </div>
          ${a.dismissible
            ? html`<button class="pill small" ?disabled=${actions.busy(a)} @click=${() => actions.dismiss(a)}>Dismiss</button>`
            : nothing}
        </div>`;
      },
    )}
    ${dismissible > 1
      ? html`<div class="alert-all">
          <button class="pill small" ?disabled=${actions.busy(null)} @click=${actions.dismissAll}>Dismiss all</button>
        </div>`
      : nothing}
  </section>`;
}

export const alertStyles = css`
  .alerts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
    gap: 8px;
  }
  .alert {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 10px 10px 12px;
    border-radius: var(--pf-radius-inner);
    border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent);
    background: color-mix(in srgb, var(--tone) 12%, var(--pf-bg));
  }
  .alert-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--tone);
    color: #fff;
    --mdc-icon-size: 20px;
  }
  .alert-text {
    flex: 1;
    min-width: 0;
  }
  .alert-title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: 15px;
    font-weight: 600;
  }
  .alert-at {
    font-size: 13px;
    font-weight: 500;
    color: var(--pf-text-2);
  }
  .alert-msg {
    margin-top: 1px;
    font-size: 14px;
    color: var(--pf-text-2);
  }
  .alert-all {
    grid-column: 1 / -1;
    display: flex;
    justify-content: flex-end;
  }
`;
