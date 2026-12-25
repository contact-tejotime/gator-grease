"use client";

import { useRouter } from "next/navigation";
import {
  ApiForm,
  Button,
  Grid,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import type { Customer } from "@/lib/customers";
import { routes, type AddedFor } from "@/lib/routes";
import { phoneLabel } from "@/lib/user";

const ON_VISIT = "on-visit";
const TERMS = [0, 7, 14, 15, 30, 45, 60];

/** Name, billing, terms and notes: for a new customer and for a change. */
export function CustomerForm({
  customer,
  then,
}: {
  customer?: Customer;
  /** A new customer added for this: their location form carries it on. */
  then?: AddedFor;
}) {
  const router = useRouter();
  const terms = customer ? customer.termsDays : 7;
  const choices =
    terms === null || TERMS.includes(terms)
      ? TERMS
      : [...TERMS, terms].sort((a, b) => a - b);
  return (
    <ApiForm<Customer>
      method={customer ? "PATCH" : "POST"}
      path={customer ? `/customers/${customer.id}` : "/customers"}
      body={(form) => ({
        name: form.text("name"),
        billingName: form.text("billingName"),
        billingPhone: form.text("billingPhone"),
        documentsEmail: form.text("documentsEmail"),
        billingAddress: form.text("billingAddress"),
        billingCity: form.text("billingCity"),
        billingState: form.text("billingState"),
        billingZip: form.text("billingZip"),
        termsDays:
          form.text("termsDays") === ON_VISIT ? null : form.number("termsDays"),
        invoiceMode: form.text("invoiceMode"),
        notes: form.text("notes"),
      })}
      submitLabel={customer ? "Save" : "Save customer"}
      actions={
        <Button
          variant="secondary"
          href={
            customer
              ? routes.customer(customer.id)
              : then === "contract"
                ? routes.newContract
                : routes.customers
          }
        >
          Cancel
        </Button>
      }
      onSaved={(saved) => {
        router.push(
          customer
            ? routes.customer(saved.id)
            : routes.newLocation(saved.id, then),
        );
        router.refresh();
      }}
    >
      {(errors) => (
        <>
          <TextField
            label="Customer name"
            name="name"
            defaultValue={customer?.name}
            hint="The company or restaurant that pays."
            autoComplete="off"
            error={errors.name}
          />
          <Grid min={220}>
            <TextField
              label="Owner or billing contact"
              name="billingName"
              defaultValue={customer?.billingName ?? ""}
              autoComplete="off"
              error={errors.billingName}
            />
            <TextField
              label="Phone"
              name="billingPhone"
              type="tel"
              defaultValue={
                customer?.billingPhone ? phoneLabel(customer.billingPhone) : ""
              }
              autoComplete="off"
              error={errors.billingPhone}
            />
          </Grid>
          <TextField
            label="Documents email"
            name="documentsEmail"
            type="email"
            autoCapitalize="none"
            defaultValue={customer?.documentsEmail ?? ""}
            hint="Quotes, invoices, reports and manifests go here."
            autoComplete="off"
            error={errors.documentsEmail}
          />
          <TextField
            label="Billing address"
            name="billingAddress"
            defaultValue={customer?.billingAddress ?? ""}
            autoComplete="off"
            error={errors.billingAddress}
          />
          <Grid min={130}>
            <TextField
              label="City"
              name="billingCity"
              defaultValue={customer?.billingCity ?? ""}
              autoComplete="off"
              error={errors.billingCity}
            />
            <TextField
              label="State"
              name="billingState"
              maxLength={2}
              defaultValue={customer?.billingState ?? "FL"}
              autoComplete="off"
              error={errors.billingState}
            />
            <TextField
              label="Zip code"
              name="billingZip"
              inputMode="numeric"
              defaultValue={customer?.billingZip ?? ""}
              autoComplete="off"
              error={errors.billingZip}
            />
          </Grid>
          <Grid min={220}>
            <SelectField
              label="Payment terms"
              name="termsDays"
              defaultValue={terms ?? ON_VISIT}
              error={errors.termsDays}
            >
              <option value={ON_VISIT}>Pays at the visit</option>
              {choices.map((days) => (
                <option key={days} value={days}>
                  {days === 0 ? "Due right away" : `${days} days`}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Invoices"
              name="invoiceMode"
              defaultValue={customer?.invoiceMode}
              error={errors.invoiceMode}
            >
              <option value="per_visit">One invoice per visit</option>
              <option value="combined">One combined invoice</option>
            </SelectField>
          </Grid>
          <TextAreaField
            label="Notes for the office"
            name="notes"
            defaultValue={customer?.notes ?? ""}
            hint="Only staff see this."
            error={errors.notes}
          />
        </>
      )}
    </ApiForm>
  );
}
