"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Notice,
  Pill,
  TextField,
} from "@/components/ui";
import { dateTime, money } from "@/lib/format";
import {
  METHOD_LABEL,
  onlinePill,
  refundWords,
  type InvoiceRecord,
  type OnlinePayment,
} from "@/lib/invoices";
import { useAction } from "@/lib/useAction";

const toText = (cents: number) =>
  cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2);

const nameOf = (payment: OnlinePayment) =>
  payment.label ?? (payment.method ? METHOD_LABEL[payment.method] : "Card");

/** What was paid through Stripe, what went back, and what needs a person. */
export function OnlinePayments({ record }: { record: InvoiceRecord }) {
  const { timeZone } = record;
  return (
    <div className="card stack">
      <h2>Online payments</h2>
      {record.online.payments.map((payment) => {
        const pill = onlinePill(payment);
        return (
          <div key={payment.id} className="stack gap-6 rule-top rule-top--soft">
            <div className="spread">
              <span>
                <span className="fw-semibold">
                  {money(payment.amountCents)}, {nameOf(payment)}
                </span>
                <span className="subline">
                  {dateTime(payment.createdAt, timeZone)}
                  {payment.kind === "saved_card"
                    ? ", the saved card"
                    : ", by the customer on the invoice link"}
                  {!payment.live && ". Test, no real money"}
                </span>
              </span>
              <Pill tone={pill.tone}>{pill.label}</Pill>
            </div>
            {payment.status === "failed" && payment.reason && (
              <span className="muted">{payment.reason}</span>
            )}
            {payment.refunds.map((refund) => (
              <span key={refund.id} className="muted">
                {refundWords(refund, timeZone)}
              </span>
            ))}
            {payment.problem && <Notice tone="error">{payment.problem}</Notice>}
            {(payment.problem || payment.refundableCents > 0) && (
              <div className="row">
                {payment.refundableCents > 0 && (
                  <RefundButton record={record} payment={payment} />
                )}
                {payment.problem && <DoneButton paymentId={payment.id} />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The problem waits here and on the dashboard until someone presses this. */
function DoneButton({ paymentId }: { paymentId: string }) {
  const { run, busy, error } = useAction();
  return (
    <>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() =>
          void run("POST", `/online-payments/${paymentId}/close-problem`)
        }
      >
        Mark as done
      </Button>
      {error && <Notice tone="error">{error.message}</Notice>}
    </>
  );
}

function RefundButton({
  record,
  payment,
}: {
  record: InvoiceRecord;
  payment: OnlinePayment;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const most = payment.refundableCents;
  // Money that came in too much goes back first.
  const recorded =
    record.payments.find((row) => row.id === payment.paymentId)?.amountCents ??
    0;
  const tooMuch = payment.amountCents - recorded - payment.refundedCents;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Refund
      </Button>
      {open && (
        <Dialog
          title={`Refund, ${record.invoice.label}`}
          onClose={() => setOpen(false)}
        >
          <ApiForm
            method="POST"
            path={`/invoices/${record.invoice.id}/refunds`}
            body={(values) => ({
              onlinePaymentId: payment.id,
              amountCents: values.cents("amountCents"),
              reason: values.text("reason"),
            })}
            submitLabel="Give back"
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            }
          >
            {(errors) => (
              <>
                <p>
                  The money goes back to {nameOf(payment)}, and the customer
                  gets an email. It cannot be undone, and Stripe keeps its fee.
                </p>
                <TextField
                  label="Amount in dollars"
                  name="amountCents"
                  inputMode="decimal"
                  defaultValue={toText(
                    tooMuch > 0 ? Math.min(tooMuch, most) : most,
                  )}
                  hint={`At most ${money(most)}.${record.invoice.state === "paid" ? " The invoice stays paid." : ""}`}
                  error={errors.amountCents}
                />
                <TextField
                  label="Why you give it back"
                  name="reason"
                  maxLength={200}
                  hint="Only the office sees this."
                  error={errors.reason}
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}

/**
 * Charges the balance to the card the customer saved. It stays on the page
 * without its button once that is done, so the answer can be read.
 */
export function ChargeCard({
  record,
  cardLabel,
  canCharge,
}: {
  record: InvoiceRecord;
  cardLabel: string;
  canCharge: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{
    tone: "success" | "info" | "error";
    text: string;
  } | null>(null);
  const { run, busy, error, clearError } = useAction();
  const { invoice } = record;
  // It stays the same while the answer is on the screen.
  const [cents, setCents] = useState(invoice.balanceCents);
  const start = () => {
    setCents(invoice.balanceCents);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setResult(null);
    clearError();
  };
  const charge = () =>
    run<InvoiceRecord>(
      "POST",
      `/invoices/${invoice.id}/charge-card`,
      undefined,
      (answer) => {
        const last = answer.online.payments.at(-1);
        setResult(
          last?.status === "paid"
            ? {
                tone: "success",
                text: "Paid. The receipt and the service report go to the customer.",
              }
            : last?.status === "failed"
              ? {
                  tone: "error",
                  text: `Not charged: ${last.reason ?? "the card was refused."} The customer gets the invoice to pay it another way.`,
                }
              : {
                  tone: "info",
                  text: "Stripe has not answered yet. This page shows it as soon as it does: do not charge again.",
                },
        );
      },
    );
  return (
    <>
      {canCharge && (
        <Button variant="secondary" onClick={start}>
          Charge saved card
        </Button>
      )}
      {open && (
        <Dialog title={`Charge saved card, ${invoice.label}`} onClose={close}>
          {result ? (
            <div className="stack">
              <Notice tone={result.tone}>{result.text}</Notice>
              <div className="row">
                <Button onClick={close}>Close</Button>
              </div>
            </div>
          ) : (
            <div className="stack">
              <p>
                {money(cents)} is charged to {cardLabel} now. The customer
                agreed to this for their later visits, and gets a receipt.
              </p>
              {error && <Notice tone="error">{error.message}</Notice>}
              <div className="row">
                <Button disabled={busy} onClick={() => void charge()}>
                  {busy ? "Charging" : `Charge ${money(cents)}`}
                </Button>
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
