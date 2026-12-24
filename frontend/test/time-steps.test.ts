import { describe, expect, test } from "bun:test";

import { setHalf, stepHour, stepMinute } from "../src/time-steps";

describe("time steps", () => {
  test("the hour wraps and keeps the minutes", () => {
    expect(stepHour(23 * 60 + 15, 1)).toBe(15);
    expect(stepHour(15, -1)).toBe(23 * 60 + 15);
  });
  test("the minutes step on 5, snap to the grid and keep the hour", () => {
    expect(stepMinute(8 * 60 + 3, 1)).toBe(8 * 60 + 5);
    expect(stepMinute(8 * 60 + 3, -1)).toBe(8 * 60);
    expect(stepMinute(8 * 60 + 55, 1)).toBe(8 * 60);
    expect(stepMinute(8 * 60, -1)).toBe(8 * 60 + 55);
  });
  test("AM and PM", () => {
    expect(setHalf(8 * 60, true)).toBe(20 * 60);
    expect(setHalf(20 * 60, false)).toBe(8 * 60);
    expect(setHalf(20 * 60, true)).toBe(20 * 60);
  });
});
