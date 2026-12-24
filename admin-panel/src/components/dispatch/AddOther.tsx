"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiForm, Button, Dialog, Notice, SelectField } from "@/components/ui";
import { routes } from "@/lib/routes";
import { KIND_LABELS, type Board } from "@/lib/scheduling";
import { PlacementFields } from "./BookingDialog";

/** Puts a disposal run or a site survey on the board. */
export function AddOther({ board, day }: { board: Board; day: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const first =
    board.staff.find((person) => person.technician) ?? board.staff[0];
  if (!first) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Add disposal run or survey
      </Button>
      {open && (
        <Dialog title="Add to the board" onClose={() => setOpen(false)} wide>
          {warning && <Notice>{warning}</Notice>}
          <ApiForm<{ booking: { date: string }; warning: string | null }>
            method="POST"
            path="/bookings"
            submitLabel="Add"
            body={(form) => ({
              jobId: null,
              kind: form.text("kind"),
              technicianId: form.text("technicianId"),
              truckId: form.text("truckId") || null,
              date: form.text("date"),
              time: form.text("time"),
              durationMinutes: form.number("durationMinutes"),
              note: form.text("note") || null,
            })}
            onSaved={({ booking, warning: text }) => {
              setWarning(text);
              setOpen(false);
              router.push(routes.dispatchAt(booking.date));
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
                <SelectField label="What" name="kind" error={errors.kind}>
                  <option value="disposal_run">
                    {KIND_LABELS.disposal_run}: empties the truck
                  </option>
                  <option value="survey">
                    {KIND_LABELS.survey}: a look at a new site
                  </option>
                </SelectField>
                <PlacementFields
                  board={board}
                  defaults={{
                    technicianId: first.id,
                    truckId: first.truckId,
                    date: day,
                    time: "07:00",
                    durationMinutes: 90,
                  }}
                  errors={errors}
                  note
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
