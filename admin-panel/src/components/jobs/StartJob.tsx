"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
import { addressLine, trapsLabel, type CustomerRecord } from "@/lib/customers";
import type { JobRecord } from "@/lib/jobs";
import { routes } from "@/lib/routes";
import { load, send } from "@/lib/send";

type Choice = { id: string; title: string; detail: string };
type Found = {
  results: { kind: string; id: string; title: string; detail: string }[];
};

/** Finds the location of the job, or adds a new customer on the spot. */
export function StartJob({ customer }: { customer: CustomerRecord | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"find" | "new">("find");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        <FindLocation busy={busy} onChoose={(id) => void start(id)} />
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

function FindLocation({
  busy,
  onChoose,
}: {
  busy: boolean;
  onChoose: (id: string) => void;
}) {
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
        // An answer to an older text must not replace a newer one.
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
      {q.length >= 2 && found && (
        <Choices
          items={found.items}
          empty={`No location found for "${found.q}". Try another word, or choose New customer.`}
          busy={busy}
          onChoose={onChoose}
        />
      )}
    </>
  );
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
