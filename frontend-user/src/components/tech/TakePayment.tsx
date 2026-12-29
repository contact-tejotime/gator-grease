"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, CheckField, Notice, TextField } from "@/components/ui";
import { money, time } from "@/lib/format";
import type { Delivery, TechPayment, TechPaymentAnswer } from "@/lib/invoices";
import { routes } from "@/lib/routes";
import { send, type ApiFailure } from "@/lib/send";
import { PayCode } from "./PayCode";

type Method = TechPayment["methods"][number];

const METHOD_LABEL: Record<Method, string> = {
  cash: "Cash",
  check: "Check",
  card: "Card, on the company's card reader",
};

const toText = (cents: number) =>
  cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2);

/** "170" or "$1,170.50" in cents. Null when it is not an amount. */
function toCents(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** Where messages went, in a sentence for the technician. */
function sentWords(sent: Delivery[], what: string): string {
  const queued = sent.filter((item) => item.status === "queued");
  if (sent.length === 0) {
    return `Nobody to send ${what} to: tell the office.`;
  }
  if (queued.length === 0) {
    return `Email and texts are switched off, so nothing was sent. Ask the office to send ${what}.`;
  }
  return `${what[0]?.toUpperCase()}${what.slice(1)} sent to ${queued.map((item) => item.to).join(" and ")}.`;
}

/**
 * Technician 4a. The customer pays on site: the technician records cash, a
 * check or a card payment taken on the company's reader. Or the customer scans
 * a code and pays on their own phone. No card is ever typed here.
 */
export function TakePayment({
  view,
  timeZone,
}: {
  view: TechPayment;
  timeZone: string;
}) {
  const router = useRouter();
  const { job, invoice } = view;
  const balance = invoice?.balanceCents ?? 0;
  const [method, setMethod] = useState<Method | "phone" | null>(null);
  const [amount, setAmount] = useState(toText(balance));
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [done, setDone] = useState<{ title: string; text: string } | null>(
    null,
  );
  /** The address in the code the customer scans. */
  const [code, setCode] = useState<string | null>(null);
  const cents = toCents(amount);

  async function showCode() {
    setError(null);
    setBusy(true);
    const result = await send<{ url: string }>(
      "POST",
      `/tech/jobs/${job.id}/payment/link`,
    );
    setBusy(false);
    if (result.ok) setCode(result.data.url);
    else setError(result.error);
  }

  /** The customer has paid on their phone. */
  function paidByPhone({ onItsWay }: NonNullable<TechPayment["invoice"]>) {
    setCode(null);
    setDone(
      onItsWay
        ? {
            title: "Payment on its way",
            text: "The customer paid from their bank account. The money takes up to 4 business days. There is nothing more to do here.",
          }
        : {
            title: "Paid in full",
            text: `The customer paid ${money(balance)} on their phone. The receipt and the service report go to ${view.sendsTo[0] ?? "the customer"}.`,
          },
    );
    router.refresh();
  }

  async function record() {
    setError(null);
    if (method === "phone") return showCode();
    if (!method) {
      setError(note("Choose how the customer paid."));
      return;
    }
    if (cents === null || cents <= 0) {
      setError(note("Type the amount you received, like 170 or 170.50."));
      return;
    }
    if (cents > balance) {
      setError(note(`The balance is ${money(balance)}. Record no more.`));
      return;
    }
    if (method === "check" && !reference.trim()) {
      setError(note("Type the check number."));
      return;
    }
    setBusy(true);
    const result = await send<TechPaymentAnswer>(
      "POST",
      `/tech/jobs/${job.id}/payment`,
      { method, amountCents: cents, reference: reference.trim() || null },
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const paid = result.data.balanceCents === 0;
    setDone({
      title: paid ? "Paid in full" : "Part payment recorded",
      text: paid
        ? sentWords(result.data.receipt, "the receipt and the service report")
        : `${money(result.data.balanceCents)} is still open. ${sentWords(result.data.invoiceSent, "the invoice for the rest")}`,
    });
    router.refresh();
  }

  async function skip() {
    setError(null);
    setBusy(true);
    const result = await send(
      "POST",
      `/tech/jobs/${job.id}/payment/skip`,
      undefined,
    );
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    router.push(routes.tech.done(job.id));
  }

  const header = (
    <header className="mobile__header">
      <Link href={routes.tech.done(job.id)}>Job complete</Link>
      <h1>Take payment</h1>
      <span className="muted">
        {job.place}, job {job.number}
      </span>
    </header>
  );

  if (done) {
    return (
      <>
        {header}
        <main className="mobile__body">
          <div className="card stack gap-6 card--success">
            <b>{done.title}</b>
            <span>{done.text}</span>
          </div>
        </main>
        <footer className="mobile__footer">
          <Button href={routes.tech.done(job.id)} block>
            Done
          </Button>
        </footer>
      </>
    );
  }

  if (code) {
    return (
      <>
        {header}
        <PayCode
          jobId={job.id}
          url={code}
          balanceCents={balance}
          onPaid={paidByPhone}
        />
        <footer className="mobile__footer">
          <Button variant="secondary" block onClick={() => setCode(null)}>
            Another way to pay
          </Button>
        </footer>
      </>
    );
  }

  if (view.blocked || !invoice) {
    return (
      <>
        {header}
        <main className="mobile__body">
          <div className="card stack gap-6">
            <b>No payment to take here</b>
            <span>{view.blocked ?? "This job has no invoice yet."}</span>
          </div>
        </main>
        <footer className="mobile__footer">
          <Button href={routes.tech.done(job.id)} block>
            Back to the job
          </Button>
        </footer>
      </>
    );
  }

  return (
    <>
      {header}
      <main className="mobile__body">
        <div className="card stack">
          <div className="spread">
            <span>Invoice {invoice.label}</span>
            <b>{money(invoice.totalCents)}</b>
          </div>
          {invoice.paidCents > 0 && (
            <div className="spread">
              <span className="muted">Paid already</span>
              <span>{money(-invoice.paidCents)}</span>
            </div>
          )}
          <div className="spread rule-top">
            <b>Balance due</b>
            <b className="text-xl">{money(balance)}</b>
          </div>
        </div>
        <fieldset className="plain-fieldset stack gap-6">
          <legend className="label">How the customer pays</legend>
          {view.methods.map((choice) => (
            <CheckField
              key={choice}
              radio
              name="method"
              value={choice}
              checked={method === choice}
              onChange={() => setMethod(choice)}
            >
              {METHOD_LABEL[choice]}
            </CheckField>
          ))}
          {view.payByPhone && (
            <CheckField
              radio
              name="method"
              value="phone"
              checked={method === "phone"}
              onChange={() => setMethod("phone")}
            >
              On their own phone, by card or bank. You show a code
            </CheckField>
          )}
        </fieldset>
        {method !== "phone" && (
          <TextField
            label="Amount received"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            hint="Less than the balance is a part payment: the invoice goes out for the rest."
            error={error?.fields.amountCents}
          />
        )}
        {method === "check" && (
          <TextField
            label="Check number"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            error={error?.fields.reference}
          />
        )}
        {method === "card" && (
          <TextField
            label="Approval code from the reader, optional"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            error={error?.fields.reference}
          />
        )}
        {error && Object.keys(error.fields).length === 0 && (
          <Notice tone="error">{error.message}</Notice>
        )}
        <div className="card stack gap-4 card--notice">
          <b>Paid in full means report sent</b>
          <span>
            The service report goes to the customer as soon as this payment is
            recorded
            {view.sendsTo.length > 0 ? `, to ${view.sendsTo[0]}` : ""}.
          </span>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Not paying now? Skip this step.{" "}
          {view.savedCard
            ? `The saved card, ${view.savedCard}, is charged`
            : "The invoice goes to the customer by email and text"}
          {invoice.heldUntil
            ? `, by itself at ${time(invoice.heldUntil, timeZone)} if you do nothing`
            : ""}
          .
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void skip()}
          style={{ flex: 1, minHeight: 54 }}
        >
          Skip
        </Button>
        <Button
          disabled={busy}
          onClick={() => void record()}
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
        >
          {method === "phone"
            ? busy
              ? "Making the code"
              : "Show the code"
            : busy
              ? "Saving"
              : `Record ${cents !== null && cents > 0 ? money(cents) : "payment"}`}
        </Button>
      </footer>
    </>
  );
}

const note = (message: string): ApiFailure => ({
  code: "check",
  message,
  fields: {},
  details: {},
});
