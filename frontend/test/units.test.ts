import { describe, expect, test } from "bun:test";
import { GRAMS_PER_OZ, MAX_SCOOP_G, fromUser, nudgeScoop, roundUser, toUser } from "../src/units";

describe("units", () => {
  test("ounces and grams", () => {
    expect(toUser(GRAMS_PER_OZ, "oz")).toBeCloseTo(1);
    expect(fromUser(1, "oz")).toBeCloseTo(28.3495);
    expect(toUser(14, "g")).toBe(14);
    expect(roundUser(0.4938, "oz")).toBe(0.5);
    expect(roundUser(14.4, "g")).toBe(14);
  });
});

describe("nudgeScoop", () => {
  test("steps 0.1 oz on the grid", () => {
    expect(toUser(nudgeScoop(14, 1, "oz"), "oz")).toBeCloseTo(0.6);
    expect(toUser(nudgeScoop(14, -1, "oz"), "oz")).toBeCloseTo(0.4);
  });
  test("steps 1 g", () => {
    expect(nudgeScoop(14.4, 1, "g")).toBe(15);
    expect(nudgeScoop(14, -1, "g")).toBe(13);
  });
  test("stays in the range the integration accepts", () => {
    expect(nudgeScoop(1, -1, "g")).toBe(1);
    expect(nudgeScoop(100, 1, "g")).toBe(MAX_SCOOP_G);
    expect(toUser(nudgeScoop(2.9, -1, "oz"), "oz")).toBeCloseTo(0.1);
    expect(nudgeScoop(MAX_SCOOP_G, 1, "oz")).toBeLessThanOrEqual(MAX_SCOOP_G);
  });
});
