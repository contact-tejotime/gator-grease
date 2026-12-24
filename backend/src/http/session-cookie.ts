import { parseCookie } from "cookie";
import type { Request, Response } from "express";
import type { Config } from "../config.ts";
import { SITES, type Site } from "../lib/roles.ts";

/**
 * Each Next.js app adds this header when it passes a request on. It picks the
 * cookie, so an office login and a technician login can live side by side in
 * one browser. It gives no rights: the session decides those.
 */
const SITE_HEADER = "x-gg-site";

const cookieName = (site: Site) => `gg_${site}`;

export function siteOf(request: Request): Site | null {
  const value = request.get(SITE_HEADER);
  return SITES.find((site) => site === value) ?? null;
}

export function readSessionToken(request: Request, site: Site): string | null {
  const cookies = parseCookie(request.get("cookie") ?? "");
  return cookies[cookieName(site)] ?? null;
}

const options = (config: Config) =>
  ({
    httpOnly: true,
    sameSite: "lax",
    // Phones on the office Wi-Fi reach a developer PC over plain http.
    secure: config.env === "production",
    path: "/",
  }) as const;

/**
 * The longest a browser keeps a cookie. The session in the database runs out
 * much earlier: SESSION_DAYS after the last use. Pages drawn on the server
 * cannot pass a renewed cookie on, so the database alone keeps the time.
 */
const COOKIE_LIFETIME = 400 * 24 * 60 * 60 * 1000;

export function setSessionCookie(
  response: Response,
  config: Config,
  site: Site,
  token: string,
): void {
  response.cookie(cookieName(site), token, {
    ...options(config),
    maxAge: COOKIE_LIFETIME,
  });
}

export function clearSessionCookie(
  response: Response,
  config: Config,
  site: Site,
): void {
  response.clearCookie(cookieName(site), options(config));
}
