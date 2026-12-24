import { describe, expect, test } from "bun:test";
import { average, barChart, niceStep } from "../src/chart";
import type { DayTotal } from "../src/types";

const day = (date: string, scheduled: number, extra: number, failed = 0, missed = 0): DayTotal => ({
  date,
  scoops: scheduled + extra,
  grams: (scheduled + extra) * 14,
  scheduled_scoops: scheduled,
  extra_scoops: extra,
  failed,
  missed,
});

describe("barChart", () => {
  test("stacks scheduled and extra in percent of a nice top", () => {
    const c = barChart([day("2026-12-23", 4, 2), day("2026-12-24", 3, 0, 1)]);
    expect(c.max).toBe(6);
    expect(c.ticks).toEqual([0, 2, 4, 6]);
    expect(c.bars[0].scheduled).toBeCloseTo(66.67, 1);
    expect(c.bars[0].extra).toBeCloseTo(33.33, 1);
    expect(c.bars.map((b) => b.trouble)).toEqual([false, true]);
  });
  test("an empty history still has a scale", () => {
    const c = barChart([day("2026-12-24", 0, 0)]);
    expect(c.max).toBe(4);
    expect(c.bars[0].scheduled).toBe(0);
  });
  test("nice steps", () => {
    expect(niceStep(6, 3)).toBe(2);
    expect(niceStep(13, 3)).toBe(5);
    expect(niceStep(1, 3)).toBe(1);
  });
});

describe("average", () => {
  test("of the days before today that had feeds", () => {
    expect(average([day("a", 0, 0), day("b", 4, 0), day("c", 5, 1), day("today", 1, 0)])).toBe(5);
    expect(average([day("today", 3, 0)])).toBeNull();
  });
});
