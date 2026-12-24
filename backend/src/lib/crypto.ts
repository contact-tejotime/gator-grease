import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

/* ---------- Tokens: logins, invites, password links ---------- */

/** A random token of 256 bits. Give it to the person, store only its hash. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database keeps. A plain hash is enough: the token is random. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/* ---------- Passwords ---------- */

/** 32 MB and about 0.1 s per try: OWASP's scrypt setting for small servers. */
const SCRYPT = { log2N: 15, r: 8, p: 3 };
const KEY_LENGTH = 32;

function derive(
  password: string,
  salt: Buffer,
  { log2N, r, p }: typeof SCRYPT,
): Promise<Buffer> {
  const options: ScryptOptions = {
    N: 2 ** log2N,
    r,
    p,
    maxmem: 256 * 2 ** log2N * r,
  };
  return new Promise((resolve, reject) => {
    // NFKC: the same password typed on another keyboard gives the same bytes.
    scrypt(
      password.normalize("NFKC"),
      salt,
      KEY_LENGTH,
      options,
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT);
  return [
    "scrypt",
    SCRYPT.log2N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [scheme, log2N, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), {
    log2N: Number(log2N),
    r: Number(r),
    p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let placeholderHash: Promise<string> | undefined;

/**
 * Spends the same time as a real check. Used when the email is unknown, so the
 * answer time does not tell which emails have a login.
 */
export async function pretendToVerifyPassword(password: string): Promise<void> {
  placeholderHash ??= hashPassword(newToken());
  await verifyPassword(password, await placeholderHash);
}

/* ---------- Text that must be readable again (links waiting to be sent) ---------- */

/** AES-256-GCM with a key made from APP_SECRET for one purpose. */
export function createBox(appSecret: string, purpose: string) {
  const key = Buffer.from(
    hkdfSync("sha256", appSecret, "gator-grease", purpose, 32),
  );
  return {
    seal(text: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
    },
    open(sealed: string): string {
      const raw = Buffer.from(sealed, "base64");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        raw.subarray(0, 12),
        { authTagLength: 16 },
      );
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([
        decipher.update(raw.subarray(28)),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}

export type Box = ReturnType<typeof createBox>;
