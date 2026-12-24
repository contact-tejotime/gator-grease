import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, loginPath, PATH_HEADER } from "@/lib/paths";
import { SESSION_COOKIE } from "@/lib/site";

/**
 * Sends visitors without a login cookie to the log in page before anything is
 * drawn. This is for speed only: the API checks the login and the role on
 * every request.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!isPublicPath(pathname) && !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(
      new URL(loginPath(pathname + search), request.url),
    );
  }
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Everything but the API, the health check and files.
  matcher: ["/((?!api/|healthz|_next/|favicon.ico).*)"],
};
