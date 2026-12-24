"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { send, type ApiFailure } from "@/lib/send";

/** Asks for an email with a link to choose a new password. */
export function ForgotPasswordForm() {
  const [state, setState] = useState<"form" | "busy" | "done">("form");
  const [error, setError] = useState<ApiFailure | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState("busy");
    setError(null);
    const result = await send("POST", "/auth/forgot-password", {
      email: form.get("email"),
    });
    if (!result.ok) setError(result.error);
    setState(result.ok ? "done" : "form");
  }

  if (state === "done") {
    // The same words for every email: do not tell who has a login.
    return (
      <div className="stack">
        <Notice tone="success">
          If this email has a login, a link to choose a new password is on its
          way. It works for 2 hours.
        </Notice>
        <p className="muted">
          No email after a few minutes? Ask the office for a new link.
        </p>
        <Link href="/login">Back to log in</Link>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {error && !error.fields.email && (
        <Notice tone="error">{error.message}</Notice>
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
      <Button type="submit" block disabled={state === "busy"}>
        {state === "busy" ? "Sending" : "Send me a link"}
      </Button>
      <Link href="/login">Back to log in</Link>
    </form>
  );
}
