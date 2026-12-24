/**
 * A fast second tap on a button can land on a different button that took its
 * place: "Delete" turns into the confirm "Delete meal", a dismissed alert moves
 * the next one up, "Skip" turns into "Unskip". That second tap is the end of
 * a double tap, not a choice, so the card drops it.
 */

export interface Tap {
  control: EventTarget;
  x: number;
  y: number;
  at: number;
}

/** A second tap sooner than this, about this close to the first, is part of the same gesture. */
export const GESTURE_MS = 400;
export const GESTURE_PX = 24;

/** True when `tap` hits a new control where the last tap hit another one, as part of one double tap. */
export function isTapThrough(last: Tap | null, tap: Tap): boolean {
  return (
    last !== null &&
    tap.control !== last.control &&
    tap.at - last.at < GESTURE_MS &&
    Math.hypot(tap.x - last.x, tap.y - last.y) <= GESTURE_PX
  );
}

/** The button (or button-like tile) in an event's path. */
export function controlOf(event: Event): EventTarget | null {
  for (const target of event.composedPath()) {
    if (!(target instanceof HTMLElement)) continue;
    if (target.tagName === "BUTTON" || target.getAttribute("role") === "button") return target;
  }
  return null;
}

/** Drops tap-through clicks inside `host`. Returns a function that stops it. */
export function guardTaps(host: HTMLElement): () => void {
  let last: Tap | null = null;
  const onClick = (event: MouseEvent): void => {
    // Keyboard clicks have no pointer position: Enter and Space always act.
    if (event.detail === 0) return;
    const control = controlOf(event);
    if (!control) return;
    const tap = { control, x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (isTapThrough(last, tap)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    last = tap;
  };
  host.addEventListener("click", onClick, true);
  return () => host.removeEventListener("click", onClick, true);
}
