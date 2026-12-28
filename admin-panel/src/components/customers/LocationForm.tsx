"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Grid,
  TextAreaField,
  TextButton,
  TextField,
} from "@/components/ui";
import type { Location } from "@/lib/customers";
import { routes, type AddedFor } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";
import { TrapFields } from "./TrapFields";

type LocationFormProps = {
  customerId: string;
  /** Leave it out for a new location. */
  location?: Location;
  onDone?: () => void;
  /** A new location added for this: saving goes on to it. */
  then?: AddedFor;
};

const MAX_TRAPS = 8;

/** Address, people, access and traps of one kitchen. */
export function LocationForm({
  customerId,
  location,
  onDone,
  then,
}: LocationFormProps) {
  const router = useRouter();
  // Keys of the trap rows. Traps of a saved location have their own form.
  const [rows, setRows] = useState([0]);
  const text = (value: string | null | undefined) => value ?? "";
  return (
    <ApiForm<Location>
      method={location ? "PATCH" : "POST"}
      path={
        location
          ? `/locations/${location.id}`
          : `/customers/${customerId}/locations`
      }
      body={(form) => ({
        name: form.text("name"),
        address: form.text("address"),
        city: form.text("city"),
        state: form.text("state"),
        zip: form.text("zip"),
        county: form.text("county"),
        contactName: form.text("contactName"),
        contactRole: form.text("contactRole"),
        contactPhone: form.text("contactPhone"),
        contactEmail: form.text("contactEmail"),
        managerName: form.text("managerName"),
        managerPhone: form.text("managerPhone"),
        accessNotes: form.text("accessNotes"),
        businessHours: form.text("businessHours"),
        documentsCopyEmail: form.text("documentsCopyEmail"),
        ...(!location && {
          traps: rows.map((_, index) => ({
            kind: form.text(`traps.${index}.kind`),
            capacityGallons: form.number(`traps.${index}.capacityGallons`),
            capacityEstimated: form.checked(`traps.${index}.capacityEstimated`),
            position: form.text(`traps.${index}.position`),
          })),
        }),
      })}
      submitLabel={
        location
          ? "Save"
          : then === "contract"
            ? "Save and set up the contract"
            : then === "job"
              ? "Save and go on to the job"
              : "Save location"
      }
      actions={
        location ? (
          <Button variant="secondary" onClick={onDone}>
            Cancel
          </Button>
        ) : (
          <Button variant="secondary" href={routes.customer(customerId)}>
            Not now
          </Button>
        )
      }
      onSaved={(saved) => {
        if (location) onDone?.();
        else if (then === "contract") {
          router.push(routes.newContractFor(saved.id));
        } else if (then === "job") {
          router.push(routes.newJobFor(saved.customerId));
        } else router.push(routes.customer(saved.customerId));
        router.refresh();
      }}
    >
      {(errors) => (
        <>
          <TextField
            label="Location name"
            name="name"
            defaultValue={location?.name}
            autoComplete="off"
            error={errors.name}
          />
          <TextField
            label="Street and number"
            name="address"
            defaultValue={location?.address}
            autoComplete="off"
            error={errors.address}
          />
          <Grid min={130}>
            <TextField
              label="City"
              name="city"
              defaultValue={location?.city}
              autoComplete="off"
              error={errors.city}
            />
            <TextField
              label="County"
              name="county"
              defaultValue={location?.county}
              hint="Decides who gets the manifest."
              autoComplete="off"
              error={errors.county}
            />
            <TextField
              label="State"
              name="state"
              maxLength={2}
              defaultValue={location?.state ?? "FL"}
              autoComplete="off"
              error={errors.state}
            />
            <TextField
              label="Zip code"
              name="zip"
              inputMode="numeric"
              defaultValue={text(location?.zip)}
              autoComplete="off"
              error={errors.zip}
            />
          </Grid>

          {!location && (
            <fieldset className="stack plain-fieldset">
              <legend>
                <h2>Traps</h2>
              </legend>
              {rows.map((key, index) => (
                <div key={key} className="stack gap-8 rule-top--soft">
                  <div className="spread">
                    <b>Trap {index + 1}</b>
                    <TextButton
                      aria-label={`Remove trap ${index + 1}`}
                      onClick={() => {
                        setRows(rows.filter((row) => row !== key));
                      }}
                    >
                      Remove
                    </TextButton>
                  </div>
                  <TrapFields
                    prefix={`traps.${index}.`}
                    errors={{
                      kind: errors[`traps.${index}.kind`],
                      capacityGallons: errors[`traps.${index}.capacityGallons`],
                      position: errors[`traps.${index}.position`],
                    }}
                  />
                </div>
              ))}
              {rows.length < MAX_TRAPS && (
                <div>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setRows([...rows, Math.max(-1, ...rows) + 1]);
                    }}
                  >
                    Add a trap
                  </Button>
                </div>
              )}
            </fieldset>
          )}

          <h2>People and access</h2>
          <Grid min={180}>
            <TextField
              label="Onsite contact"
              name="contactName"
              defaultValue={text(location?.contactName)}
              autoComplete="off"
              error={errors.contactName}
            />
            <TextField
              label="Their role"
              name="contactRole"
              placeholder="Kitchen manager"
              defaultValue={text(location?.contactRole)}
              autoComplete="off"
              error={errors.contactRole}
            />
            <TextField
              label="Contact phone"
              name="contactPhone"
              type="tel"
              defaultValue={
                location?.contactPhone ? phoneLabel(location.contactPhone) : ""
              }
              autoComplete="off"
              error={errors.contactPhone}
            />
            <TextField
              label="Contact email"
              name="contactEmail"
              type="email"
              autoCapitalize="none"
              hint="The state manifest asks for it."
              defaultValue={text(location?.contactEmail)}
              autoComplete="off"
              error={errors.contactEmail}
            />
            <TextField
              label="Property manager"
              name="managerName"
              defaultValue={text(location?.managerName)}
              autoComplete="off"
              error={errors.managerName}
            />
            <TextField
              label="Property manager phone"
              name="managerPhone"
              type="tel"
              defaultValue={
                location?.managerPhone ? phoneLabel(location.managerPhone) : ""
              }
              autoComplete="off"
              error={errors.managerPhone}
            />
          </Grid>
          <TextAreaField
            label="Access"
            name="accessNotes"
            placeholder="Which door, gate code, best hours"
            defaultValue={text(location?.accessNotes)}
            error={errors.accessNotes}
          />
          <Grid min={220}>
            <TextField
              label="Business hours"
              name="businessHours"
              placeholder="Mon to Sat, 11 AM to 10 PM"
              defaultValue={text(location?.businessHours)}
              autoComplete="off"
              error={errors.businessHours}
            />
            <TextField
              label="Extra copy of documents to"
              name="documentsCopyEmail"
              type="email"
              autoCapitalize="none"
              defaultValue={text(location?.documentsCopyEmail)}
              autoComplete="off"
              error={errors.documentsCopyEmail}
            />
          </Grid>
        </>
      )}
    </ApiForm>
  );
}
