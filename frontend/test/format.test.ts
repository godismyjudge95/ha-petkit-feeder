import { describe, expect, test } from "bun:test";
import { Format, addDays, duration, hmOf, minutesOf, numberLocale, scoops, uses12h } from "../src/format";

const TZ = "America/Chicago";
const en = new Format({ language: "en", time_format: "language", number_format: "language" }, TZ);
const h24 = new Format({ language: "en", time_format: "24", number_format: "language" }, TZ);
const de = new Format({ language: "de", time_format: "language", number_format: "language" }, TZ);
// Thursday 2026-12-24 14:20 in Chicago (UTC−6).
const NOW = Date.UTC(2026, 11, 24, 20, 20) / 1000;

describe("clock times", () => {
  test("follow Home Assistant's time format", () => {
    expect(en.clock(NOW)).toBe("2:20 PM");
    expect(h24.clock(NOW)).toBe("14:20");
    expect(de.clock(NOW)).toBe("14:20");
    expect(new Format({ language: "de", time_format: "12", number_format: "language" }, TZ).hour12).toBe(true);
  });
  test("a meal's HH:MM", () => {
    expect(en.hm("08:05")).toBe("8:05 AM");
    expect(en.hm("00:00")).toBe("12:00 AM");
    expect(h24.hm("18:30")).toBe("18:30");
  });
  test("in Home Assistant's time zone, not the browser's", () => {
    expect(new Format(undefined, "Asia/Tokyo").dateKey(NOW)).toBe("2026-12-25");
    expect(en.dateKey(NOW)).toBe("2026-12-24");
  });
  test("when: today, tomorrow, this week, later", () => {
    expect(en.when(NOW + 3600, NOW)).toBe("3:20 PM");
    expect(en.when(NOW + 18 * 3600, NOW)).toBe("Tomorrow 8:20 AM");
    expect(en.when(NOW - 24 * 3600, NOW)).toBe("Yesterday 2:20 PM");
    expect(en.when(NOW + 3 * 86400, NOW)).toBe("Sun 2:20 PM");
    expect(en.when(NOW - 5 * 86400, NOW)).toBe("Dec 19 2:20 PM");
  });
});

describe("dates", () => {
  test("weekdays start on Monday", () => {
    expect(en.weekday(0)).toBe("Mon");
    expect(en.weekday(6)).toBe("Sun");
    expect(en.weekdayOf("2026-12-24")).toBe(3);
  });
  test("labels", () => {
    expect(en.day("2026-12-22")).toBe("Dec 22");
    expect(en.longDay("2026-12-22")).toBe("Tuesday, December 22");
  });
  test("addDays crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  test("HH:MM and minutes", () => {
    expect(minutesOf("07:45")).toBe(465);
    expect(hmOf(465)).toBe("07:45");
    expect(hmOf(-15)).toBe("23:45");
  });
});

describe("numbers and weights", () => {
  test("one decimal in ounces, whole grams", () => {
    expect(en.weight(14, "oz")).toBe("0.5 oz");
    expect(en.weight(42, "oz")).toBe("1.5 oz");
    expect(en.weight(14.4, "g")).toBe("14 g");
    expect(en.weight(1500, "g")).toBe("1,500 g");
  });
  test("in Home Assistant's number format", () => {
    expect(de.weight(42, "oz")).toBe("1,5 oz");
    expect(numberLocale({ language: "en", time_format: "", number_format: "decimal_comma" })).toBe("de-DE");
    expect(new Format({ language: "en", time_format: "", number_format: "none" }, TZ).number(1500)).toBe("1500");
  });
  test("no minus zero", () => {
    expect(en.number(-0.01, 1)).toBe("0.0");
  });
});

describe("words", () => {
  test("durations", () => {
    expect(duration(20)).toBe("<1 min");
    expect(duration(42 * 60 + 50)).toBe("42 min");
    expect(duration(3 * 3600 + 12 * 60)).toBe("3 h 12 min");
    expect(duration(7200)).toBe("2 h");
  });
  test("scoops", () => {
    expect(scoops(1)).toBe("1 scoop");
    expect(scoops(3)).toBe("3 scoops");
  });
  test("12-hour from the language", () => {
    expect(uses12h({ language: "en", time_format: "language", number_format: "" })).toBe(true);
    expect(uses12h({ language: "fr", time_format: "language", number_format: "" })).toBe(false);
  });
});
