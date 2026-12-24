// The steps of the meal time picker, in minutes after midnight.

const MINUTE_STEP = 5;

/** A step of the hour, in minutes after midnight, that keeps the minutes. */
export function stepHour(minutes: number, n: number): number {
  return (minutes + n * 60 + 1440) % 1440;
}

/** A step of the minutes on the 5-minute grid that keeps the hour. */
export function stepMinute(minutes: number, n: number): number {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const snapped = n > 0 ? Math.floor(m / MINUTE_STEP) * MINUTE_STEP + MINUTE_STEP : Math.ceil(m / MINUTE_STEP) * MINUTE_STEP - MINUTE_STEP;
  return h * 60 + ((snapped + 60) % 60);
}

/** Switches the half of the day: AM 0..719, PM 720..1439. */
export function setHalf(minutes: number, pm: boolean): number {
  const inPm = minutes >= 720;
  return inPm === pm ? minutes : (minutes + 720) % 1440;
}
