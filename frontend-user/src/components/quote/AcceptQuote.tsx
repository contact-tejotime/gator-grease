"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Notice } from "@/components/ui";
import { quotePath } from "@/lib/quote";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

/** The quote with a name box below it and the Accept button at the bottom. */
export function AcceptQuote({
  token,
  children,
}: {
  token: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await send("POST", `${quotePath(token)}/accept`, {
      name: box.current?.value ?? "",
    });
    if (result.ok) {
      router.push(routes.customer.quoteAccepted(token));
      return;
    }
    setBusy(false);
    setError(result.error.fields.name ?? result.error.message);
    box.current?.focus();
  }

  return (
    <>
      <main className="mobile__body">
        {children}
        <form
          id={`${id}-form`}
          className="stack"
          noValidate
          onSubmit={(event) => void accept(event)}
        >
          <label className="label" htmlFor={id}>
            Type your full name to accept
          </label>
          <input
            ref={box}
            id={id}
            className="field field--signature"
            autoComplete="name"
            maxLength={120}
            aria-invalid={error ? true : undefined}
          />
          {error && <Notice tone="error">{error}</Notice>}
          <p className="muted">
            By accepting you approve this estimate. We will then send you
            appointment times.
          </p>
        </form>
      </main>
      <footer className="mobile__footer">
        <Button type="submit" form={`${id}-form`} block disabled={busy}>
          {busy ? "One moment" : "Accept quote"}
        </Button>
      </footer>
    </>
  );
}
