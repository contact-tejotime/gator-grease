import { loginPath } from "./paths";

export type ApiFailure = {
  code: string;
  message: string;
  /** Message per form field. */
  fields: Record<string, string>;
  details: Record<string, unknown>;
};

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; error: ApiFailure };

const failure = (code: string, message: string): ApiFailure => ({
  code,
  message,
  fields: {},
  details: {},
});

/** Reads something from the browser. Null when that did not work. */
export async function load<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`/api/v1${path}`);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Saves something from the browser. It never throws: check "ok". */
export async function send<T = undefined>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: object,
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers: body && { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      error: failure(
        "offline",
        "No connection. Check your signal and try again.",
      ),
    };
  }

  const answer = (await response.json().catch(() => null)) as {
    error?: Partial<ApiFailure>;
  } | null;
  if (response.ok) return { ok: true, data: answer as T };

  const error = {
    ...failure("server_error", "Something went wrong. Try again."),
    ...answer?.error,
  };
  if (error.code === "not_logged_in") {
    window.location.assign(
      loginPath(window.location.pathname + window.location.search),
    );
  }
  return { ok: false, error };
}
