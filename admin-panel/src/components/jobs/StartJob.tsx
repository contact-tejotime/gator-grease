"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { TrapFields } from "@/components/customers/TrapFields";
import {
  ApiForm,
  Button,
  Grid,
  Notice,
  Segmented,
  SegmentedOption,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  addressLine,
  trapsLabel,
  type CustomerChoice,
  type CustomerRecord,
} from "@/lib/customers";
import type { JobRecord } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

type Choice = { id: string; title: string; detail: string };

/** Finds the location of the job, or adds a new customer on the spot. */
export function StartJob({
  customer,
  choices,
}: {
  customer: CustomerRecord | null;
  choices: CustomerChoice[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"find" | "new">("find");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Next.js keeps this page, hidden, after the draft opens. Without this the
  // list would still be locked for the next new job.
  useLayoutEffect(() => () => setBusy(false), []);

  async function start(locationId: string) {
    setBusy(true);
    setError(null);
    const result = await send<JobRecord>("POST", "/jobs", { locationId });
    if (result.ok) {
      router.replace(routes.job(result.data.job.id));
      return;
    }
    setBusy(false);
    setError(result.error.message);
  }

  return (
    <div className="card stack form-card">
      <div className="spread">
        <h2>1. Customer and location</h2>
        {!customer && (
          <Segmented label="Customer">
            <SegmentedOption
              active={mode === "find"}
              onClick={() => setMode("find")}
            >
              Existing
            </SegmentedOption>
            <SegmentedOption
              active={mode === "new"}
              onClick={() => setMode("new")}
            >
              New customer
            </SegmentedOption>
          </Segmented>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {customer ? (
        <Choices
          items={customer.locations.map((place) => ({
            id: place.id,
            title: place.name,
            detail: `${addressLine(place)}. ${trapsLabel(place.traps)}`,
          }))}
          empty={`${customer.customer.name} has no location yet. Add one on the customer page first.`}
          busy={busy}
          onChoose={(id) => void start(id)}
        />
      ) : mode === "find" ? (
        <FindLocation
          customers={choices}
          busy={busy}
          onChoose={(id) => void start(id)}
        />
      ) : (
        <NewCustomer onSaved={(id) => void start(id)} busy={busy} />
      )}
    </div>
  );
}

function Choices({
  items,
  empty,
  busy,
  onChoose,
}: {
  items: Choice[];
  empty: string;
  busy: boolean;
  onChoose: (id: string) => void;
}) {
  if (items.length === 0) return <p className="muted">{empty}</p>;
  return (
    <div className="stack gap-8">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="pick"
          disabled={busy}
          onClick={() => onChoose(item.id)}
        >
          <b>{item.title}</b>
          <span className="subline">{item.detail}</span>
        </button>
      ))}
    </div>
  );
}

/** Every customer to choose from; typing makes the list shorter. */
function FindLocation({
  customers,
  busy,
  onChoose,
}: {
  customers: CustomerChoice[];
  busy: boolean;
  onChoose: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const q = text.trim();
  const found = customers.flatMap((customer) => {
    if (matches(q, [customer.name])) return [customer];
    const locations = customer.locations.filter((place) =>
      matches(
        q,
        [
          customer.name,
          place.name,
          place.address,
          place.city,
          place.state,
          place.zip,
          place.county,
          place.contactName,
        ],
        place.contactPhone,
      ),
    );
    return locations.length > 0 ? [{ ...customer, locations }] : [];
  });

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
      {found.length === 0 && (
        <p className="muted">
          {customers.length === 0
            ? "No customers yet. Choose New customer to add the first one."
            : `No customer or location found for "${q}". Try another word, or choose New customer.`}
        </p>
      )}
      <div className="stack gap-8">
        {found.map((customer) =>
          customer.locations.length === 0 ? (
            <Link
              key={customer.id}
              className="pick"
              href={routes.newLocation(customer.id, "job")}
            >
              <b>{customer.name}</b>
              <span className="subline">No location yet. Add one first.</span>
            </Link>
          ) : (
            customer.locations.map((place) => (
              <button
                key={place.id}
                type="button"
                className="pick"
                disabled={busy}
                onClick={() => onChoose(place.id)}
              >
                <b>{customer.name}</b>
                <span className="subline">
                  {place.name !== customer.name && `${place.name}. `}
                  {addressLine(place)}
                </span>
              </button>
            ))
          ),
        )}
      </div>
    </>
  );
}

/** Every typed word is in one of the texts, or the digits are in the phone. */
function matches(
  q: string,
  texts: (string | null)[],
  phone: string | null = null,
): boolean {
  const all = texts.join(" ").toLowerCase();
  const words = q
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((word) => word.replace(/^[.()"']+|[.()"':]+$/g, ""));
  if (words.every((word) => all.includes(word))) return true;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 4 && (phone?.includes(digits) ?? false);
}

function NewCustomer({
  busy,
  onSaved,
}: {
  busy: boolean;
  onSaved: (locationId: string) => void;
}) {
  return (
    <ApiForm<{ locationId: string }>
      method="POST"
      path="/customers"
      disabled={busy}
      submitLabel="Save and go on"
      actions={
        <Button variant="secondary" href={routes.jobs}>
          Cancel
        </Button>
      }
      onSaved={({ locationId }) => onSaved(locationId)}
      body={(form) => ({
        name: form.text("name"),
        billingName: form.text("billingName"),
        billingPhone: form.text("billingPhone"),
        documentsEmail: form.text("documentsEmail"),
        location: {
          name: form.text("name"),
          address: form.text("location.address"),
          city: form.text("location.city"),
          county: form.text("location.county"),
          zip: form.text("location.zip"),
          accessNotes: form.text("location.accessNotes"),
          contactName: form.text("billingName"),
          contactPhone: form.text("billingPhone"),
          contactEmail: form.text("documentsEmail"),
          traps: [
            {
              kind: form.text("location.traps.0.kind"),
              capacityGallons: form.number("location.traps.0.capacityGallons"),
              capacityEstimated: form.checked(
                "location.traps.0.capacityEstimated",
              ),
              position: form.text("location.traps.0.position"),
            },
          ],
        },
      })}
    >
      {(errors) => (
        <>
          <Grid min={200} gap={12}>
            <TextField
              label="Customer"
              name="name"
              autoComplete="off"
              error={errors.name}
            />
            <TextField
              label="Contact"
              name="billingName"
              autoComplete="off"
              error={errors.billingName}
            />
            <TextField
              label="Mobile"
              name="billingPhone"
              type="tel"
              autoComplete="off"
              error={errors.billingPhone}
            />
            <TextField
              label="Email"
              name="documentsEmail"
              type="email"
              autoCapitalize="none"
              autoComplete="off"
              error={errors.documentsEmail}
            />
            <TextField
              label="Service address"
              name="location.address"
              autoComplete="off"
              error={errors["location.address"]}
            />
            <TextField
              label="City"
              name="location.city"
              autoComplete="off"
              error={errors["location.city"]}
            />
            <TextField
              label="County"
              name="location.county"
              hint="Printed on the manifest."
              autoComplete="off"
              error={errors["location.county"]}
            />
            <TextField
              label="Zip code"
              name="location.zip"
              inputMode="numeric"
              autoComplete="off"
              error={errors["location.zip"]}
            />
          </Grid>
          <TrapFields
            prefix="location.traps.0."
            errors={{
              kind: errors["location.traps.0.kind"],
              capacityGallons: errors["location.traps.0.capacityGallons"],
              position: errors["location.traps.0.position"],
            }}
          />
          <TextAreaField
            label="Access notes"
            name="location.accessNotes"
            placeholder="Side door. Mornings before 11 AM."
            error={errors["location.accessNotes"]}
          />
          <p className="muted">
            More traps, more locations and other contacts can be added later on
            the customer page.
          </p>
        </>
      )}
    </ApiForm>
  );
}
