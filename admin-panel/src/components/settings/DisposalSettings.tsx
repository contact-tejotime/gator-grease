"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  CheckField,
  Grid,
  SelectField,
  TextField,
} from "@/components/ui";
import type { Facility, ManifestRule } from "@/lib/loads";

const FACILITY_FIELDS = [
  ["name", "Facility name"],
  ["phone", "Phone"],
  ["address", "Address"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "Zip code"],
  ["county", "County"],
  ["contactName", "Contact name"],
  ["contactEmail", "Contact email"],
  ["permitNumber", "Permit number"],
] as const;

/**
 * The facility the trucks empty at, printed in part C of every manifest,
 * and the state's rule for sending manifests. Only the owner changes them.
 */
export function DisposalSettings({
  facility,
  rules,
  canEdit,
}: {
  facility: Facility | null;
  rules: Required<ManifestRule>[];
  canEdit: boolean;
}) {
  return (
    <div className="split">
      <div className="stack split__main">
        <Saved
          title="Disposal facility"
          canEdit={canEdit}
          method="PATCH"
          path="/disposal-facility"
          body={(form) => ({
            ...Object.fromEntries(
              FACILITY_FIELDS.map(([name]) => [name, form.text(name)]),
            ),
            certified: form.checked("certified"),
          })}
        >
          {(errors) => (
            <>
              <p className="muted">
                There is one facility. It is printed in part C of every
                manifest, so the state asks for its phone, zip and contact.
              </p>
              <Grid min={200} gap={12}>
                {FACILITY_FIELDS.map(([name, label]) => (
                  <TextField
                    key={name}
                    label={label}
                    name={name}
                    maxLength={name === "state" ? 2 : undefined}
                    defaultValue={
                      facility?.[name] ?? (name === "state" ? "FL" : "")
                    }
                    error={errors[name]}
                  />
                ))}
              </Grid>
              <CheckField
                name="certified"
                defaultChecked={facility?.certified ?? true}
              >
                The facility is certified or permitted
              </CheckField>
            </>
          )}
        </Saved>
      </div>
      <div className="stack split__side">
        {rules.map((rule) => (
          <Saved
            key={rule.id}
            title={`Manifest rule, ${rule.state}`}
            canEdit={canEdit}
            method="PATCH"
            path={`/manifest-rules/${rule.id}`}
            body={(form) => ({
              form: form.text("form"),
              days: form.number("days"),
              countedFrom: form.text("countedFrom"),
              yearsKept: form.number("yearsKept"),
            })}
          >
            {(errors) => (
              <>
                <TextField
                  label="State form"
                  name="form"
                  defaultValue={rule.form}
                  error={errors.form}
                />
                <Grid min={150} gap={12}>
                  <TextField
                    label="Days to send"
                    name="days"
                    inputMode="numeric"
                    defaultValue={rule.days}
                    error={errors.days}
                  />
                  <SelectField
                    label="Counted from"
                    name="countedFrom"
                    defaultValue={rule.countedFrom}
                    error={errors.countedFrom}
                  >
                    <option value="disposal">The disposal</option>
                    <option value="removal">The removal</option>
                  </SelectField>
                  <TextField
                    label="Years kept"
                    name="yearsKept"
                    inputMode="numeric"
                    defaultValue={rule.yearsKept}
                    error={errors.yearsKept}
                  />
                </Grid>
                <p className="muted">
                  Florida: within 30 days after the date of disposal, to the
                  restaurant, its county and its city; kept for one year (s.
                  403.0741, F.S.). Manifests not sent yet follow a change.
                </p>
              </>
            )}
          </Saved>
        ))}
      </div>
    </div>
  );
}

type SavedProps = {
  title: string;
  canEdit: boolean;
  method: "PATCH";
  path: string;
  body: Parameters<typeof ApiForm>[0]["body"];
  children: (errors: Record<string, string>) => React.ReactNode;
};

/** One card that saves on its own. */
function Saved({ title, canEdit, method, path, body, children }: SavedProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  return (
    <section className="card stack" onChange={() => setSaved(false)}>
      <h2>{title}</h2>
      {canEdit ? (
        <ApiForm
          method={method}
          path={path}
          submitLabel="Save"
          body={body}
          actions={
            <span className="muted" role="status">
              {saved && "Saved"}
            </span>
          }
          onSaved={() => {
            setSaved(true);
            router.refresh();
          }}
        >
          {children}
        </ApiForm>
      ) : (
        <fieldset className="plain-fieldset stack" disabled>
          {children({})}
        </fieldset>
      )}
    </section>
  );
}
