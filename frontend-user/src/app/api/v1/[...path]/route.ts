import type { NextRequest } from "next/server";
import { backendUrl } from "@/lib/backend";
import { SESSION_COOKIE, SITE } from "@/lib/site";

/*
 * The browser only talks to this app. This handler passes /api/v1/... on to
 * the backend, and streams the body both ways, so large photos never sit in
 * memory here.
 */

const TO_BACKEND = [
  "accept",
  "content-type",
  "content-length",
  "user-agent",
  "x-file-name",
  "x-forwarded-for",
];
/** MailCRM's API for scripts (docs/mailcrm.md) logs in with a key in a header, not a cookie. */
const KEY_API = "/api/v1/mailcrm-api/";
const KEY_HEADERS = ["authorization", "x-api-key", "mcp-protocol-version"];
/** Stripe signs its messages about payments. Only they carry this header. */
const STRIPE_WEBHOOK = "/api/v1/public/stripe/webhook";
const TO_BROWSER = [
  "cache-control",
  "content-disposition",
  "content-length",
  "content-security-policy",
  "content-type",
  // The portal's links to a quote, an invoice and the office's look on.
  "location",
  "retry-after",
  "x-content-type-options",
];

const problem = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

/** True when a page of another site sent this request. */
function isCrossSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return URL.parse(origin)?.host !== host;
}

async function forward(request: NextRequest): Promise<Response> {
  const reads = request.method === "GET" || request.method === "HEAD";
  if (!reads && isCrossSite(request)) {
    return problem(403, "cross_site", "This request came from another site.");
  }

  const headers = new Headers({ "x-gg-site": SITE });
  const { pathname } = request.nextUrl;
  const more = pathname.startsWith(KEY_API)
    ? KEY_HEADERS
    : pathname === STRIPE_WEBHOOK
      ? ["stripe-signature"]
      : [];
  for (const name of [...TO_BACKEND, ...more]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const session = request.cookies.get(SESSION_COOKIE);
  if (session) headers.set("cookie", `${SESSION_COOKIE}=${session.value}`);

  let response: Response;
  try {
    response = await fetch(
      backendUrl() + request.nextUrl.pathname + request.nextUrl.search,
      {
        method: request.method,
        headers,
        body: reads ? undefined : request.body,
        // Needed by Node to send a body that is still arriving.
        duplex: "half",
        redirect: "manual",
        cache: "no-store",
        signal: request.signal,
      } as RequestInit,
    );
  } catch (error) {
    if (!request.signal.aborted)
      console.error("The API is not reachable.", error);
    return problem(
      503,
      "unavailable",
      "The server cannot be reached right now. Try again in a minute.",
    );
  }

  const answer = new Headers();
  for (const name of TO_BROWSER) {
    const value = response.headers.get(name);
    if (value) answer.set(name, value);
  }
  for (const cookie of response.headers.getSetCookie()) {
    answer.append("set-cookie", cookie);
  }
  return new Response(response.body, {
    status: response.status,
    headers: answer,
  });
}

export {
  forward as DELETE,
  forward as GET,
  forward as PATCH,
  forward as POST,
  forward as PUT,
};
