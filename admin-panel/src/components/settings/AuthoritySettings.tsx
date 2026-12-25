"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Grid,
  Pill,
  SelectField,
  TextButton,
  TextField,
} from "@/components/ui";
import type { Authority } from "@/lib/customers";

export type AuthorityList = {
  authorities: Authority[];
  missing: Pick<Authority, "kind" | "name" | "state">[];
};
type Draft = Partial<Authority>;

const title = (item: Pick<Authority, "kind" | "name">) =>
  item.kind === "county" ? `${item.name} County` : `City of ${item.name}`;

/** A place saved without an email, like Lehigh Acres: it gets no copy. */
const notCity = (item: Draft) =>
  Boolean(item.id) && item.kind === "city" && !item.manifestEmail;

/** Where each county and city wants its copy of a manifest. */
export function AuthoritySettings({ authorities, missing }: AuthorityList) {
  const router = useRouter();
  const [open, setOpen] = useState<Draft | null>(null);
  const close = () => setOpen(null);
  const rows: Draft[] = [...authorities, ...missing];
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Counties and cities</h2>
        <Button variant="secondary" onClick={() => setOpen({})}>
          Add
        </Button>
      </div>
      <p className="muted">
        Florida wants a copy of every manifest at the county and the city.
        Places where you have customers show up here by themselves. Save a place
        that is not a city, such as Lehigh Acres, without an email: its
        manifests then go to the county only.
      </p>
      <table className="table table--cards">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Manifests go to</th>
            <th scope="col">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            const name = title(item as Authority);
            return (
              <tr key={`${item.kind}-${item.name}-${item.state}`}>
                <td>{name}</td>
                <td data-label="Manifests to">
                  {item.manifestEmail ? (
                    <span className="break-word">{item.manifestEmail}</span>
                  ) : notCity(item) ? (
                    <Pill tone="neutral">No copy: not a city</Pill>
                  ) : (
                    <Pill tone="amber">No email yet</Pill>
                  )}
                </td>
                <td data-label="Change">
                  <TextButton
                    aria-label={`Set the email of ${name}`}
                    onClick={() => setOpen(item)}
                  >
                    {item.manifestEmail || notCity(item) ? "Edit" : "Add email"}
                  </TextButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {open && (
        <Dialog
          title={open.name ? title(open as Authority) : "Add a county or city"}
          onClose={close}
        >
          <ApiForm
            method={open.id ? "PATCH" : "POST"}
            path={open.id ? `/authorities/${open.id}` : "/authorities"}
            body={(form) => ({
              ...(!open.id && { kind: form.text("kind") }),
              name: form.text("name"),
              state: form.text("state"),
              manifestEmail: form.text("manifestEmail"),
            })}
            submitLabel="Save"
            actions={
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
            }
            onSaved={() => {
              close();
              router.refresh();
            }}
          >
            {(errors) => (
              <>
                <Grid min={120} gap={10}>
                  <SelectField
                    label="Kind"
                    name="kind"
                    defaultValue={open.kind}
                    disabled={!!open.id}
                  >
                    <option value="county">County</option>
                    <option value="city">City</option>
                  </SelectField>
                  <TextField
                    label="Name"
                    name="name"
                    defaultValue={open.name}
                    autoComplete="off"
                    error={errors.name}
                  />
                  <TextField
                    label="State"
                    name="state"
                    maxLength={2}
                    defaultValue={open.state ?? "FL"}
                    autoComplete="off"
                    error={errors.state}
                  />
                </Grid>
                <TextField
                  label="Email for manifests"
                  name="manifestEmail"
                  type="email"
                  autoCapitalize="none"
                  defaultValue={open.manifestEmail ?? ""}
                  autoComplete="off"
                  hint={
                    open.kind === "county"
                      ? undefined
                      : "Leave it empty for a place that is not a city: its manifests then go to the county only."
                  }
                  error={errors.manifestEmail}
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </div>
  );
}
