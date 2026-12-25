"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Notice,
  Pill,
  TextAreaField,
} from "@/components/ui";
import { dateTime, plural } from "@/lib/format";
import { routes } from "@/lib/routes";
import { useAction } from "@/lib/useAction";

/** A request a customer sent from the portal, as the API lists it. */
export type ServiceRequest = {
  id: string;
  createdAt: string;
  customerId: string;
  customer: string;
  locationId: string;
  location: string;
  address: string;
  city: string;
  note: string;
  preferredTime: "mornings" | "afternoons" | "any" | null;
  urgent: boolean;
  status: "new" | "converted" | "closed";
  jobId: string | null;
  jobNumber: number | null;
  requestedBy: string | null;
};

const BEST_TIME = {
  mornings: "mornings",
  afternoons: "afternoons",
  any: "any time",
} as const;

/** "Service requests": what customers asked for in the portal. */
export function ServiceRequests({
  requests,
  timeZone,
}: {
  requests: ServiceRequest[];
  timeZone: string;
}) {
  return (
    <section
      id="requests"
      className="card card--flush"
      aria-labelledby="requests-title"
    >
      <div className="card__header">
        <h2 id="requests-title">Service requests</h2>
        <span className="muted">
          {plural(requests.length, "request")} from the customer portal
        </span>
      </div>
      {requests.map((request) => (
        <RequestRow key={request.id} request={request} timeZone={timeZone} />
      ))}
    </section>
  );
}

function RequestRow({
  request,
  timeZone,
}: {
  request: ServiceRequest;
  timeZone: string;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [closing, setClosing] = useState(false);
  const asked = [
    `${request.location}, ${request.address}, ${request.city}`,
    `Sent ${dateTime(request.createdAt, timeZone)}${
      request.requestedBy ? ` by ${request.requestedBy}` : ""
    }`,
    request.preferredTime && `Best time: ${BEST_TIME[request.preferredTime]}`,
  ].filter(Boolean);

  return (
    <div className="list-row">
      <span className="grow stack gap-4">
        <span className="row gap-8">
          <b>{request.customer}</b>
          {request.urgent && <Pill tone="red">Urgent</Pill>}
        </span>
        <span className="subline">{asked.join(". ")}.</span>
        <span className="pre-line break-word">{request.note}</span>
        {error && <Notice tone="error">{error.message}</Notice>}
      </span>
      <span className="row">
        <Button
          disabled={busy}
          onClick={() =>
            void run<{ job: { id: string } }>(
              "POST",
              `/service-requests/${request.id}/convert`,
              undefined,
              ({ job }) => router.push(routes.job(job.id)),
            )
          }
        >
          {busy ? "Making the job" : "Make job"}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => setClosing(true)}
        >
          Close
        </Button>
      </span>
      {closing && (
        <Dialog
          title={`Close the request of ${request.customer}`}
          onClose={() => setClosing(false)}
        >
          <ApiForm
            method="POST"
            path={`/service-requests/${request.id}/close`}
            body={(values) => ({ reason: values.text("reason").trim() })}
            submitLabel="Close request"
            onSaved={() => {
              setClosing(false);
              router.refresh();
            }}
            actions={
              <Button variant="secondary" onClick={() => setClosing(false)}>
                Keep it
              </Button>
            }
          >
            {(errors) => (
              <>
                <p>
                  The customer sees the request as closed, with your reason.
                </p>
                <TextAreaField
                  label="Why it is closed"
                  name="reason"
                  rows={2}
                  placeholder="For example: booked by phone."
                  error={errors.reason}
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </div>
  );
}
