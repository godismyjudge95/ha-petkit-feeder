// Weights arrive in grams. The card shows them in `settings.mass_unit`.
import type { MassUnit } from "./types";

export const GRAMS_PER_OZ = 28.349523125;

/** The amount per scoop the integration accepts, in grams. */
export const MIN_SCOOP_G = 0.5;
export const MAX_SCOOP_G = 100;

export function toUser(grams: number, unit: MassUnit): number {
  return unit === "oz" ? grams / GRAMS_PER_OZ : grams;
}

export function fromUser(value: number, unit: MassUnit): number {
  return unit === "oz" ? value * GRAMS_PER_OZ : value;
}

/** The precision the card shows: 0.1 oz or 1 g. */
export function step(unit: MassUnit): number {
  return unit === "oz" ? 0.1 : 1;
}

export function decimals(unit: MassUnit): number {
  return unit === "oz" ? 1 : 0;
}

/** Rounds a value in the user unit to the precision the card shows. */
export function roundUser(value: number, unit: MassUnit): number {
  const d = 10 ** decimals(unit);
  return Math.round(value * d) / d;
}

/**
 * Moves an amount per scoop by `n` steps of the user unit, on the step grid,
 * inside the range the integration accepts. Returns grams.
 */
export function nudgeScoop(grams: number, n: number, unit: MassUnit): number {
  const min = roundUser(toUser(MIN_SCOOP_G, unit), unit);
  const max = roundUser(toUser(MAX_SCOOP_G, unit), unit);
  const value = roundUser(roundUser(toUser(grams, unit), unit) + n * step(unit), unit);
  const clamped = Math.min(Math.max(value, Math.max(min, step(unit))), max);
  return Math.min(Math.max(fromUser(clamped, unit), MIN_SCOOP_G), MAX_SCOOP_G);
}
