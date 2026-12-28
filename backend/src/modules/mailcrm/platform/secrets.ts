import { hkdfSync } from "node:crypto";
import { createBox } from "../../../lib/crypto.ts";
import { env } from "./env.ts";

/** Sealed values start with this, so a value saved before sealing can still be read. */
const PREFIX = "enc1:";
const box = createBox(env.APP_SECRET, "mailcrm");

/** Encrypts what must be readable again: webhook secrets, hook headers, scheduled backup passwords. */
export function seal(value: string): string;
export function seal(value: string | null | undefined): string | null;
export function seal(value: string | null | undefined): string | null {
  return value ? PREFIX + box.seal(value) : (value ?? null);
}

export function unseal(value: string): string;
export function unseal(value: string | null | undefined): string | null;
export function unseal(value: string | null | undefined): string | null {
  if (!value) return value ?? null;
  return value.startsWith(PREFIX)
    ? box.open(value.slice(PREFIX.length))
    : value;
}

/** A 32-byte key for one purpose, made from APP_SECRET. */
export function deriveKey(purpose: string): Buffer {
  return Buffer.from(
    hkdfSync("sha256", env.APP_SECRET, "gator-grease", purpose, 32),
  );
}
