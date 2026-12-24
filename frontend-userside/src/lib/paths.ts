import { PUBLIC_PATHS } from "./site";

/** Tells the page which address was asked for. Set in proxy.ts. */
export const PATH_HEADER = "x-gg-path";

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/** The log in page, which returns the person to this address afterwards. */
export function loginPath(from?: string | null): string {
  return from && from !== "/"
    ? `/login?next=${encodeURIComponent(from)}`
    : "/login";
}

/** Only an address inside this site: a link must not send people elsewhere. */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  try {
    const url = new URL(next, "http://site.local");
    if (url.origin !== "http://site.local" || isPublicPath(url.pathname)) {
      return "/";
    }
    return url.pathname + url.search;
  } catch {
    return "/";
  }
}
