"use client";

import { useState } from "react";
import { Button, Dialog, Notice, Pill } from "@/components/ui";
import { isOpen, type JobRecord, type Line, type PriceItem } from "@/lib/jobs";
import { useAction } from "@/lib/useAction";
import { LinesEditor } from "./LinesEditor";
import { PriceTable } from "./PriceTable";

/** The price of a job, with a window to change it. */
export function JobBilling({
  record,
  prices,
}: {
  record: JobRecord;
  prices: PriceItem[];
}) {
  const { job, quote } = record;
  const [lines, setLines] = useState<Line[] | null>(null);
  const { run, busy, error, clearError } = useAction();
  const close = () => {
    setLines(null);
    clearError();
  };
  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>Billing</h2>
        <Pill tone={job.source === "contract" ? "green" : "neutral"}>
          {job.source === "contract" ? "Contract price" : "Price list"}
        </Pill>
      </div>
      {record.lines.length > 0 ? (
        <PriceTable
          {...record}
          totalLabel={job.frequency ? "Total each visit" : "Total"}
        />
      ) : (
        <p className="card__footer muted">No price lines yet.</p>
      )}
      <div className="card__footer">
        {isOpen(job.status) && (
          <Button variant="secondary" onClick={() => setLines(record.lines)}>
            Change price
          </Button>
        )}
        <span className="muted">
          {[
            quote?.acceptedName && `Accepted by ${quote.acceptedName}.`,
            job.poNumber && `Purchase order ${job.poNumber}.`,
          ]
            .filter(Boolean)
            .join(" ")}
        </span>
      </div>
      {lines && (
        <Dialog title="Change price" wide onClose={close}>
          {quote?.acceptedAt ? (
            <Notice>
              The customer accepted the price below. Tell them before you change
              it.
            </Notice>
          ) : (
            job.status === "quote" && (
              <Notice>
                The quote link shows the new price right away. Send the quote
                again to give the customer a new PDF.
              </Notice>
            )
          )}
          {error && (
            <Notice tone="error">
              {Object.values(error.fields)[0] ?? error.message}
            </Notice>
          )}
          <LinesEditor
            lines={record.lines}
            prices={prices}
            onChange={setLines}
          />
          <div className="row">
            <Button
              disabled={busy}
              onClick={() =>
                void run("PUT", `/jobs/${job.id}/lines`, { lines }, close)
              }
            >
              {busy ? "Saving" : "Save price"}
            </Button>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
