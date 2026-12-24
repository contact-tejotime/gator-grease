import { pino } from "pino";

export type Logger = ReturnType<typeof createLogger>;

export function createLogger(level: string) {
  return pino({ level, base: null });
}
