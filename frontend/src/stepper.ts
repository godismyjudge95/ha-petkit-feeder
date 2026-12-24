import { type TemplateResult, css, html } from "lit";

/** Repeats an action while a button is held down: once at once, then faster. */
export class HoldRepeat {
  private timer?: ReturnType<typeof setTimeout>;

  start(action: () => void): void {
    this.stop();
    action();
    let delay = 400;
    const tick = () => {
      action();
      delay = Math.max(60, delay * 0.8);
      this.timer = setTimeout(tick, delay);
    };
    this.timer = setTimeout(tick, delay);
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}

export interface StepperProps {
  /** For the buttons' labels: "Lower scoops", "Raise scoops". */
  label: string;
  value: TemplateResult | string;
  change(n: -1 | 1): void;
  canLower: boolean;
  canRaise: boolean;
  hold: HoldRepeat;
}

/** − value +, where holding a button repeats it. */
export function stepper(p: StepperProps): TemplateResult {
  const hold = (n: -1 | 1) => ({
    down: (e: PointerEvent) => {
      if (e.button !== 0) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      p.hold.start(() => p.change(n));
    },
    // A keyboard press is a click with detail 0; a pointer press already stepped.
    click: (e: MouseEvent) => e.detail === 0 && p.change(n),
  });
  const stop = () => p.hold.stop();
  const minus = hold(-1);
  const plus = hold(1);
  return html`<div class="stepper">
    <button class="icon-btn" aria-label=${`Lower ${p.label}`} ?disabled=${!p.canLower} @pointerdown=${minus.down}
      @pointerup=${stop} @pointercancel=${stop} @lostpointercapture=${stop} @click=${minus.click}>
      <ha-icon icon="mdi:minus"></ha-icon>
    </button>
    <span class="value num" aria-label=${p.label} aria-live="polite">${p.value}</span>
    <button class="icon-btn" aria-label=${`Raise ${p.label}`} ?disabled=${!p.canRaise} @pointerdown=${plus.down}
      @pointerup=${stop} @pointercancel=${stop} @lostpointercapture=${stop} @click=${plus.click}>
      <ha-icon icon="mdi:plus"></ha-icon>
    </button>
  </div>`;
}

export const stepperStyles = css`
  .stepper {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .stepper .value {
    flex: 1;
    min-width: 64px;
    text-align: center;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.15;
  }
  .stepper .icon-btn {
    width: 48px;
    height: 48px;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
`;
