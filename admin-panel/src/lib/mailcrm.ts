import "server-only";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { callApi } from "./api";
import { loginPath, PATH_HEADER } from "./paths";

export type MailcrmRead<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string | null; message: string };

/**
 * Reads MailCRM data for a page. Without a login it goes to the log in page. Any other problem is
 * an answer, not an error, so the page can say in place what went wrong.
 */
export async function getMailcrm<T>(path: string): Promise<MailcrmRead<T>> {
  let response: Response;
  try {
    response = await callApi(`/mailcrm/${path}`);
  } catch (error) {
    unstable_rethrow(error);
    console.error("MailCRM: the API is not reachable.", error);
    return {
      ok: false,
      status: 503,
      code: "UNAVAILABLE",
      message: "The server cannot be reached right now. Try again in a minute.",
    };
  }
  if (response.status === 401) {
    redirect(loginPath((await headers()).get(PATH_HEADER)));
  }
  const answer = (await response.json().catch(() => ({}))) as T & {
    error?: { code?: string; message?: string };
  };
  if (response.ok) return { ok: true, data: answer };
  return {
    ok: false,
    status: response.status,
    code: answer.error?.code ?? null,
    message: answer.error?.message ?? `The API answered ${response.status}.`,
  };
}
