"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LinesEditor } from "@/components/jobs/LinesEditor";
import {
  ApiForm,
  Button,
  Dialog,
  Notice,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import { money } from "@/lib/format";
import type { InvoiceRecord } from "@/lib/invoices";
import type { Line, PriceItem } from "@/lib/jobs";
import { useAction } from "@/lib/useAction";

type Delivery = {
  channel: "email" | "text";
  to: string;
  status: "queued" | "not_configured";
};

/** What went out, in a sentence. Switched-off messages are said plainly. */
function deliveryWords(sent: Delivery[]): {
  text: string;
  tone: "success" | "info";
} {
  if (sent.length === 0) {
    return {
      text: "Nothing was sent: the customer has no email or mobile number on file.",
      tone: "info",
    };
  }
  const off = sent.filter((item) => item.status === "not_configured");
  if (off.length === sent.length) {
    return {
      text: 'Email and texts are switched off, so nothing was sent. The job diary says "not sent". The invoice counts as sent: download the PDF and give it to the customer yourself.',
      tone: "info",
    };
  }
  const to = sent
    .filter((item) => item.status === "queued")
    .map((item) => item.to)
    .join(" and ");
  return {
    text: `Sent to ${to}.${off.length > 0 ? " Some messages are switched off and were not sent." : ""}`,
    tone: "success",
  };
}

/**
 * "Send invoice" for a draft, "Send reminder" for one that is not paid. What
 * it does is fixed when the dialog opens: once sent, the draft becomes an
 * invoice to remind about, and the answer stays on the screen.
 */
export function SendInvoice({
  record,
  openNow = false,
}: {
  record: InvoiceRecord;
  /** Opens "Send reminder" at once: the dashboard sent the office here. */
  openNow?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"send" | "remind" | null>(
    openNow && record.invoice.status !== "draft" ? "remind" : null,
  );
  const [result, setResult] = useState<ReturnType<typeof deliveryWords> | null>(
    null,
  );
  const { invoice, recipients } = record;
  const close = () => {
    setMode(null);
    setResult(null);
    // Back to the plain address, so a reload does not open it again.
    if (openNow) router.replace(`/invoices/${invoice.id}`, { scroll: false });
  };
  const now = invoice.status === "draft" ? "send" : "remind";
  const reminder = (mode ?? now) === "remind";
  const title = reminder ? "Send reminder" : "Send invoice";
  return (
    <>
      <Button
        variant={now === "remind" ? "secondary" : "primary"}
        onClick={() => setMode(now)}
      >
        {now === "remind" ? "Send reminder" : "Send invoice"}
      </Button>
      {mode && (
        <Dialog title={`${title}, ${invoice.label}`} onClose={close}>
          {result ? (
            <div className="stack">
              <Notice tone={result.tone}>{result.text}</Notice>
              <div className="row">
                <Button onClick={close}>Close</Button>
              </div>
            </div>
          ) : (
            <ApiForm<{ sent: Delivery[] }>
              method="POST"
              path={`/invoices/${invoice.id}/${reminder ? "remind" : "send"}`}
              body={(values) => ({
                email: values.text("email"),
                mobile: values.text("mobile"),
              })}
              submitLabel={reminder ? "Send reminder" : "Send invoice"}
              onSaved={(answer) => {
                setResult(deliveryWords(answer.sent));
                router.refresh();
              }}
              actions={
                <Button variant="secondary" onClick={close}>
                  Cancel
                </Button>
              }
            >
              {(errors) => (
                <>
                  <p>
                    {reminder
                      ? `${money(invoice.balanceCents)} is still open. The reminder carries the invoice link and the PDF.`
                      : `The customer gets the invoice link, the PDF and how to pay. ${money(invoice.totalCents)}, ${invoice.terms.toLowerCase()}.`}
                  </p>
                  <TextField
                    label="Email"
                    name="email"
                    type="email"
                    defaultValue={recipients.emails[0] ?? ""}
                    hint={
                      recipients.emails.length > 1
                        ? `Also on file: ${recipients.emails.slice(1).join(", ")}`
                        : undefined
                    }
                    error={errors.email}
                  />
                  <TextField
                    label="Mobile for a text, optional"
                    name="mobile"
                    type="tel"
                    defaultValue={recipients.mobile ?? ""}
                    error={errors.mobile}
                  />
                </>
              )}
            </ApiForm>
          )}
        </Dialog>
      )}
    </>
  );
}

const toText = (cents: number) =>
  cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2);

/** Money received by cash, check, bank transfer or a card taken elsewhere. */
export function RecordPayment({ record }: { record: InvoiceRecord }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { invoice, today } = record;
  return (
    <>
      <Button
        variant={invoice.status === "draft" ? "secondary" : "primary"}
        onClick={() => setOpen(true)}
      >
        Record payment
      </Button>
      {open && (
        <Dialog
          title={`Record payment, ${invoice.label}`}
          onClose={() => setOpen(false)}
        >
          <ApiForm
            method="POST"
            path={`/invoices/${invoice.id}/payments`}
            body={(values) => ({
              amountCents: values.cents("amountCents"),
              method: values.text("method"),
              paidOn: values.text("paidOn"),
              reference: values.text("reference"),
              note: values.text("note"),
            })}
            submitLabel="Record payment"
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
                {invoice.status === "draft" && (
                  <Notice>
                    The invoice is still a draft. Recording a payment issues it
                    with today&apos;s date.
                  </Notice>
                )}
                {invoice.onItsWay && (
                  <Notice>
                    An online payment for this invoice is on its way already. If
                    you record another one, the money that comes in too much
                    must go back to the customer.
                  </Notice>
                )}
                <TextField
                  label="Amount in dollars"
                  name="amountCents"
                  inputMode="decimal"
                  defaultValue={toText(invoice.balanceCents)}
                  hint={`The balance is ${money(invoice.balanceCents)}. At zero the service report goes to the customer.`}
                  error={errors.amountCents}
                />
                <SelectField
                  label="How it was paid"
                  name="method"
                  defaultValue="check"
                  error={errors.method}
                >
                  <option value="check">Check</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">
                    Card, taken on our reader or by phone
                  </option>
                </SelectField>
                <TextField
                  label="Date received"
                  name="paidOn"
                  type="date"
                  max={today}
                  defaultValue={today}
                  error={errors.paidOn}
                />
                <TextField
                  label="Check number or reference, optional"
                  name="reference"
                  error={errors.reference}
                />
                <TextAreaField
                  label="Note, optional"
                  name="note"
                  rows={2}
                  error={errors.note}
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}

/** A draft's lines and note. Lines from a job keep their job. */
export function EditInvoice({
  record,
  prices,
}: {
  record: InvoiceRecord;
  prices: PriceItem[];
}) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [note, setNote] = useState(record.invoice.note ?? "");
  const { run, busy, error, clearError } = useAction();
  const start = () => {
    setNote(record.invoice.note ?? "");
    setLines(
      record.lines.map((line) => ({
        priceItemId: null,
        jobId: line.jobId,
        description: line.description,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
      })),
    );
  };
  const close = () => {
    setLines(null);
    clearError();
  };
  return (
    <>
      <Button variant="secondary" onClick={start}>
        Change lines
      </Button>
      {lines && (
        <Dialog title={`Change ${record.invoice.label}`} wide onClose={close}>
          <div className="stack">
            {record.jobs.some((job) => job.status !== "completed") && (
              <Notice>
                A job on this invoice is not completed yet. A change of its
                price on the job card replaces its lines here.
              </Notice>
            )}
            {error && (
              <Notice tone="error">
                {Object.values(error.fields)[0] ?? error.message}
              </Notice>
            )}
            <LinesEditor lines={lines} prices={prices} onChange={setLines} />
            <TextAreaField
              label="Note on the invoice, optional"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <div className="row">
              <Button
                disabled={busy || lines.length === 0}
                onClick={() =>
                  void run(
                    "PATCH",
                    `/invoices/${record.invoice.id}`,
                    {
                      lines: lines.map((line) => ({
                        jobId: line.jobId ?? null,
                        description: line.description,
                        quantity: line.quantity,
                        unitPriceCents: line.unitPriceCents,
                      })),
                      note,
                    },
                    close,
                  )
                }
              >
                {busy ? "Saving" : "Save invoice"}
              </Button>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Cancels an invoice nobody paid on. Its jobs can go on a new one. */
export function VoidInvoice({ record }: { record: InvoiceRecord }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { invoice } = record;
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Void invoice
      </Button>
      {open && (
        <Dialog title={`Void ${invoice.label}`} onClose={() => setOpen(false)}>
          <ApiForm
            method="POST"
            path={`/invoices/${invoice.id}/void`}
            body={(values) => ({ reason: values.text("reason") })}
            submitLabel="Void invoice"
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Keep it
              </Button>
            }
          >
            {(errors) => (
              <>
                <p>
                  The customer&apos;s link then says the invoice was cancelled.
                  Its {record.jobs.length === 1 ? "job" : "jobs"} can go on a
                  new invoice from &quot;New invoice&quot;.
                </p>
                <TextAreaField
                  label="Why it is voided"
                  name="reason"
                  rows={2}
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

/** Sends the service reports of a paid invoice again. */
export function ReleaseReport({ record }: { record: InvoiceRecord }) {
  const { run, busy, error } = useAction();
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="stack">
      {done && <Notice tone="success">{done}</Notice>}
      {error && <Notice tone="error">{error.message}</Notice>}
      <div className="row">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            void run<{ released: number; sent: Delivery[] }>(
              "POST",
              `/invoices/${record.invoice.id}/release-report`,
              undefined,
              (answer) => setDone(deliveryWords(answer.sent).text),
            )
          }
        >
          {busy ? "Sending" : "Send the report again"}
        </Button>
      </div>
    </div>
  );
}
