"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  CopyLink,
  Dialog,
  Grid,
  Notice,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  CATEGORIES,
  durationLabel,
  DURATIONS,
  FREQUENCIES,
  isOpen,
  PREFERRED,
  type JobRecord,
} from "@/lib/jobs";
import { send } from "@/lib/send";

type Open = "email" | "text" | "edit" | "unsuccessful" | "cancel" | "quote";
const TITLES: Record<Open, string> = {
  email: "Email the customer",
  text: "Text the customer",
  edit: "Edit job",
  unsuccessful: "The visit did not work out",
  cancel: "Cancel this job?",
  quote: "Send the quote",
};

/** The buttons at the top of the job card, and the windows they open. */
export function JobActions({ record }: { record: JobRecord }) {
  const { job } = record;
  const [open, setOpen] = useState<Open | null>(null);
  const active = isOpen(job.status);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen("email")}>
        Email
      </Button>
      <Button variant="secondary" onClick={() => setOpen("text")}>
        Text
      </Button>
      {active && (
        <>
          <Button variant="secondary" onClick={() => setOpen("edit")}>
            Edit
          </Button>
          <label className="btn btn--secondary select-button">
            More
            <select
              aria-label="More"
              value=""
              onChange={(event) => setOpen(event.target.value as Open)}
            >
              <option value="" disabled>
                Choose
              </option>
              {job.status === "quote" && (
                <option value="quote">Send the quote again</option>
              )}
              {job.status !== "quote" && (
                <option value="unsuccessful">Mark as unsuccessful</option>
              )}
              <option value="cancel">Cancel the job</option>
            </select>
          </label>
        </>
      )}
      {open && (
        <ActionDialog
          open={open}
          record={record}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** The one button that moves the job on. */
export function NextStepAction({ record }: { record: JobRecord }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { job } = record;
  if (job.status !== "quote") return null;
  const post = (path: string) =>
    send<{ url?: string }>("POST", `/jobs/${job.id}/${path}`).then((result) => {
      if (!result.ok) setError(result.error.message);
      else if (result.data?.url) setUrl(result.data.url);
      else router.refresh();
    });
  return (
    <div className="stack gap-8">
      <div className="row">
        <Button variant="secondary" onClick={() => void post("quote-link")}>
          Get the quote link
        </Button>
        <Button onClick={() => void post("make-work-order")}>
          Accepted by phone
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {url && <CopyLink label="Quote link" url={url} />}
    </div>
  );
}

function ActionDialog({
  open,
  record,
  onClose,
}: {
  open: Open;
  record: JobRecord;
  onClose: () => void;
}) {
  const router = useRouter();
  const [link, setLink] = useState<string | null>(null);
  const { job, customer } = record;
  const common = {
    method: "POST" as const,
    actions: (
      <Button variant="secondary" onClick={onClose}>
        {open === "cancel" ? "Keep the job" : "Cancel"}
      </Button>
    ),
    onSaved: () => {
      onClose();
      router.refresh();
    },
  };
  return (
    <Dialog title={TITLES[open]} onClose={onClose} wide={open === "edit"}>
      {(open === "email" || open === "text") && (
        <ApiForm
          {...common}
          path={`/jobs/${job.id}/message`}
          submitLabel="Send"
          body={(form) => ({
            channel: open,
            to: form.text("to"),
            text: form.text("text"),
          })}
        >
          {(errors) => (
            <>
              <SelectField label="To" name="to" error={errors.to}>
                <option value="billing">
                  {customer.billingName ?? customer.name}, billing
                </option>
                <option value="site">
                  {record.location.contactName ?? record.location.name}, at the
                  location
                </option>
              </SelectField>
              <TextAreaField
                label="Message"
                name="text"
                rows={5}
                error={errors.text}
              />
            </>
          )}
        </ApiForm>
      )}
      {open === "quote" &&
        (link ? (
          <>
            <Notice tone="success">
              The quote is on its way. This is its link.
            </Notice>
            <CopyLink label="Quote link" url={link} />
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </>
        ) : (
          <ApiForm<{ url: string }>
            {...common}
            path={`/jobs/${job.id}/send-quote`}
            submitLabel="Send quote"
            body={(form) => ({
              email: form.text("email"),
              mobile: form.text("mobile"),
            })}
            onSaved={({ url }) => {
              setLink(url);
              router.refresh();
            }}
          >
            {(errors) => (
              <>
                <TextField
                  label="Email"
                  name="email"
                  type="email"
                  autoCapitalize="none"
                  autoComplete="off"
                  defaultValue={customer.documentsEmail ?? ""}
                  error={errors.email}
                />
                <TextField
                  label="Mobile"
                  name="mobile"
                  type="tel"
                  autoComplete="off"
                  defaultValue={customer.billingPhone ?? ""}
                  hint="Leave a box empty to skip it."
                  error={errors.mobile}
                />
              </>
            )}
          </ApiForm>
        ))}
      {(open === "unsuccessful" || open === "cancel") && (
        <ApiForm
          {...common}
          path={`/jobs/${job.id}/${open}`}
          submitLabel={
            open === "cancel" ? "Cancel the job" : "Mark as unsuccessful"
          }
          body={(form) => ({ reason: form.text("reason") })}
        >
          {(errors) => (
            <TextAreaField
              label={
                open === "cancel" ? "Reason, if you like" : "What happened"
              }
              name="reason"
              error={errors.reason}
            />
          )}
        </ApiForm>
      )}
      {open === "edit" && <EditForm common={common} record={record} />}
    </Dialog>
  );
}

function EditForm({
  common,
  record: { job, contract },
}: {
  common: { actions: React.ReactNode; onSaved: () => void };
  record: JobRecord;
}) {
  return (
    <ApiForm
      {...common}
      method="PATCH"
      path={`/jobs/${job.id}`}
      submitLabel="Save"
      body={(form) => ({
        description: form.text("description"),
        category: form.text("category"),
        // With a contract, the contract says how often.
        ...(!contract && { frequency: form.text("frequency") || null }),
        preferredTime: form.text("preferredTime") || null,
        durationMinutes: form.number("durationMinutes"),
        poNumber: form.text("poNumber"),
        instructions: form.text("instructions"),
      })}
    >
      {(errors) => (
        <>
          <TextField
            label="Description"
            name="description"
            defaultValue={job.description}
            error={errors.description}
          />
          <Grid min={180} gap={12}>
            <SelectField
              label="How often"
              name="frequency"
              defaultValue={job.frequency ?? ""}
              disabled={!!contract}
              hint={
                contract
                  ? "This job has a contract. Change or end the repeat visits there."
                  : undefined
              }
            >
              <option value="">One time</option>
              <Options from={FREQUENCIES} />
            </SelectField>
            <SelectField
              label="Best time for a visit"
              name="preferredTime"
              defaultValue={job.preferredTime ?? ""}
            >
              <option value="">Not said</option>
              <Options from={PREFERRED} />
            </SelectField>
            <SelectField
              label="Time on site"
              name="durationMinutes"
              defaultValue={job.durationMinutes}
            >
              {[...new Set([...DURATIONS, job.durationMinutes])]
                .sort((a, b) => a - b)
                .map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {durationLabel(minutes)}
                  </option>
                ))}
            </SelectField>
            <TextField
              label="Purchase order"
              name="poNumber"
              autoComplete="off"
              defaultValue={job.poNumber ?? ""}
              error={errors.poNumber}
            />
            <SelectField
              label="Job category"
              name="category"
              defaultValue={job.category}
              hint="Another category adds or removes its extra price lines."
            >
              <Options from={CATEGORIES} />
            </SelectField>
          </Grid>
          <TextAreaField
            label="Instructions for the technician"
            name="instructions"
            defaultValue={job.instructions ?? ""}
            error={errors.instructions}
          />
        </>
      )}
    </ApiForm>
  );
}

function Options({ from }: { from: Record<string, string> }) {
  return Object.entries(from).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}
