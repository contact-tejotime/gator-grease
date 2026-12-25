"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Icon,
  SelectField,
  TextField,
} from "@/components/ui";
import type { Load } from "@/lib/loads";
import { routes } from "@/lib/routes";

/**
 * "Open new load": for a truck that is empty, or that already carries
 * gallons collected before this system. A load also opens by itself with the
 * first completed job after a disposal run.
 */
export function OpenLoad({
  trucks,
}: {
  trucks: { id: string; name: string; capacityGallons: number }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={trucks.length === 0}>
        <Icon name="plus" /> Open new load
      </Button>
      {open && (
        <Dialog title="Open new load" onClose={() => setOpen(false)}>
          <ApiForm<{ load: Load }>
            method="POST"
            path="/loads"
            submitLabel="Open load"
            body={(form) => ({
              truckId: form.text("truckId"),
              gallons: form.number("gallons") ?? 0,
              note: form.text("note"),
            })}
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            }
            onSaved={(data) => router.push(routes.load(data.load.id))}
          >
            {(errors) => (
              <>
                <SelectField
                  label="Truck"
                  name="truckId"
                  error={errors.truckId}
                >
                  {trucks.map((truck) => (
                    <option key={truck.id} value={truck.id}>
                      {truck.name},{" "}
                      {truck.capacityGallons.toLocaleString("en-US")} gal
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Gallons already on the truck"
                  name="gallons"
                  inputMode="numeric"
                  defaultValue="0"
                  error={errors.gallons}
                />
                <TextField
                  label="Note, optional"
                  name="note"
                  autoComplete="off"
                  placeholder="On the truck before this system"
                  error={errors.note}
                />
                <p className="muted">
                  Only trucks without an open load are listed. Each completed
                  job adds its gallons by itself.
                </p>
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
