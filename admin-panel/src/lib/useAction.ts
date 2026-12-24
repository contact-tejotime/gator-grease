"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send, type ApiFailure } from "./send";

/** Runs one change from a button, and draws the page again when it worked. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);

  async function run<T = undefined>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: object,
    then?: (data: T) => void,
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    const result = await send<T>(method, path, body);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    then?.(result.data);
    router.refresh();
    return true;
  }

  return { run, busy, error, clearError: () => setError(null) };
}
