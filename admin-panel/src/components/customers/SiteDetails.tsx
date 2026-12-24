"use client";

import { useState } from "react";
import { Button, Dialog, Notice, TextButton } from "@/components/ui";
import type { Location } from "@/lib/customers";
import { useAction } from "@/lib/useAction";
import { phoneLabel } from "@/lib/user";
import { LocationForm } from "./LocationForm";

const person = (
  name: string | null,
  role: string | null,
  phone: string | null,
) => [name, role, phone && phoneLabel(phone)].filter(Boolean).join(", ");

/** Contact, access and hours of a kitchen, with their form. */
export function SiteDetails({ location }: { location: Location }) {
  const [editing, setEditing] = useState(false);
  const { run, busy, error } = useAction();
  const archived = location.archivedAt !== null;
  const facts: [string, string | null][] = [
    [
      "Onsite contact",
      person(
        location.contactName,
        location.contactRole,
        location.contactPhone,
      ) || null,
    ],
    ["Contact email", location.contactEmail],
    [
      "Property manager",
      person(location.managerName, null, location.managerPhone) || null,
    ],
    ["Access", location.accessNotes],
    ["Business hours", location.businessHours],
    ["Extra copy of documents to", location.documentsCopyEmail],
    ["Zip code", location.zip],
  ];
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Site details</h2>
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Edit
        </Button>
      </div>
      {error && <Notice tone="error">{error.message}</Notice>}
      {facts.map(([label, value]) => (
        <div key={label}>
          <span className="label">{label}</span>
          <p className={value ? "pre-line break-word" : "muted"}>
            {value ?? "Not set"}
          </p>
        </div>
      ))}
      <div>
        <TextButton
          disabled={busy}
          onClick={() =>
            void run("PATCH", `/locations/${location.id}`, {
              archived: !archived,
            })
          }
        >
          {archived ? "Restore this location" : "Archive this location"}
        </TextButton>
      </div>
      {editing && (
        <Dialog
          title={`Edit ${location.name}`}
          onClose={() => setEditing(false)}
          wide
        >
          <LocationForm
            customerId={location.customerId}
            location={location}
            onDone={() => setEditing(false)}
          />
        </Dialog>
      )}
    </div>
  );
}
