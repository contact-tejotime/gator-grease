"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { send, type ApiFailure } from "@/lib/send";
import { Button } from "./Button";
import { Notice } from "./Notice";

/** Reads the boxes of a form as the values the API expects. */
export type FormValues = {
  text: (name: string) => string;
  /** Whole number, or null when the box is empty. */
  number: (name: string) => number | null;
  /** Dollars typed as "170" or "$1,170.50" become cents. */
  cents: (name: string) => number | null;
  checked: (name: string) => boolean;
  all: (name: string) => string[];
};

const toNumber = (text: string) => {
  const cleaned = text.replace(/[$,\s]/g, "");
  return cleaned === "" ? null : Number(cleaned);
};

function read(form: FormData): FormValues {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    text,
    number: (name) => toNumber(text(name)),
    cents: (name) => {
      const dollars = toNumber(text(name));
      return dollars === null ? null : Math.round(dollars * 100);
    },
    checked: (name) => form.get(name) !== null,
    all: (name) => form.getAll(name).map(String),
  };
}

type ApiFormProps<T> = {
  method: "POST" | "PUT" | "PATCH";
  path: string;
  /** Turns the boxes into the body of the request. */
  body: (values: FormValues) => object;
  submitLabel: ReactNode;
  onSaved: (data: T) => void;
  /** The fields. Gets the message for each field that is wrong. */
  children: (errors: Record<string, string>) => ReactNode;
  /** Buttons next to the save button. */
  actions?: ReactNode;
  /** Full-width button, for phone screens. */
  block?: boolean;
  disabled?: boolean;
};

/** A form that saves through the API and shows what is wrong where it is. */
export function ApiForm<T = undefined>({
  method,
  path,
  body,
  submitLabel,
  onSaved,
  children,
  actions,
  block,
  disabled,
}: ApiFormProps<T>) {
  const ref = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A form inside a dialog must not also submit the one around it.
    event.stopPropagation();
    const form = event.currentTarget;
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await send<T>(method, path, body(read(new FormData(form))));
    setBusy(false);
    if (result.ok) {
      onSaved(result.data);
      return;
    }
    setError(result.error);
    // A message for a box that is not on this form still has to be seen.
    const hidden = Object.entries(result.error.fields).filter(
      ([name]) => !form.elements.namedItem(name),
    );
    if (hidden.length > 0) {
      setMessage(hidden.map(([, text]) => text).join(" "));
    } else if (Object.keys(result.error.fields).length === 0) {
      setMessage(result.error.message);
    }
  }

  // Once the messages are on the page: go to the first box that is wrong.
  useEffect(() => {
    if (error) {
      ref.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
    }
  }, [error]);

  return (
    <form
      ref={ref}
      className="stack"
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      {message && <Notice tone="error">{message}</Notice>}
      {children(error?.fields ?? {})}
      <div className="row">
        <Button type="submit" block={block} disabled={busy || disabled}>
          {busy ? "Saving" : submitLabel}
        </Button>
        {actions}
      </div>
    </form>
  );
}
