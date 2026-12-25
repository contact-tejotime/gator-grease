"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  FileButton,
  Notice,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import type { Load } from "@/lib/loads";
import { shrinkPhoto, upload } from "@/lib/upload";

/**
 * The office records or corrects the disposal from the paper ticket. The
 * signatures are drawn on the technician's phone.
 */
export function RecordDisposal({
  load,
  staff,
  today,
}: {
  load: Load;
  staff: { id: string; name: string }[];
  today: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const disposal = load.disposal;
  const recorded = Boolean(disposal?.recordedAt);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {recorded ? "Correct the disposal" : "Record the disposal"}
      </Button>
      {open && (
        <Dialog
          title={`Disposal of load ${load.label}`}
          onClose={() => setOpen(false)}
        >
          <ApiForm
            method="PUT"
            path={`/loads/${load.id}/disposal`}
            submitLabel="Save disposal"
            body={(form) => ({
              disposedOn: form.text("disposedOn"),
              gallonsReceived: form.number("gallonsReceived"),
              ticketNumber: form.text("ticketNumber"),
              operatorName: form.text("operatorName"),
              takenById: form.text("takenById"),
              note: form.text("note"),
            })}
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            }
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            {(errors) => (
              <>
                <TextField
                  label="Date of disposal"
                  name="disposedOn"
                  type="date"
                  max={today}
                  defaultValue={disposal?.disposedOn ?? today}
                  error={errors.disposedOn}
                />
                <TextField
                  label={`Gallons received, ${load.collectedGallons.toLocaleString("en-US")} collected`}
                  name="gallonsReceived"
                  inputMode="numeric"
                  defaultValue={disposal?.gallonsReceived ?? ""}
                  error={errors.gallonsReceived}
                />
                <TextField
                  label="Ticket number"
                  name="ticketNumber"
                  autoComplete="off"
                  defaultValue={disposal?.ticketNumber ?? ""}
                  error={errors.ticketNumber}
                />
                <TextField
                  label="Facility operator"
                  name="operatorName"
                  autoComplete="off"
                  defaultValue={disposal?.operatorName ?? ""}
                  error={errors.operatorName}
                />
                <SelectField
                  label="Taken by"
                  name="takenById"
                  defaultValue={disposal?.takenById ?? undefined}
                  error={errors.takenById}
                >
                  {staff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </SelectField>
                <TextAreaField
                  label="Note, optional"
                  name="note"
                  defaultValue={disposal?.note ?? ""}
                  error={errors.note}
                />
                <p className="muted">
                  Saving empties the load: its manifests can then be sent, and
                  the 30 days start from the date of disposal.
                </p>
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}

/** A photo of the ticket, for a disposal the office records from paper. */
export function TicketPhoto({ load }: { load: Load }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await upload(
      "PUT",
      `/loads/${load.id}/ticket-photo`,
      await shrinkPhoto(file),
      file.name,
    );
    setBusy(false);
    if (result.ok) router.refresh();
    else setError(result.error.message);
  }
  return (
    <>
      <FileButton
        accept="image/jpeg,image/png,image/webp"
        onFiles={(files) => void save(files[0])}
        disabled={busy}
      >
        {busy
          ? "Adding photo"
          : load.disposal?.ticketPhotoFileId
            ? "Replace ticket photo"
            : "Add ticket photo"}
      </FileButton>
      {error && <Notice tone="error">{error}</Notice>}
    </>
  );
}

/** Closing checks the gallons: a difference needs a note. */
export function CloseLoad({ load }: { load: Load }) {
  const router = useRouter();
  return (
    <ApiForm
      method="POST"
      path={`/loads/${load.id}/close`}
      submitLabel="Close load"
      body={(form) => ({ note: form.text("note") })}
      onSaved={() => router.refresh()}
    >
      {(errors) => (
        <TextAreaField
          label={load.gapGallons ? "Why the gallons differ" : "Note, optional"}
          name="note"
          hint={
            load.gapText
              ? `The facility received ${load.gapText}.`
              : "Collected and received gallons match."
          }
          error={errors.note}
        />
      )}
    </ApiForm>
  );
}
