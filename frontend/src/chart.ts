// The geometry of the daily totals chart: stacked bars of scheduled and extra
// scoops, in percent of the chart's height.
import type { DayTotal } from "./types";

export interface Bar {
  day: DayTotal;
  /** Percent of the plot height. */
  scheduled: number;
  extra: number;
  /** Failed feeds or missed meals that day. */
  trouble: boolean;
}

export interface BarChart {
  /** The top of the scale, in scoops. */
  max: number;
  /** Grid lines, in scoops, from 0. */
  ticks: number[];
  bars: Bar[];
}

/** A step of 1, 2 or 5 × 10ⁿ that gives at most `count` steps up to `max`. */
export function niceStep(max: number, count: number): number {
  const raw = Math.max(max, 1) / Math.max(count, 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return Math.max((unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power, 1);
}

export function barChart(days: DayTotal[], gridLines = 3): BarChart {
  const top = Math.max(4, ...days.map((d) => d.scheduled_scoops + d.extra_scoops));
  const step = niceStep(top, gridLines);
  const max = Math.ceil(top / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);
  const pct = (v: number) => (v / max) * 100;
  return {
    max,
    ticks,
    bars: days.map((day) => ({
      day,
      scheduled: pct(day.scheduled_scoops),
      extra: pct(day.extra_scoops),
      trouble: day.failed > 0 || day.missed > 0,
    })),
  };
}

/** The mean daily scoops of the days before today (the last day). */
export function average(days: DayTotal[]): number | null {
  const past = days.slice(0, -1).filter((d) => d.scoops > 0 || d.failed > 0 || d.missed > 0);
  if (!past.length) return null;
  return past.reduce((sum, d) => sum + d.scoops, 0) / past.length;
}
