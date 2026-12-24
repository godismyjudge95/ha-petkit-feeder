import { css } from "lit";

// Design tokens from Home Assistant's theme, so the card follows the user's
// light or dark theme. The fallbacks are Home Assistant's default light theme.
export const tokens = css`
  :host {
    --pf-bg: var(--ha-card-background, var(--card-background-color, #fff));
    --pf-text: var(--primary-text-color, #212121);
    --pf-text-2: var(--secondary-text-color, #727272);
    --pf-text-3: var(--disabled-text-color, #bdbdbd);
    --pf-accent: var(--primary-color, #03a9f4);
    --pf-on-accent: var(--text-primary-color, #fff);
    --pf-red: var(--error-color, #db4437);
    --pf-amber: var(--warning-color, #ffa600);
    --pf-green: var(--success-color, #43a047);
    --pf-hairline: var(--divider-color, rgba(0, 0, 0, 0.12));
    --pf-surface: color-mix(in srgb, var(--pf-text) 4%, var(--pf-bg));
    --pf-raised: color-mix(in srgb, var(--pf-text) 8%, var(--pf-bg));
    --pf-press: color-mix(in srgb, var(--pf-text) 14%, var(--pf-bg));
    --pf-accent-soft: color-mix(in srgb, var(--pf-accent) 16%, var(--pf-bg));
    --pf-radius: var(--ha-card-border-radius, 12px);
    --pf-radius-inner: 10px;
    --pf-gap: 12px;
    display: block;
    color: var(--pf-text);
    font-family: var(--ha-font-family-body, var(--mdc-typography-font-family, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif));
    -webkit-font-smoothing: antialiased;
    -webkit-tap-highlight-color: transparent;
  }
`;

export const shared = css`
  * {
    box-sizing: border-box;
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  h2,
  h3 {
    margin: 0;
  }
  button {
    font: inherit;
    color: inherit;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }
  button:focus-visible,
  [role="button"]:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--pf-accent);
    outline-offset: 2px;
  }
  .section {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--pf-text-2);
  }
  .pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 18px;
    border: 1px solid var(--pf-hairline);
    border-radius: 999px;
    background: var(--pf-raised);
    color: var(--pf-text);
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    --mdc-icon-size: 20px;
  }
  .pill:active {
    background: var(--pf-press);
  }
  .pill.primary {
    background: var(--pf-accent);
    border-color: var(--pf-accent);
    color: var(--pf-on-accent);
  }
  .pill.danger {
    background: var(--pf-red);
    border-color: var(--pf-red);
    color: #fff;
  }
  .pill.small {
    min-height: 36px;
    padding: 0 14px;
    font-size: 14px;
  }
  .pill:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .icon-btn {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--pf-raised);
    color: var(--pf-text);
    cursor: pointer;
    --mdc-icon-size: 22px;
  }
  .icon-btn:active {
    background: var(--pf-press);
  }
  .icon-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  /* An on/off switch: a button with role="switch". */
  .switch {
    position: relative;
    flex: none;
    width: 52px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: var(--pf-press);
    cursor: pointer;
    transition: background 0.15s;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 4px;
    left: 4px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--pf-bg);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    transition: transform 0.15s;
  }
  .switch[aria-checked="true"] {
    background: var(--pf-accent);
  }
  .switch[aria-checked="true"]::after {
    transform: translateX(20px);
  }
  .switch:disabled {
    opacity: 0.5;
    cursor: default;
  }
  @media (prefers-reduced-motion: reduce) {
    .switch,
    .switch::after {
      transition: none;
    }
  }
  .tone-ok {
    --tone: var(--pf-green);
  }
  .tone-warn {
    --tone: var(--pf-amber);
  }
  .tone-bad {
    --tone: var(--pf-red);
  }
  .tone-info {
    --tone: var(--pf-accent);
  }
  .tone-muted {
    --tone: var(--pf-text-3);
  }
  .tone-neutral {
    --tone: var(--pf-text-2);
  }
  .panel {
    border-radius: var(--pf-radius);
    background: var(--pf-surface);
    border: 1px solid var(--pf-hairline);
  }
  input[type="text"] {
    width: 100%;
    min-height: 48px;
    padding: 0 14px;
    border-radius: var(--pf-radius-inner);
    border: 1px solid var(--pf-hairline);
    background: var(--pf-bg);
    color: var(--pf-text);
    font: inherit;
    font-size: 16px;
  }
  input::placeholder {
    color: var(--pf-text-3);
  }
  .error {
    padding: 10px 14px;
    border-radius: var(--pf-radius-inner);
    background: color-mix(in srgb, var(--pf-red) 14%, transparent);
    color: var(--pf-red);
    font-size: 14px;
    font-weight: 600;
  }
`;
