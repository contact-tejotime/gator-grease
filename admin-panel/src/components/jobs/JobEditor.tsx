"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button,
  CheckField,
  Dialog,
  Grid,
  Notice,
  PageHead,
  Pill,
  Segmented,
  SegmentedOption,
  SelectField,
  TextAreaField,
  TextField,
  TimelineItem,
} from "@/components/ui";
import { addressLine, termsLabel, trapsLabel } from "@/lib/customers";
import { dateTime, money } from "@/lib/format";
import {
  CATEGORIES,
  durationLabel,
  DURATIONS,
  FREQUENCIES,
  type Category,
  type Frequency,
  type JobRecord,
  type JobTemplate,
  type PriceItem,
} from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";
import { phoneLabel } from "@/lib/user";
import { LinesEditor } from "./LinesEditor";
import { ProfitCard } from "./ProfitCard";
import { SumRows } from "./PriceTable";
import { useJobDraft } from "./useJobDraft";

type JobEditorProps = {
  initial: JobRecord;
  templates: JobTemplate[];
  prices: PriceItem[];
  timeZone: string;
};

const TYPING = 700;
const STATES = {
  saved: "Saved by itself while you type.",
  saving: "Saving",
  failed: "Not saved yet.",
};

/** Office 3. New job and quote. */
export function JobEditor({
  initial,
  templates,
  prices,
  timeZone,
}: JobEditorProps) {
  const router = useRouter();
  const draft = useJobDraft(initial);
  const { record, change } = draft;
  const { job, customer, location } = record;
  const [sendAs, setSendAs] = useState<"quote" | "work_order">("quote");
  const [byEmail, setByEmail] = useState(true);
  const [byText, setByText] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const extra = prices
    .filter((item) => item.appliesTo.includes("emergency"))
    .reduce((sum, item) => sum + item.unitPriceCents, 0);
  const template = templates.find((item) => item.id === job.templateId);

  async function finish(path: string, body: object) {
    setBusy(true);
    setError(null);
    if (await draft.flush()) {
      const result = await send("POST", `/jobs/${job.id}/${path}`, body);
      if (result.ok) {
        // The same address now shows the job card.
        router.refresh();
        return;
      }
      setError(Object.values(result.error.fields)[0] ?? result.error.message);
    }
    setBusy(false);
  }
  const go = () =>
    sendAs === "quote"
      ? finish("send-quote", {
          email: byEmail ? customer.documentsEmail : null,
          mobile: byText ? customer.billingPhone : null,
        })
      : finish("make-work-order", {});
  const label = busy
    ? "One moment"
    : sendAs === "quote"
      ? "Send quote to customer"
      : "Make work order";

  return (
    <>
      <PageHead
        title={
          <span className="row">
            New job <Pill tone="neutral">Draft</Pill>
          </span>
        }
        trail={[{ label: "Jobs", href: routes.jobs }]}
        detail={
          <span className="save-state" role="status">
            Job {job.number}. {STATES[draft.state]}
          </span>
        }
      >
        <Button variant="secondary" onClick={() => setDiscarding(true)}>
          Discard
        </Button>
        <Button disabled={busy} onClick={() => void go()}>
          {label}
        </Button>
      </PageHead>
      {(error ?? draft.message) && (
        <Notice tone="error">{error ?? draft.message}</Notice>
      )}
      <div className="split">
        <div className="stack split__main">
          <CustomerWords entries={initial.diary} timeZone={timeZone} />
          <div className="card stack">
            <div className="spread">
              <h2>1. Customer and location</h2>
              <Link href={routes.location(location.id)}>Change details</Link>
            </div>
            <Grid min={200} gap={12}>
              <Fact label="Customer">
                {customer.name}
                <span className="subline">
                  {[
                    customer.billingName,
                    customer.billingPhone && phoneLabel(customer.billingPhone),
                    customer.documentsEmail,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </Fact>
              <Fact label="Location">
                {location.name}
                <span className="subline">{addressLine(location)}</span>
              </Fact>
              <Fact label="Traps">
                {trapsLabel(location.traps)}
                {location.traps.some((trap) => trap.capacityEstimated) && (
                  <span className="subline">Size estimated by the crew</span>
                )}
              </Fact>
              <Fact label="Access">{location.accessNotes ?? "Not set"}</Fact>
            </Grid>
          </div>

          <div className="card stack">
            <h2>2. Work</h2>
            <Grid min={200} gap={12}>
              <SelectField
                label="Job template"
                value={job.templateId}
                onChange={(event) => change({ templateId: event.target.value })}
              >
                {templates.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                // Another template brings another text.
                key={job.templateId}
                label="Description"
                defaultValue={job.description}
                error={draft.errors.description}
                onChange={(event) =>
                  change({ description: event.target.value }, TYPING)
                }
              />
            </Grid>
            {template?.createsManifest && (
              <p className="muted">
                The template adds the service report, the technician
                instructions and the grease waste manifest.
              </p>
            )}
            <Choice
              label="Job category"
              options={CATEGORIES}
              value={job.category}
              onChoose={(category: Category) => change({ category })}
              hint={
                extra > 0
                  ? `After hours and emergency add ${money(extra)} to the price.`
                  : undefined
              }
            />
            <Choice
              label="How often"
              options={{ once: "One time", ...FREQUENCIES }}
              value={job.frequency ?? "once"}
              onChoose={(value: Frequency | "once") =>
                change({ frequency: value === "once" ? null : value })
              }
              hint="Book the first visit, and the next ones are booked by themselves, 5 weeks ahead: same time, same technician."
            />
            <Grid min={160} gap={12}>
              <SelectField
                label="Time on site"
                value={job.durationMinutes}
                onChange={(event) =>
                  change({ durationMinutes: Number(event.target.value) })
                }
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
                defaultValue={job.poNumber ?? ""}
                autoComplete="off"
                error={draft.errors.poNumber}
                onChange={(event) =>
                  change({ poNumber: event.target.value }, TYPING)
                }
              />
            </Grid>
            <TextAreaField
              key={`instructions-${job.templateId}`}
              label="Instructions for the technician"
              defaultValue={job.instructions ?? ""}
              error={draft.errors.instructions}
              onChange={(event) =>
                change({ instructions: event.target.value }, TYPING)
              }
            />
          </div>

          <div className="card stack">
            <div className="spread">
              <h2>3. Price</h2>
              <span className="muted">
                Picked from the price list by trap size
              </span>
            </div>
            {record.missingPrice && (
              <Notice>
                The price list has no price for this trap size. Type the price
                in the line.
              </Notice>
            )}
            <LinesEditor
              key={draft.linesVersion}
              lines={record.lines}
              prices={prices}
              onChange={draft.changeLines}
            />
            <table className="table">
              <SumRows
                {...record}
                totalLabel={job.frequency ? "Total each visit" : "Total"}
              />
            </table>
            <span className="muted">
              Terms: {termsLabel(customer.termsDays)}
            </span>
          </div>
        </div>

        <div className="stack split__side">
          <div className="card stack">
            <h2>Send as</h2>
            <CheckField
              radio
              name="sendAs"
              checked={sendAs === "quote"}
              onChange={() => setSendAs("quote")}
            >
              <b>Quote</b>
              <span className="subline">
                Customer accepts online with one tap
              </span>
            </CheckField>
            <CheckField
              radio
              name="sendAs"
              checked={sendAs === "work_order"}
              onChange={() => setSendAs("work_order")}
            >
              <b>Work order</b>
              <span className="subline">No quote needed, book it now</span>
            </CheckField>
            {sendAs === "quote" && (
              <>
                <span className="label">Send by</span>
                <CheckField
                  checked={byEmail && !!customer.documentsEmail}
                  disabled={!customer.documentsEmail}
                  onChange={(event) => setByEmail(event.target.checked)}
                >
                  Email
                  <span className="subline break-word">
                    {customer.documentsEmail ?? "No email saved"}
                  </span>
                </CheckField>
                <CheckField
                  checked={byText && !!customer.billingPhone}
                  disabled={!customer.billingPhone}
                  onChange={(event) => setByText(event.target.checked)}
                >
                  Text
                  <span className="subline">
                    {customer.billingPhone
                      ? phoneLabel(customer.billingPhone)
                      : "No phone number saved"}
                  </span>
                </CheckField>
              </>
            )}
            <Button block disabled={busy} onClick={() => void go()}>
              {label}
            </Button>
          </div>
          <div className="card stack">
            <h2>What happens next</h2>
            {sendAs === "quote" && (
              <TimelineItem>
                <b>Customer accepts the quote</b>
                <span className="subline">
                  On their phone, from the email or text link
                </span>
              </TimelineItem>
            )}
            <TimelineItem>
              <b>Job becomes a work order</b>
              <span className="subline">
                It shows under To schedule on the dispatch board
              </span>
            </TimelineItem>
            <TimelineItem>
              <b>Technician does the visit</b>
              <span className="subline">
                Service report, gallons on the truck load, manifest
              </span>
            </TimelineItem>
            <TimelineItem>
              <b>Invoice, then report</b>
              <span className="subline">
                The report is released when the invoice is paid in full
              </span>
            </TimelineItem>
          </div>
          <ProfitCard profit={record.profit} />
        </div>
      </div>
      {discarding && (
        <Dialog
          title="Discard this draft?"
          onClose={() => setDiscarding(false)}
        >
          <p>
            Job {job.number} is cancelled. It stays under Failed in the jobs
            list, so the number is never used twice.
          </p>
          <div className="row">
            <Button
              className="btn--danger"
              onClick={() =>
                void send("POST", `/jobs/${job.id}/cancel`, {
                  reason: "Draft discarded",
                }).then((result) => {
                  if (result.ok) router.push(routes.jobs);
                  else setError(result.error.message);
                  setDiscarding(false);
                })
              }
            >
              Discard
            </Button>
            <Button variant="secondary" onClick={() => setDiscarding(false)}>
              Keep it
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <span className="label">{label}</span>
      <div className="break-word">{children}</div>
    </div>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChoose,
  hint,
}: {
  label: string;
  options: Record<T, string>;
  value: T;
  onChoose: (value: T) => void;
  hint?: string;
}) {
  return (
    <div className="stack gap-6">
      <span className="label">{label}</span>
      <Segmented label={label} style={{ alignSelf: "flex-start" }}>
        {(Object.keys(options) as T[]).map((name) => (
          <SegmentedOption
            key={name}
            active={value === name}
            onClick={() => onChoose(name)}
          >
            {options[name]}
          </SegmentedOption>
        ))}
      </Segmented>
      {hint && <span className="muted">{hint}</span>}
    </div>
  );
}

/** What the customer wrote, for example a request from the portal. */
function CustomerWords({
  entries,
  timeZone,
}: {
  entries: JobRecord["diary"];
  timeZone: string;
}) {
  const said = entries.filter((entry) => entry.kind === "customer");
  if (said.length === 0) return null;
  return (
    <div className="card card--notice stack gap-6">
      <span className="label">The customer wrote</span>
      {said.map((entry) => (
        <p key={entry.id} className="pre-line break-word">
          {entry.text}
          <span className="subline">
            {entry.author}, {dateTime(entry.at, timeZone)}
          </span>
        </p>
      ))}
    </div>
  );
}
