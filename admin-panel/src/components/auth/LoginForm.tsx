"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { send, type ApiFailure } from "@/lib/send";

/** Log in with email and password. "next" is an address inside this site. */
export function LoginForm({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await send("POST", "/auth/login", {
      email: form.get("email"),
      password: form.get("password"),
    });
    if (result.ok) {
      // A full page load, so nothing of an earlier login stays behind.
      window.location.assign(next);
      return;
    }
    setError(result.error);
    setBusy(false);
  }

  const otherSite = error?.details.url;
  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {error && !Object.keys(error.fields).length && (
        <Notice tone="error">
          {error.message}{" "}
          {typeof otherSite === "string" && <a href={otherSite}>Go there</a>}
        </Notice>
      )}
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        required
        error={error?.fields.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={error?.fields.password}
      />
      <Button type="submit" block disabled={busy}>
        {busy ? "Logging in" : "Log in"}
      </Button>
      <Link href="/forgot-password">Forgot your password?</Link>
    </form>
  );
}
