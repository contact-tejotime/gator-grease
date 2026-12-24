"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { send, type ApiFailure } from "@/lib/send";

type ChoosePasswordFormProps = {
  purpose: "invite" | "reset";
  token: string;
  /** Lets password managers save the password under the right login. */
  email: string;
};

const PATHS = {
  invite: "/auth/accept-invite",
  reset: "/auth/reset-password",
} as const;

/** Chooses the password behind an invite or reset link, then logs in. */
export function ChoosePasswordForm({
  purpose,
  token,
  email,
}: ChoosePasswordFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [mismatch, setMismatch] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get("password");
    const same = password === form.get("repeat");
    setError(null);
    setMismatch(!same);
    if (!same) return;

    setBusy(true);
    const result = await send<{ loggedIn: boolean }>("POST", PATHS[purpose], {
      token,
      password,
    });
    if (result.ok) {
      window.location.assign(result.data.loggedIn ? "/" : "/login");
      return;
    }
    setError(result.error);
    setBusy(false);
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {error && !error.fields.password && (
        <Notice tone="error">
          {error.message}{" "}
          {error.code === "link_expired" && (
            <Link href="/forgot-password">Get a new link</Link>
          )}
        </Notice>
      )}
      <TextField
        label="Email"
        type="email"
        autoComplete="username"
        value={email}
        readOnly
      />
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 10 characters. A few words in a row work well."
        error={error?.fields.password}
      />
      <TextField
        label="New password again"
        name="repeat"
        type="password"
        autoComplete="new-password"
        required
        error={mismatch ? "The two passwords are not the same." : undefined}
      />
      <Button type="submit" block disabled={busy}>
        {busy ? "Saving" : "Save and log in"}
      </Button>
    </form>
  );
}
