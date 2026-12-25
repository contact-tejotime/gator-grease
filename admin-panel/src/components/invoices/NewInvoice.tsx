"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, CheckField, Notice, SelectField } from "@/components/ui";
import { date, money } from "@/lib/format";
import type { ReadyJob } from "@/lib/invoices";
import { routes } from "@/lib/routes";
import { send, type ApiFailure } from "@/lib/send";

/**
 * Puts completed jobs that are on no invoice on a new draft: one job, or
 * several visits of one customer.
 */
export function NewInvoice({
  jobs,
  customerId,
}: {
  jobs: ReadyJob[];
  customerId?: string;
}) {
  const router = useRouter();
  const customers = [
    ...new Map(jobs.map((job) => [job.customerId, job.customer])),
  ];
  const [customer, setCustomer] = useState(
    customers.some(([id]) => id === customerId)
      ? (customerId ?? "")
      : (customers[0]?.[0] ?? ""),
  );
  const theirs = jobs.filter((job) => job.customerId === customer);
  const [chosen, setChosen] = useState<Set<string>>(
    () => new Set(theirs.map((job) => job.id)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const picked = theirs.filter((job) => chosen.has(job.id));

  function choose(id: string) {
    setCustomer(id);
    setChosen(
      new Set(jobs.filter((job) => job.customerId === id).map((job) => job.id)),
    );
    setError(null);
  }
  async function make() {
    setBusy(true);
    setError(null);
    const result = await send<{ invoice: { id: string } }>(
      "POST",
      "/invoices",
      { customerId: customer, jobIds: picked.map((job) => job.id) },
    );
    if (result.ok) {
      router.push(routes.invoice(result.data.invoice.id));
      return;
    }
    setBusy(false);
    setError(result.error);
  }

  return (
    <div className="card stack">
      <SelectField
        label="Customer"
        value={customer}
        onChange={(event) => choose(event.target.value)}
      >
        {customers.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <fieldset className="plain-fieldset stack">
        <legend className="label">Completed jobs on no invoice</legend>
        {theirs.map((job) => (
          <CheckField
            key={job.id}
            checked={chosen.has(job.id)}
            onChange={(event) => {
              const next = new Set(chosen);
              if (event.target.checked) next.add(job.id);
              else next.delete(job.id);
              setChosen(next);
            }}
          >
            <span className="spread">
              <span>
                Job {job.number}, {job.place}
                <span className="subline">
                  {job.servedOn ? date(job.servedOn) : "No visit date"}.{" "}
                  {job.description}
                </span>
              </span>
              <b>{money(job.totalCents)}</b>
            </span>
          </CheckField>
        ))}
      </fieldset>
      {error && (
        <Notice tone="error">
          {Object.values(error.fields)[0] ?? error.message}
        </Notice>
      )}
      <div className="spread">
        <span className="muted">
          {picked.length === 0
            ? "Choose at least one job."
            : `${picked.length === 1 ? "1 job" : `${picked.length} jobs`}, ${money(
                picked.reduce((sum, job) => sum + job.totalCents, 0),
              )} before tax.`}
        </span>
        <Button
          disabled={busy || picked.length === 0}
          onClick={() => void make()}
        >
          {busy ? "Making the draft" : "Make draft invoice"}
        </Button>
      </div>
    </div>
  );
}
