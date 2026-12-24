"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  CheckField,
  Dialog,
  EmptyState,
  Grid,
  Notice,
  TextButton,
  TextField,
} from "@/components/ui";
import { money, number } from "@/lib/format";
import { CATEGORIES, type Category, type PriceItem } from "@/lib/jobs";
import { useAction } from "@/lib/useAction";

/** When the system picks an item by itself. */
function usedFor(item: PriceItem): string {
  if (item.capacityTo !== null) {
    return `Traps of ${number(item.capacityFrom ?? 0)} to ${number(item.capacityTo)} gal`;
  }
  if (item.capacityFrom !== null) {
    return `Traps from ${number(item.capacityFrom)} gal`;
  }
  return item.appliesTo.length > 0
    ? `${item.appliesTo.map((name) => CATEGORIES[name]).join(" and ")} jobs`
    : "Added by hand";
}

export function PriceSettings({
  items,
  canEdit,
}: {
  items: PriceItem[];
  canEdit: boolean;
}) {
  const [open, setOpen] = useState<Partial<PriceItem> | null>(null);
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Price list</h2>
        {canEdit && (
          <Button variant="secondary" onClick={() => setOpen({})}>
            Add price
          </Button>
        )}
      </div>
      <p className="muted">
        A new job picks its price by the total size of the traps. Jobs that
        exist already keep their price.
      </p>
      {items.length === 0 ? (
        <EmptyState title="No prices yet" />
      ) : (
        <table className="table table--cards">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Code</th>
              <th scope="col">Used for</th>
              <th className="num" scope="col">
                Price
              </th>
              {canEdit && <th scope="col">Change</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.description}</td>
                <td data-label="Code">{item.code}</td>
                <td data-label="Used for">{usedFor(item)}</td>
                <td className="num" data-label="Price">
                  {money(item.unitPriceCents)}
                </td>
                {canEdit && (
                  <td data-label="Change">
                    <TextButton
                      aria-label={`Edit ${item.description}`}
                      onClick={() => setOpen(item)}
                    >
                      Edit
                    </TextButton>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && <PriceDialog item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PriceDialog({
  item,
  onClose,
}: {
  item: Partial<PriceItem>;
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  return (
    <Dialog title={item.id ? "Edit price" : "Add price"} onClose={onClose}>
      {error && <Notice tone="error">{error.message}</Notice>}
      <ApiForm
        method={item.id ? "PATCH" : "POST"}
        path={item.id ? `/price-list/${item.id}` : "/price-list"}
        submitLabel="Save"
        body={(form) => ({
          description: form.text("description"),
          code: form.text("code"),
          unitPriceCents: form.cents("unitPriceCents"),
          capacityFrom: form.number("capacityFrom"),
          capacityTo: form.number("capacityTo"),
          appliesTo: form.all("appliesTo"),
        })}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            {item.id && (
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() =>
                  void run(
                    "DELETE",
                    `/price-list/${item.id}`,
                    undefined,
                    onClose,
                  )
                }
              >
                Remove
              </Button>
            )}
          </>
        }
        onSaved={() => {
          onClose();
          router.refresh();
        }}
      >
        {(errors) => (
          <>
            <TextField
              label="What the customer reads"
              name="description"
              defaultValue={item.description}
              autoComplete="off"
              error={errors.description}
            />
            <Grid min={130} gap={12}>
              <TextField
                label="Code"
                name="code"
                defaultValue={item.code}
                autoComplete="off"
                error={errors.code}
              />
              <TextField
                label="Price in dollars"
                name="unitPriceCents"
                inputMode="decimal"
                defaultValue={
                  item.unitPriceCents === undefined
                    ? ""
                    : (item.unitPriceCents / 100).toFixed(2)
                }
                autoComplete="off"
                error={errors.unitPriceCents}
              />
              <TextField
                label="Trap size from, gal"
                name="capacityFrom"
                inputMode="numeric"
                defaultValue={item.capacityFrom ?? ""}
                autoComplete="off"
                error={errors.capacityFrom}
              />
              <TextField
                label="Trap size to, gal"
                name="capacityTo"
                inputMode="numeric"
                defaultValue={item.capacityTo ?? ""}
                autoComplete="off"
                error={errors.capacityTo}
              />
            </Grid>
            <span className="label">Added by itself to</span>
            {(["after_hours", "emergency"] as Category[]).map((name) => (
              <CheckField
                key={name}
                name="appliesTo"
                value={name}
                defaultChecked={item.appliesTo?.includes(name)}
              >
                {CATEGORIES[name]} jobs
              </CheckField>
            ))}
          </>
        )}
      </ApiForm>
    </Dialog>
  );
}
