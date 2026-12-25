"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { send } from "@/lib/send";

type ReleaseReportProps = {
  invoiceId: string;
  /** Where the office goes once the report is out: the invoice. */
  then: string;
  children: string;
};

/**
 * Emails the held report of a paid invoice, then moves on to the invoice,
 * where the diary and the report state show what happened.
 */
export function ReleaseReport({
  invoiceId,
  then,
  children,
}: ReleaseReportProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="stack" style={{ gap: 4, alignItems: "flex-end" }}>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const result = await send(
            "POST",
            `/invoices/${invoiceId}/release-report`,
          );
          if (!result.ok) {
            setBusy(false);
            setError(result.error.message);
            return;
          }
          router.push(then);
        }}
      >
        {busy ? "Releasing" : children}
      </Button>
      {error && (
        <span className="field-note field-note--error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
