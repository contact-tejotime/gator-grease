"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  Button,
  fileUrl,
  Notice,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { number, plural } from "@/lib/format";
import { reportPath, type Signature, type TechReport } from "@/lib/report";
import { routes } from "@/lib/routes";
import { send, type ApiFailure } from "@/lib/send";
import { upload } from "@/lib/upload";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";

type Missing = { key: string; position: number; text: string };

/** Technician 4. Sign and complete. */
export function SignAndComplete({
  view,
  contactName,
}: {
  view: TechReport;
  contactName: string | null;
}) {
  const router = useRouter();
  const jobId = view.job.id;
  const question = (key: string) =>
    view.questions.find((item) => item.key === key);
  const haulerQuestion = question("hauler_name");
  const customerQuestion = question("customer_name");
  // The form decides who signs: a question it dropped is not asked here.
  const haulerSigns = question("hauler_signature") !== undefined;
  const customerSigns = question("customer_signature") !== undefined;
  const resultQuestion = question("service_result");
  const [hauler, setHauler] = useState(
    typeof haulerQuestion?.answer === "string"
      ? haulerQuestion.answer
      : view.technician.name,
  );
  const [customer, setCustomer] = useState(
    typeof customerQuestion?.answer === "string"
      ? customerQuestion.answer
      : (contactName ?? ""),
  );
  const [open, setOpen] = useState<boolean | null>(null);
  const [signed, setSigned] = useState(view.signatures);
  const [redo, setRedo] = useState({ hauler: false, customer: false });
  const [drawn, setDrawn] = useState({ hauler: false, customer: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [missing, setMissing] = useState<Missing[]>([]);
  const haulerPad = useRef<SignaturePadHandle>(null);
  const customerPad = useRef<SignaturePadHandle>(null);
  const haulerId = useId();
  const customerId = useId();

  const photos = view.photos.length;
  const traps = view.traps.length;

  async function saveName(id: string | undefined, value: string) {
    if (!id) return true;
    const result = await send("PUT", `${reportPath(jobId)}/answers/${id}`, {
      value: value.trim() || null,
    });
    if (!result.ok) setError(result.error);
    return result.ok;
  }

  async function saveSignature(
    role: "hauler" | "customer",
    name: string,
    pad: SignaturePadHandle | null,
  ) {
    const picture = await pad?.picture();
    if (!picture) return true;
    const result = await upload<{ signature: Signature & { role: string } }>(
      "PUT",
      `/tech/jobs/${jobId}/signatures/${role}?name=${encodeURIComponent(name.trim())}`,
      picture,
      `${role} signature.png`,
    );
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setSigned((current) => ({ ...current, [role]: result.data.signature }));
    setRedo((current) => ({ ...current, [role]: false }));
    return true;
  }

  /** "Take payment" completes too, then opens the payment screen. */
  async function complete(takePayment: boolean) {
    setError(null);
    setMissing([]);
    if (open === null) {
      setError({
        code: "open",
        message: "Say whether the restaurant was open.",
        fields: {},
        details: {},
      });
      return;
    }
    if (!hauler.trim()) {
      setError({
        code: "name",
        message: "Type the hauler's printed name.",
        fields: {},
        details: {},
      });
      return;
    }
    // A signature needs a name, also when the form does not ask for one.
    const customerSigner =
      customer.trim() || (customerQuestion ? "" : view.location.name);
    setBusy(true);
    const saved =
      (await saveName(haulerQuestion?.id, hauler)) &&
      (await saveName(customerQuestion?.id, customer)) &&
      (await saveSignature("hauler", hauler, haulerPad.current)) &&
      (!customerSigner ||
        (await saveSignature("customer", customerSigner, customerPad.current)));
    if (!saved) {
      setBusy(false);
      return;
    }
    const result = await send("POST", `/tech/jobs/${jobId}/complete`, {
      openForBusiness: open,
      takePayment,
    });
    if (result.ok) {
      router.push(
        takePayment ? routes.tech.pay(jobId) : routes.tech.done(jobId),
      );
      return;
    }
    setBusy(false);
    setError(result.error);
    const list = result.error.details.missing;
    if (Array.isArray(list)) setMissing(list as Missing[]);
  }

  const showPad = (role: "hauler" | "customer") => !signed[role] || redo[role];
  const unsigned = haulerSigns && showPad("hauler") && !drawn.hauler;

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.report(jobId)}>Back to report</Link>
        <h1>Sign and complete</h1>
        <span className="muted">
          {view.location.name}, job {view.job.number}
        </span>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-4">
          <span className="label">Summary</span>
          <span>
            {number(view.gallons.totalGallons)} gallons removed
            {traps > 0 && ` from ${plural(traps, "trap")}`}
          </span>
          <span>
            {resultQuestion &&
              `${
                view.report.result ??
                (typeof resultQuestion.answer === "string"
                  ? resultQuestion.answer
                  : "No result chosen yet")
              }. `}
            {plural(photos, "photo")} added.
          </span>
        </div>

        {haulerQuestion && (
          <>
            <label className="label" htmlFor={haulerId}>
              Hauler printed name
            </label>
            <input
              className="field"
              id={haulerId}
              value={hauler}
              maxLength={120}
              autoComplete="name"
              onChange={(event) => setHauler(event.target.value)}
            />
          </>
        )}
        {haulerSigns && (
          <>
            <span className="label">Hauler signature</span>
            <p className="muted">
              I certify that the pickup and service information above is
              accurate.
            </p>
            {showPad("hauler") ? (
              <SignaturePad
                ref={haulerPad}
                label="Hauler signature"
                onChange={(value) =>
                  setDrawn((current) => ({ ...current, hauler: value }))
                }
              />
            ) : (
              <SignedBox
                signature={signed.hauler}
                onRedo={() =>
                  setRedo((current) => ({ ...current, hauler: true }))
                }
              />
            )}
          </>
        )}

        <span className="label">
          Was the restaurant open during the service?
        </span>
        <Segmented label="Was the restaurant open during the service?" block>
          <SegmentedOption active={open === true} onClick={() => setOpen(true)}>
            Yes, open
          </SegmentedOption>
          <SegmentedOption
            active={open === false}
            onClick={() => setOpen(false)}
          >
            No, closed
          </SegmentedOption>
        </Segmented>

        {customerQuestion && (
          <>
            <label className="label" htmlFor={customerId}>
              Customer name
            </label>
            <input
              className="field"
              id={customerId}
              value={customer}
              maxLength={120}
              onChange={(event) => setCustomer(event.target.value)}
            />
          </>
        )}
        {customerSigns && (
          <>
            <span className="label">
              Customer acknowledgment
              {open === true
                ? ", needed: the restaurant is open"
                : ", optional"}
            </span>
            {showPad("customer") ? (
              <SignaturePad
                ref={customerPad}
                label="Customer signature"
                onChange={(value) =>
                  setDrawn((current) => ({ ...current, customer: value }))
                }
              />
            ) : (
              <SignedBox
                signature={signed.customer}
                onRedo={() =>
                  setRedo((current) => ({ ...current, customer: true }))
                }
              />
            )}
          </>
        )}
        {error && <Notice tone="error">{error.message}</Notice>}
        {missing.length > 0 && (
          <div className="card stack gap-4">
            <span className="label">Still missing</span>
            {missing.map((item) => (
              <Link
                key={item.key}
                href={
                  item.key === "customer_signature" ||
                  item.key === "hauler_signature"
                    ? routes.tech.sign(jobId)
                    : routes.tech.report(jobId, item.position)
                }
              >
                {item.position}. {item.text}
              </Link>
            ))}
          </div>
        )}
        <p className="muted">
          Completing locks the report. The service report goes to the customer
          after payment. Customer paying you now? Use Take payment.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          variant="secondary"
          disabled={busy || unsigned}
          onClick={() => void complete(true)}
          className="mobile__footer-side"
        >
          Take payment
        </Button>
        <Button
          disabled={busy || unsigned}
          onClick={() => void complete(false)}
          className="mobile__footer-main mobile__footer-main--even"
        >
          {busy ? "Completing" : "Complete job"}
        </Button>
      </footer>
    </>
  );
}

function SignedBox({
  signature,
  onRedo,
}: {
  signature: Signature | null;
  onRedo: () => void;
}) {
  if (!signature) return null;
  return (
    <div className="stack gap-4">
      {/* A signature from the API: next/image cannot load private files. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="signature-pad signature-image"
        src={fileUrl(signature.fileId)}
        alt={`Signature of ${signature.name}`}
      />
      <div className="spread">
        <span className="muted" style={{ fontSize: 13 }}>
          Signed by {signature.name}.
        </span>
        <button type="button" className="link-button" onClick={onRedo}>
          Sign again
        </button>
      </div>
    </div>
  );
}
