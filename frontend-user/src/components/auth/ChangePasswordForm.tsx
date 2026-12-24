"use client";

import { useState, type FormEvent } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { send, type ApiFailure } from "@/lib/send";

/** Changes the password of the signed-in person. */
export function ChangePasswordForm() {
  const [state, setState] = useState<"form" | "busy" | "saved">("form");
  const [error, setError] = useState<ApiFailure | null>(null);
  const [mismatch, setMismatch] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const newPassword = form.get("newPassword");
    const same = newPassword === form.get("repeat");
    setError(null);
    setMismatch(!same);
    setState("form");
    if (!same) return;

    setState("busy");
    const result = await send("POST", "/auth/change-password", {
      currentPassword: form.get("currentPassword"),
      newPassword,
    });
    if (result.ok) element.reset();
    else setError(result.error);
    setState(result.ok ? "saved" : "form");
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {state === "saved" && (
        <Notice tone="success">
          Password changed. Your other devices are logged out.
        </Notice>
      )}
      {error && !Object.keys(error.fields).length && (
        <Notice tone="error">{error.message}</Notice>
      )}
      <TextField
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        error={error?.fields.currentPassword}
      />
      <TextField
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 10 characters."
        error={error?.fields.newPassword}
      />
      <TextField
        label="New password again"
        name="repeat"
        type="password"
        autoComplete="new-password"
        required
        error={mismatch ? "The two passwords are not the same." : undefined}
      />
      <div className="row">
        <Button type="submit" disabled={state === "busy"}>
          {state === "busy" ? "Saving" : "Change password"}
        </Button>
      </div>
    </form>
  );
}
