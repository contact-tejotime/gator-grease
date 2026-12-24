"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Grid,
  Notice,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import type { Contract } from "@/lib/contracts";
import { money, wholeMoney } from "@/lib/format";
import {
  durationLabel,
  DURATIONS,
  FREQUENCIES,
  type Frequency,
  type Line,
} from "@/lib/jobs";
import { boardTimes, clockLabel } from "@/lib/scheduling";
import type { StaffMember } from "@/lib/staff";

type Open = "edit" | "renew" | "cancel" | "end" | "lines";
const TITLES: Record<Open, string> = {
  edit: "Change the contract",
  renew: "Renew for another year",
  cancel: "The customer asks to cancel",
  end: "End this contract",
  lines: "Prices per visit",
};

/** The buttons at the top of a contract, and the windows they open. */
export function ContractActions({
  contract,
  technicians,
  isOwner,
}: {
  contract: Contract;
  technicians: StaffMember[];
  isOwner: boolean;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const ended = contract.status === "ended";
  if (ended) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen("edit")}>
        Edit
      </Button>
      {contract.status === "renewal_due" && (
        <Button onClick={() => setOpen("renew")}>Renew</Button>
      )}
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
          {contract.status !== "renewal_due" && (
            <option value="renew">Renew for another year</option>
          )}
          {contract.status !== "cancel_requested" && (
            <option value="cancel">Customer asks to cancel</option>
          )}
          {(isOwner || contract.status === "cancel_requested") && (
            <option value="end">End the contract</option>
          )}
        </select>
      </label>
      {open && (
        <ContractDialog
          open={open}
          contract={contract}
          technicians={technicians}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function ContractDialog({
  open,
  contract,
  technicians,
  onClose,
}: {
  open: Open;
  contract: Contract;
  technicians: StaffMember[];
  onClose: () => void;
}) {
  const router = useRouter();
  const saved = () => {
    onClose();
    router.refresh();
  };
  const cancel = (
    <Button variant="secondary" onClick={onClose}>
      {open === "end" ? "Keep it" : "Cancel"}
    </Button>
  );
  const times = boardTimes();
  if (!times.includes(contract.visitTime)) times.push(contract.visitTime);
  times.sort();
  return (
    <Dialog title={TITLES[open]} onClose={onClose} wide={open === "edit"}>
      {open === "edit" && (
        <ApiForm
          method="PATCH"
          path={`/contracts/${contract.id}`}
          submitLabel="Save"
          body={(form) => ({
            frequency: form.text("frequency"),
            booking: form.text("booking"),
            visitTime: form.text("visitTime"),
            durationMinutes: form.number("durationMinutes"),
            technicianId: form.text("technicianId") || null,
            renewsOn: form.text("renewsOn"),
            yearlyIncreasePercent: form.number("yearlyIncreasePercent") ?? 0,
            signedOn: form.text("signedOn") || null,
            notes: form.text("notes") || null,
          })}
          onSaved={saved}
          actions={cancel}
        >
          {(errors) => (
            <>
              <Grid min={180} gap={12}>
                <SelectField
                  label="How often"
                  name="frequency"
                  defaultValue={contract.frequency}
                  error={errors.frequency}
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
                  defaultValue={contract.booking}
                  error={errors.booking}
                >
                  <option value="flexible">Flexible, when due</option>
                  <option value="fixed_date">Fixed date and time</option>
                </SelectField>
                <SelectField
                  label="Visit time"
                  name="visitTime"
                  defaultValue={contract.visitTime}
                  error={errors.visitTime}
                >
                  {times.map((time) => (
                    <option key={time} value={time}>
                      {clockLabel(time)}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Duration"
                  name="durationMinutes"
                  defaultValue={contract.durationMinutes}
                  error={errors.durationMinutes}
                >
                  {[...new Set([...DURATIONS, contract.durationMinutes])]
                    .sort((a, b) => a - b)
                    .map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {durationLabel(minutes)}
                      </option>
                    ))}
                </SelectField>
                <SelectField
                  label="Technician"
                  name="technicianId"
                  defaultValue={contract.technicianId ?? ""}
                  error={errors.technicianId}
                >
                  <option value="">Anyone</option>
                  {technicians.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  label="Renews on"
                  name="renewsOn"
                  type="date"
                  defaultValue={contract.renewsOn}
                  error={errors.renewsOn}
                />
                <TextField
                  label="Yearly increase, %"
                  name="yearlyIncreasePercent"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step={0.5}
                  defaultValue={contract.yearlyIncreasePercent}
                  error={errors.yearlyIncreasePercent}
                />
                <TextField
                  label="Signed on"
                  name="signedOn"
                  type="date"
                  defaultValue={contract.signedOn ?? ""}
                  error={errors.signedOn}
                  hint="A date here makes the contract active."
                />
              </Grid>
              <TextAreaField
                label="Notes"
                name="notes"
                defaultValue={contract.notes ?? ""}
                error={errors.notes}
              />
            </>
          )}
        </ApiForm>
      )}
      {open === "renew" && (
        <ApiForm
          method="POST"
          path={`/contracts/${contract.id}/renew`}
          submitLabel="Renew"
          body={(form) => ({
            increasePercent: form.number("increasePercent"),
          })}
          onSaved={saved}
          actions={cancel}
        >
          {(errors) => (
            <>
              <p>
                The contract runs another year from {contract.renewsOn}. The
                price per visit is {money(contract.priceCents)} now.
              </p>
              <TextField
                label="Price increase, %"
                name="increasePercent"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.5}
                defaultValue={contract.yearlyIncreasePercent}
                error={errors.increasePercent}
                hint={`Agreed: ${contract.yearlyIncreasePercent}%, which makes ${money(contract.nextPriceCents)} per visit.`}
              />
            </>
          )}
        </ApiForm>
      )}
      {open === "cancel" && (
        <ApiForm
          method="POST"
          path={`/contracts/${contract.id}/cancel-request`}
          submitLabel="Note the request"
          body={(form) => ({ note: form.text("note") || null })}
          onSaved={saved}
          actions={cancel}
        >
          {(errors) => (
            <>
              <p>
                The contract stays active and the visits go on. The owner
                decides when it ends.
              </p>
              <TextAreaField
                label="What the customer said"
                name="note"
                error={errors.note}
              />
            </>
          )}
        </ApiForm>
      )}
      {open === "end" && (
        <ApiForm
          method="POST"
          path={`/contracts/${contract.id}/end`}
          submitLabel="End the contract"
          body={(form) => ({ reason: form.text("reason") || null })}
          onSaved={saved}
          actions={cancel}
        >
          {(errors) => (
            <>
              <Notice>
                Open work orders of this contract are cancelled, and their
                bookings come off the board. Finished visits stay.
              </Notice>
              <TextAreaField label="Why" name="reason" error={errors.reason} />
            </>
          )}
        </ApiForm>
      )}
    </Dialog>
  );
}

/** The price lines of each visit, with a window to change them. */
export function ContractLines({ contract }: { contract: Contract }) {
  const [open, setOpen] = useState(false);
  const total = contract.lines.reduce(
    (sum, line) => sum + line.quantity * line.unitPriceCents,
    0,
  );
  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>Price per visit</h2>
        {contract.status !== "ended" && (
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Change prices
          </Button>
        )}
      </div>
      {contract.lines.length === 0 ? (
        <div className="card__body">
          <Notice>
            No price yet: there is no price for a trap of this size. Add the
            lines by hand.
          </Notice>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Line</th>
              <th className="num" scope="col">
                Qty
              </th>
              <th className="num" scope="col">
                Each
              </th>
              <th className="num" scope="col">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {contract.lines.map((line, index) => (
              <tr key={line.id ?? index}>
                <td>{line.description}</td>
                <td className="num">{line.quantity}</td>
                <td className="num">{money(line.unitPriceCents)}</td>
                <td className="num">
                  {money(line.quantity * line.unitPriceCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="card__footer">
        <span className="muted">
          {wholeMoney(contract.yearlyCents)} a year before tax. Tax is added on
          each invoice.
        </span>
        <b>{money(total)} per visit</b>
      </div>
      {open && (
        <LinesDialog contract={contract} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

function LinesDialog({
  contract,
  onClose,
}: {
  contract: Contract;
  onClose: () => void;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Line[]>(
    contract.lines.length > 0
      ? contract.lines
      : [
          {
            priceItemId: null,
            description: "",
            quantity: 1,
            unitPriceCents: 0,
          },
        ],
  );
  const change = (index: number, patch: Partial<Line>) =>
    setRows((current) =>
      current.map((row, at) => (at === index ? { ...row, ...patch } : row)),
    );
  return (
    <Dialog title={TITLES.lines} onClose={onClose} wide>
      <ApiForm
        method="PATCH"
        path={`/contracts/${contract.id}`}
        submitLabel="Save prices"
        body={() => ({
          lines: rows
            .filter((row) => row.description.trim() !== "")
            .map((row) => ({
              priceItemId: row.priceItemId,
              description: row.description.trim(),
              quantity: row.quantity,
              unitPriceCents: row.unitPriceCents,
            })),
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
            <Button
              variant="quiet"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  {
                    priceItemId: null,
                    description: "",
                    quantity: 1,
                    unitPriceCents: 0,
                  },
                ])
              }
            >
              Add a line
            </Button>
          </>
        }
      >
        {(errors) => (
          <>
            {errors.lines && <Notice tone="error">{errors.lines}</Notice>}
            {rows.map((row, index) => (
              <Grid key={index} min={120} gap={12} align="start">
                <TextField
                  label={`Line ${index + 1}`}
                  value={row.description}
                  onChange={(event) =>
                    change(index, { description: event.target.value })
                  }
                />
                <TextField
                  label="Quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={row.quantity}
                  onChange={(event) =>
                    change(index, { quantity: Number(event.target.value) || 1 })
                  }
                />
                <TextField
                  label="Each, $"
                  type="number"
                  inputMode="decimal"
                  step={0.01}
                  value={(row.unitPriceCents / 100).toFixed(2)}
                  onChange={(event) =>
                    change(index, {
                      unitPriceCents: Math.round(
                        Number(event.target.value) * 100,
                      ),
                    })
                  }
                />
              </Grid>
            ))}
            <p className="muted">
              Empty lines are dropped. A negative price is a discount.
            </p>
          </>
        )}
      </ApiForm>
    </Dialog>
  );
}
