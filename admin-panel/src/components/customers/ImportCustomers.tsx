"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, FileButton, Notice } from "@/components/ui";
import { number, plural } from "@/lib/format";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

type Outcome = {
  newCustomers: number;
  newLocations: number;
  skipped: number;
  rows: number;
  problems: { line: number; message: string }[];
};

/** Checks a CSV file first, and adds the customers after a second click. */
export function ImportCustomers() {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(csv: string, dryRun: boolean) {
    setBusy(true);
    setError(null);
    const result = await send<Outcome>("POST", "/customers/import", {
      csv,
      dryRun,
    });
    setBusy(false);
    if (!result.ok) {
      setOutcome(null);
      setError(result.error.message);
      return;
    }
    setOutcome(result.data);
    setDone(!dryRun);
    if (!dryRun) router.refresh();
  }

  async function choose(chosen: File) {
    const csv = await chosen.text();
    setFile({ name: chosen.name, csv });
    await run(csv, true);
  }

  return (
    <div className="card stack">
      <div className="row">
        <FileButton
          accept=".csv,text/csv"
          disabled={busy}
          onFiles={([chosen]) => chosen && void choose(chosen)}
        >
          {file ? "Choose another file" : "Choose a CSV file"}
        </FileButton>
        {file && <span className="muted">{file.name}</span>}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {outcome && (
        <Notice tone={done ? "success" : "info"}>
          <b>
            {done ? "Added" : "This will add"}{" "}
            {plural(outcome.newCustomers, "customer")} and{" "}
            {plural(outcome.newLocations, "location")}.
          </b>
          {outcome.skipped > 0 && (
            <span className="subline">
              {plural(outcome.skipped, "row")} skipped: the address is already
              there.
            </span>
          )}
        </Notice>
      )}
      {outcome && outcome.problems.length > 0 && (
        <div className="stack gap-6">
          <b>
            {plural(outcome.problems.length, "row")}{" "}
            {done ? "not added" : "that will not be added"}
          </b>
          <ul className="plain-list">
            {outcome.problems.slice(0, 50).map((problem) => (
              <li key={problem.line}>
                Line {number(problem.line)}: {problem.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {done ? (
        <div>
          <Button href={routes.customers}>See the customers</Button>
        </div>
      ) : (
        outcome &&
        file &&
        outcome.newLocations > 0 && (
          <div>
            <Button disabled={busy} onClick={() => void run(file.csv, false)}>
              {busy
                ? "Adding"
                : `Add ${plural(outcome.newLocations, "location")}`}
            </Button>
          </div>
        )
      )}
    </div>
  );
}
