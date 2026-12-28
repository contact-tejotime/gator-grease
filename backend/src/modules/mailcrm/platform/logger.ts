import { pino } from "pino";
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: null,
  redact: {
    paths: ["*.password", "*.token", "*.code", "*.apiKey", "*.secret"],
    censor: "[redacted]",
  },
});
