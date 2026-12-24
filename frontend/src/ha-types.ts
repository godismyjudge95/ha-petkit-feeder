/** Home Assistant's user settings for times and numbers (Profile → General). */
export interface HaLocale {
  language: string;
  /** "12", "24", "language" (from the language) or "system" (from the browser). */
  time_format: string;
  /** "language", "system", "comma_decimal", "decimal_comma", "space_comma" or "none". */
  number_format: string;
}

export interface HomeAssistant {
  config: { time_zone: string };
  locale?: HaLocale;
  connection: {
    subscribeMessage<T>(
      callback: (message: T) => void,
      message: Record<string, unknown>,
      options?: { resubscribe?: boolean },
    ): Promise<() => Promise<void>>;
    addEventListener(event: "ready" | "disconnected", listener: () => void): void;
    removeEventListener(event: "ready" | "disconnected", listener: () => void): void;
  };
  callWS<T>(message: Record<string, unknown>): Promise<T>;
}
