import "server-only";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { backendUrl } from "./backend";
import { loginPath, PATH_HEADER } from "./paths";
import { SESSION_COOKIE, SITE } from "./site";
import type { CurrentUser, Role } from "./user";

/**
 * Calls the API as the signed-in person, while a page is drawn on the server.
 * `io()` keeps the call, and all that follows it, out of pages drawn ahead of
 * time, so nobody is shown old data or yesterday's date.
 */
async function callApi(path: string): Promise<Response> {
  await io();
  const session = (await cookies()).get(SESSION_COOKIE);
  const forwardedFor = (await headers()).get("x-forwarded-for");
  return fetch(`${backendUrl()}/api/v1${path}`, {
    cache: "no-store",
    headers: {
      "x-gg-site": SITE,
      ...(session && { cookie: `${SESSION_COOKIE}=${session.value}` }),
      ...(forwardedFor && { "x-forwarded-for": forwardedFor }),
    },
  });
}

/**
 * Reads data for a page. Without a login it goes to the log in page; a record
 * that is missing, or not for this person, shows "not found".
 */
export async function apiGet<T>(path: string): Promise<T> {
  const response = await callApi(path);
  return readAnswer<T>(response, path);
}

/**
 * Like apiGet, but a 409 gives null: the record is there, it is just not
 * ready for this page, for example a report before the job starts.
 */
export async function apiGetReady<T>(path: string): Promise<T | null> {
  const response = await callApi(path);
  if (response.status === 409) return null;
  return readAnswer<T>(response, path);
}

async function readAnswer<T>(response: Response, path: string): Promise<T> {
  if (response.status === 401) {
    redirect(loginPath((await headers()).get(PATH_HEADER)));
  }
  // 400: the address of the page holds a value the API does not know.
  if ([400, 403, 404].includes(response.status)) notFound();
  if (!response.ok) {
    throw new Error(`The API answered ${response.status} for ${path}.`);
  }
  return (await response.json()) as T;
}

/** Reads what a private link opens. Null when the link does not work. */
export async function apiFind<T>(path: string): Promise<T | null> {
  const response = await callApi(path);
  if (response.status === 400 || response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`The API answered ${response.status} for a link.`);
  }
  return (await response.json()) as T;
}

/** The signed-in person. Asked once per page, however many parts need it. */
export const getCurrentUser = cache(() => apiGet<CurrentUser>("/auth/me"));

/** The signed-in person, or null. For pages that open without a login. */
export async function findCurrentUser(): Promise<CurrentUser | null> {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const response = await callApi("/auth/me");
  return response.ok ? ((await response.json()) as CurrentUser) : null;
}

/** Shows "not found" to everyone without this role. The API checks it too. */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user.roles.includes(role)) notFound();
  return user;
}
