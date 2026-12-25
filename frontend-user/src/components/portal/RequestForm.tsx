"use client";

import { useState } from "react";
import {
  ApiForm,
  Button,
  CheckField,
  Notice,
  SelectField,
  TextAreaField,
} from "@/components/ui";
import { PREFERRED_TIMES, portalPaths } from "@/lib/portal";
import { routes } from "@/lib/routes";

type Place = { id: string; name: string; city: string };

/** "Request a service": which restaurant, what is needed, and when. */
export function RequestForm({
  places,
  placeId,
  readOnly,
}: {
  places: Place[];
  placeId: string | null;
  readOnly: boolean;
}) {
  const [sent, setSent] = useState<string | null>(null);

  if (sent) {
    return (
      <div className="stack">
        <Notice tone="success">
          Your request for {sent} is with the office. They will call you to plan
          the visit.
        </Notice>
        <div className="row">
          <Button href={routes.customer.portal}>Back to your locations</Button>
          <Button variant="secondary" onClick={() => setSent(null)}>
            Request another service
          </Button>
        </div>
      </div>
    );
  }

  return (
    <ApiForm<{ request: { location: string } }>
      method="POST"
      path={portalPaths.requests}
      body={({ text, checked }) => ({
        locationId: text("locationId"),
        note: text("note").trim(),
        preferredTime: text("preferredTime") || null,
        urgent: checked("urgent"),
      })}
      submitLabel="Send request"
      disabled={readOnly}
      onSaved={({ request }) => setSent(request.location)}
    >
      {(errors) => (
        <>
          {readOnly && (
            <Notice>
              You are looking at the customer&apos;s portal. Nothing is sent
              from here.
            </Notice>
          )}
          <SelectField
            label="Location"
            name="locationId"
            defaultValue={placeId ?? places[0]?.id}
            error={errors.locationId}
          >
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}, {place.city}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            label="What do you need?"
            name="note"
            rows={4}
            maxLength={2000}
            placeholder="For example: the trap is slow to drain, or the next cleaning before an inspection."
            error={errors.note}
          />
          <fieldset className="plain-fieldset stack gap-6">
            <legend className="label">Best time for a visit</legend>
            {PREFERRED_TIMES.map((option) => (
              <CheckField
                key={option.value}
                radio
                name="preferredTime"
                value={option.value}
                defaultChecked={option.value === "any"}
              >
                {option.label}
              </CheckField>
            ))}
            {errors.preferredTime && (
              <span className="field-note field-note--error">
                {errors.preferredTime}
              </span>
            )}
          </fieldset>
          <CheckField name="urgent">
            It is urgent: grease is backing up or overflowing
          </CheckField>
        </>
      )}
    </ApiForm>
  );
}
