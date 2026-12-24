import { describe, expect, test } from "bun:test";
import { GESTURE_MS, GESTURE_PX, isTapThrough } from "../src/tap-guard";

const a = {};
const b = {};
const tap = (control: object, at: number, x = 100, y = 100) => ({ control: control as EventTarget, x, y, at });

describe("isTapThrough", () => {
  test("a second tap on a new control in the same spot, soon after, is dropped", () => {
    expect(isTapThrough(tap(a, 0), tap(b, 80))).toBe(true);
  });
  test("a second tap on the same control acts (steppers, a retry)", () => {
    expect(isTapThrough(tap(a, 0), tap(a, 80))).toBe(false);
  });
  test("a tap after the gesture time acts", () => {
    expect(isTapThrough(tap(a, 0), tap(b, GESTURE_MS))).toBe(false);
  });
  test("a fast tap somewhere else acts", () => {
    expect(isTapThrough(tap(a, 0), tap(b, 80, 100 + GESTURE_PX + 1))).toBe(false);
  });
  test("the first tap acts", () => {
    expect(isTapThrough(null, tap(a, 0))).toBe(false);
  });
});
