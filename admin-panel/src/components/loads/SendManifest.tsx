"use client";

import { useState } from "react";
import { Button, Dialog, Notice } from "@/components/ui";
import type { ManifestAnswer } from "@/lib/loads";
import { useAction } from "@/lib/useAction";

type SendAnswer = ManifestAnswer & {
  sent: boolean;
  deliveries: { to: string; group: string; status: string }[];
};

/**
 * "Send to restaurant, county and city". With email switched off nothing is
 * sent: the office then delivers the PDF itself and marks it delivered.
 */
export function SendManifest({
  manifest,
  blocked,
}: {
  manifest: ManifestAnswer;
  /** Something the state asks for is still blank. */
  blocked: boolean;
}) {
  const { run, busy, error, clearError } = useAction();
  const [open, setOpen] = useState(false);
  const [unsent, setUnsent] = useState(false);
  const { recipients } = manifest;
  const close = () => {
    setOpen(false);
    setUnsent(false);
    clearError();
  };
  const sendBy = (how: "email" | "hand") =>
    run<SendAnswer>(
      "POST",
      `/manifests/${manifest.manifest.id}/send`,
      { how },
      (answer) => {
        if (answer.sent) close();
        else setUnsent(true);
      },
    );
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={blocked}>
        Send to restaurant and county
      </Button>
      {open && (
        <Dialog title={`Send ${manifest.manifest.label}`} onClose={close}>
          <div className="stack">
            <p>The signed PDF goes by email to:</p>
            <ul className="plain-list">
              <li>
                <b>{manifest.job.place}</b>:{" "}
                {recipients.restaurant.join(", ") || "no email"}
              </li>
              <li>
                <b>{recipients.county.name} County</b>:{" "}
                {recipients.county.email ?? "no email"}
              </li>
              <li>
                <b>City of {recipients.city.name}</b>:{" "}
                {recipients.city.email ?? "no copy, it is not a city"}
              </li>
            </ul>
            {unsent && (
              <Notice tone="info">
                Email is switched off, so nothing was sent. The job diary says
                &quot;not sent&quot;. Download the PDF, deliver it yourself,
                then mark it as delivered.
              </Notice>
            )}
            {error && <Notice tone="error">{error.message}</Notice>}
            <div className="row">
              {!unsent && (
                <Button onClick={() => void sendBy("email")} disabled={busy}>
                  {busy ? "Sending" : "Send by email"}
                </Button>
              )}
              <Button
                variant={unsent ? "primary" : "secondary"}
                onClick={() => void sendBy("hand")}
                disabled={busy}
              >
                Mark as delivered by hand
              </Button>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
