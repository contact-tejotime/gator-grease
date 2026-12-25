"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiForm,
  Button,
  Grid,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import { addressLine, trapsLabel, type LocationPage } from "@/lib/customers";
import { date, plural } from "@/lib/format";
import {
  CATEGORIES,
  durationLabel,
  DURATIONS,
  FREQUENCIES,
  type Category,
  type Frequency,
  type JobTemplate,
} from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { boardTimes, clockLabel } from "@/lib/scheduling";
import { load, send } from "@/lib/send";
import type { StaffMember } from "@/lib/staff";

type Choice = { id: string; title: string; detail: string };
type Found = {
  results: { kind: string; id: string; title: string; detail: string }[];
};
type Preview = { dates: string[]; visitsPerYear: number; renewsOn: string };

/** The form of a new contract, with a preview of its first visits. */
export function NewContract({
  place,
  templates,
  technicians,
  today,
}: {
  place: LocationPage | null;
  templates: JobTemplate[];
  technicians: StaffMember[];
  today: string;
}) {
  const router = useRouter();
  const [location, setLocation] = useState<Choice | null>(
    place
      ? {
          id: place.id,
          title: place.name,
          detail: `${addressLine(place)}. ${trapsLabel(place.traps)}`,
        }
      : null,
  );
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [startsOn, setStartsOn] = useState(today);
  const [renewsOn, setRenewsOn] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const standard = templates.find((item) => item.category === "standard");

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) return;
    let stale = false;
    const timer = setTimeout(() => {
      void send<Preview>("POST", "/contracts/preview", {
        startsOn,
        frequency,
        renewsOn: /^\d{4}-\d{2}-\d{2}$/.test(renewsOn) ? renewsOn : null,
      }).then((result) => {
        if (!stale) setPreview(result.ok ? result.data : null);
      });
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [startsOn, frequency, renewsOn]);

  return (
    <div className="split">
      <div className="stack split__main">
        <div className="card stack form-card">
          <h2>1. Location</h2>
          {location ? (
            <div className="spread">
              <span>
                <b>{location.title}</b>
                <span className="subline">{location.detail}</span>
              </span>
              {!place && (
                <Button variant="secondary" onClick={() => setLocation(null)}>
                  Change
                </Button>
              )}
            </div>
          ) : (
            <FindLocation onChoose={setLocation} />
          )}
        </div>
        <div className="card stack form-card">
          <h2>2. Visits and price</h2>
          <ApiForm<{ id: string }>
            method="POST"
            path="/contracts"
            submitLabel="Save contract"
            disabled={!location}
            body={(form) => ({
              locationId: location?.id ?? "",
              templateId: form.text("templateId") || null,
              frequency: form.text("frequency"),
              booking: form.text("booking"),
              startsOn: form.text("startsOn"),
              renewsOn: form.text("renewsOn") || null,
              yearlyIncreasePercent: form.number("yearlyIncreasePercent") ?? 0,
              signedOn: form.text("signedOn") || null,
              visitTime: form.text("visitTime"),
              durationMinutes: form.number("durationMinutes"),
              technicianId: form.text("technicianId") || null,
              category: form.text("category") || null,
              notes: form.text("notes") || null,
            })}
            onSaved={({ id }) => router.push(routes.contract(id))}
            actions={
              <Button variant="secondary" href={routes.contracts}>
                Cancel
              </Button>
            }
          >
            {(errors) => (
              <>
                <Grid min={200} gap={12}>
                  <SelectField
                    label="How often"
                    name="frequency"
                    value={frequency}
                    error={errors.frequency}
                    onChange={(event) =>
                      setFrequency(event.target.value as Frequency)
                    }
                  >
                    {(Object.keys(FREQUENCIES) as Frequency[]).map((name) => (
                      <option key={name} value={name}>
                        {FREQUENCIES[name]}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="Booking"
                    name="booking"
                    defaultValue="flexible"
                    error={errors.booking}
                    hint="Fixed: the same day and time, booked 5 weeks ahead. Flexible: a work order appears when a visit is due."
                  >
                    <option value="flexible">Flexible, when due</option>
                    <option value="fixed_date">Fixed date and time</option>
                  </SelectField>
                  <TextField
                    label="First visit"
                    name="startsOn"
                    type="date"
                    value={startsOn}
                    error={errors.startsOn}
                    onChange={(event) => setStartsOn(event.target.value)}
                  />
                  <SelectField
                    label="Visit time"
                    name="visitTime"
                    defaultValue="08:00"
                    error={errors.visitTime}
                  >
                    {boardTimes().map((time) => (
                      <option key={time} value={time}>
                        {clockLabel(time)}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="Technician"
                    name="technicianId"
                    defaultValue=""
                    error={errors.technicianId}
                    hint="Fixed dates are booked with this person."
                  >
                    <option value="">Anyone</option>
                    {technicians.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="Duration"
                    name="durationMinutes"
                    defaultValue=""
                    error={errors.durationMinutes}
                  >
                    <option value="">From the template</option>
                    {DURATIONS.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {durationLabel(minutes)}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="Job template"
                    name="templateId"
                    defaultValue={standard?.id ?? ""}
                    error={errors.templateId}
                  >
                    <option value="">The standard cleaning</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="Category"
                    name="category"
                    defaultValue=""
                    error={errors.category}
                  >
                    <option value="">From the template</option>
                    {(Object.keys(CATEGORIES) as Category[]).map((name) => (
                      <option key={name} value={name}>
                        {CATEGORIES[name]}
                      </option>
                    ))}
                  </SelectField>
                  <TextField
                    label="Renews on"
                    name="renewsOn"
                    type="date"
                    value={renewsOn}
                    error={errors.renewsOn}
                    hint="Empty: one year after the first visit."
                    onChange={(event) => setRenewsOn(event.target.value)}
                  />
                  <TextField
                    label="Yearly increase, %"
                    name="yearlyIncreasePercent"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step={0.5}
                    defaultValue={0}
                    error={errors.yearlyIncreasePercent}
                    hint="Added to the price at each renewal."
                  />
                  <TextField
                    label="Signed on"
                    name="signedOn"
                    type="date"
                    error={errors.signedOn}
                    hint="Empty until the customer signs."
                  />
                </Grid>
                <TextAreaField
                  label="Notes"
                  name="notes"
                  error={errors.notes}
                  hint="For the office and the technician, on every visit."
                />
              </>
            )}
          </ApiForm>
        </div>
      </div>
      <div className="stack split__side">
        <div className="card stack">
          <h2>What this makes</h2>
          {preview ? (
            <>
              <p>
                <b>{plural(preview.visitsPerYear, "visit")} a year</b>,{" "}
                {FREQUENCIES[frequency].toLowerCase()}. Renews on{" "}
                {date(preview.renewsOn)}.
              </p>
              <span className="label">First visits</span>
              <ul className="plain-list">
                {preview.dates.map((day) => (
                  <li key={day}>{date(day, { weekday: "short" })}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="muted">Choose a first visit to see the dates.</p>
          )}
          <p className="muted">
            The price per visit is the cleaning price for the traps at the
            location. A trap size without a price leaves the price empty for the
            office to type on the contract.
          </p>
        </div>
      </div>
    </div>
  );
}

function FindLocation({ onChoose }: { onChoose: (choice: Choice) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; items: Choice[] } | null>(
    null,
  );
  const q = text.trim();

  useEffect(() => {
    if (q.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      void load<Found>(`/search?q=${encodeURIComponent(q)}`).then((answer) => {
        if (stale) return;
        setFound({
          q,
          items: (answer?.results ?? []).filter(
            (item) => item.kind === "location",
          ),
        });
      });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  return (
    <>
      <TextField
        label="Find the location"
        type="search"
        placeholder="Name of the restaurant, or its address"
        value={text}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
      />
      {found && found.q === q && (
        <div className="stack gap-8">
          {found.items.length === 0 && (
            <>
              <p className="muted">
                Nothing found. A new restaurant is added as a customer first,
                with its location and traps: the price comes from the traps. You
                come back here after.
              </p>
              <div>
                <Button
                  variant="secondary"
                  href={routes.newCustomerFor("contract")}
                >
                  Add a new customer
                </Button>
              </div>
            </>
          )}
          {found.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="pick"
              onClick={() => onChoose(item)}
            >
              <b>{item.title}</b>
              <span className="subline">{item.detail}</span>
            </button>
          ))}
          {found.items.length > 0 && (
            <p className="field-note">
              Not in the list?{" "}
              <Link href={routes.newCustomerFor("contract")}>
                Add a new customer
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </>
  );
}
