import "server-only";

/** Read on every request, so one image works in every environment. */
export function backendUrl(): string {
  const url = process.env.BACKEND_URL;
  if (!url) throw new Error("BACKEND_URL is not set.");
  return url.replace(/\/+$/, "");
}
