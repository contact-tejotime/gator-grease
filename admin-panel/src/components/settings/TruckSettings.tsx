"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Grid,
  Notice,
  ProgressBar,
  SelectField,
  TextButton,
  TextField,
} from "@/components/ui";
import { number } from "@/lib/format";
import type { Truck } from "@/lib/scheduling";
import { send } from "@/lib/send";
import type { StaffMember } from "@/lib/staff";

type Open = { kind: "new" } | { kind: "edit"; truck: Truck };

/** The trucks and their tanks. Only the owner changes them. */
export function TruckSettings({
  trucks,
  technicians,
  canEdit,
}: {
  trucks: Truck[];
  technicians: StaffMember[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function archive(truck: Truck) {
    setError(null);
    const result = await send("PATCH", `/trucks/${truck.id}`, {
      archived: true,
    });
    if (!result.ok) setError(result.error.message);
    else router.refresh();
  }

  return (
    <div className="card stack">
      <div className="spread">
        <h2>Trucks</h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setOpen({ kind: "new" })}>
            Add a truck
          </Button>
        )}
      </div>
      <p className="muted">
        The board warns when a day&apos;s visits do not fit in the tanks. The
        default driver gets the truck on every booking.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {trucks.length === 0 ? (
        <p className="muted">No trucks yet.</p>
      ) : (
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Truck</th>
              <th scope="col">Tanks</th>
              <th scope="col">On board</th>
              <th scope="col">Driver</th>
              {canEdit && <th scope="col">Change</th>}
            </tr>
          </thead>
          <tbody>
            {trucks.map((truck) => (
              <tr key={truck.id}>
                <td>
                  <b>{truck.name}</b>
                </td>
                <td data-label="Tanks">
                  {truck.tankGallons
                    .map((gallons) => number(gallons))
                    .join(" + ")}{" "}
                  = {number(truck.capacityGallons)} gal
                </td>
                <td data-label="On board">
                  <div className="stack gap-4" style={{ minWidth: 140 }}>
                    <ProgressBar
                      value={
                        (truck.onBoardGallons / truck.capacityGallons) * 100
                      }
                      label={`${truck.name}: ${number(truck.onBoardGallons)} of ${number(truck.capacityGallons)} gallons`}
                    />
                    <span className="muted">
                      {number(truck.onBoardGallons)} gal
                    </span>
                  </div>
                </td>
                <td data-label="Driver">{truck.defaultDriver ?? "Not set"}</td>
                {canEdit && (
                  <td data-label="Change">
                    <span className="row">
                      <TextButton
                        onClick={() => setOpen({ kind: "edit", truck })}
                      >
                        Edit
                      </TextButton>
                      <TextButton onClick={() => void archive(truck)}>
                        Archive
                      </TextButton>
                    </span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && (
        <TruckDialog
          truck={open.kind === "edit" ? open.truck : null}
          technicians={technicians}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function TruckDialog({
  truck,
  technicians,
  onClose,
}: {
  truck: Truck | null;
  technicians: StaffMember[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [tanks, setTanks] = useState(
    Math.max(1, truck?.tankGallons.length ?? 2),
  );
  return (
    <Dialog
      title={truck ? `Change ${truck.name}` : "Add a truck"}
      onClose={onClose}
    >
      <ApiForm
        method={truck ? "PATCH" : "POST"}
        path={truck ? `/trucks/${truck.id}` : "/trucks"}
        submitLabel="Save"
        body={(form) => ({
          name: form.text("name"),
          tankGallons: Array.from({ length: tanks }, (_, index) =>
            form.number(`tank${index}`),
          ).filter((gallons): gallons is number => gallons !== null),
          defaultDriverId: form.text("defaultDriverId") || null,
        })}
        onSaved={() => {
          onClose();
          router.refresh();
        }}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            {tanks < 4 && (
              <Button variant="quiet" onClick={() => setTanks(tanks + 1)}>
                Add a tank
              </Button>
            )}
          </>
        }
      >
        {(errors) => (
          <>
            <TextField
              label="Name"
              name="name"
              defaultValue={truck?.name ?? ""}
              autoComplete="off"
              error={errors.name}
            />
            <Grid min={110} gap={12}>
              {Array.from({ length: tanks }, (_, index) => (
                <TextField
                  key={index}
                  label={`Tank ${index + 1}, gal`}
                  name={`tank${index}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  defaultValue={truck?.tankGallons[index] ?? ""}
                  error={index === 0 ? errors.tankGallons : undefined}
                />
              ))}
            </Grid>
            <SelectField
              label="Default driver"
              name="defaultDriverId"
              defaultValue={truck?.defaultDriverId ?? ""}
              error={errors.defaultDriverId}
            >
              <option value="">Nobody yet</option>
              {technicians.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </SelectField>
          </>
        )}
      </ApiForm>
    </Dialog>
  );
}
