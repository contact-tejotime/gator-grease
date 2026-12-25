"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Button, FileButton, fileUrl, Notice } from "@/components/ui";
import { number } from "@/lib/format";
import type { TechLoad, TechLoadAnswer } from "@/lib/loads";
import { routes } from "@/lib/routes";
import { send, type ApiFailure } from "@/lib/send";
import { shrinkPhoto, upload } from "@/lib/upload";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";

type Role = "hauler" | "operator";

const problem = (message: string): ApiFailure => ({
  code: "check",
  message,
  fields: {},
  details: {},
});

/**
 * Technician 6. The disposal run: what the facility received, the ticket,
 * and both signatures. It fills part C of every manifest on the load.
 */
export function DisposalRun({
  answer,
  technicianName,
  today,
}: {
  answer: TechLoadAnswer;
  technicianName: string;
  today: string;
}) {
  const router = useRouter();
  const { load, facility } = answer;
  const saved = load.disposal;
  const [disposedOn, setDisposedOn] = useState(saved?.disposedOn ?? today);
  const [received, setReceived] = useState(
    saved?.gallonsReceived === null || saved?.gallonsReceived === undefined
      ? ""
      : String(saved.gallonsReceived),
  );
  const [ticket, setTicket] = useState(saved?.ticketNumber ?? "");
  const [operator, setOperator] = useState(saved?.operatorName ?? "");
  const [hauler, setHauler] = useState(saved?.haulerName ?? technicianName);
  const [note, setNote] = useState(saved?.note ?? "");
  const [photo, setPhoto] = useState(saved?.ticketPhotoFileId ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [signed, setSigned] = useState({
    hauler: saved?.haulerSignatureFileId ?? null,
    operator: saved?.operatorSignatureFileId ?? null,
  });
  const [drawn, setDrawn] = useState({ hauler: false, operator: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const haulerPad = useRef<SignaturePadHandle>(null);
  const operatorPad = useRef<SignaturePadHandle>(null);
  const ids = {
    date: useId(),
    received: useId(),
    ticket: useId(),
    operator: useId(),
    hauler: useId(),
    note: useId(),
  };

  const gallons = received.trim() === "" ? null : Number(received);
  const gap =
    gallons !== null && Number.isFinite(gallons)
      ? load.collectedGallons - gallons
      : 0;

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    const result = await upload<TechLoadAnswer>(
      "PUT",
      `/tech/loads/${load.id}/ticket-photo`,
      await shrinkPhoto(file),
      file.name,
    );
    setPhotoBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPhoto(result.data.load.disposal?.ticketPhotoFileId ?? null);
  }

  async function saveSignature(role: Role, name: string) {
    const pad = role === "hauler" ? haulerPad : operatorPad;
    const picture = await pad.current?.picture();
    if (!picture) return true;
    const result = await upload<TechLoadAnswer>(
      "PUT",
      `/tech/loads/${load.id}/signatures/${role}?name=${encodeURIComponent(name.trim())}`,
      picture,
      `${role} signature.png`,
    );
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    const disposal = result.data.load.disposal;
    setSigned({
      hauler: disposal?.haulerSignatureFileId ?? null,
      operator: disposal?.operatorSignatureFileId ?? null,
    });
    setDrawn((current) => ({ ...current, [role]: false }));
    return true;
  }

  async function save() {
    setError(null);
    if (gallons === null) {
      setError(problem("Type the gallons the facility received."));
      return;
    }
    if (!photo) {
      setError(problem("Take a photo of the ticket."));
      return;
    }
    if (!hauler.trim() || !operator.trim()) {
      setError(problem("Type both printed names."));
      return;
    }
    if (
      (!signed.hauler && !drawn.hauler) ||
      (!signed.operator && !drawn.operator)
    ) {
      setError(problem("Both you and the facility operator sign."));
      return;
    }
    setBusy(true);
    const ready =
      (await saveSignature("hauler", hauler)) &&
      (await saveSignature("operator", operator));
    if (!ready) {
      setBusy(false);
      return;
    }
    const result = await send("PUT", `/tech/loads/${load.id}/disposal`, {
      disposedOn,
      gallonsReceived: gallons,
      ticketNumber: ticket,
      operatorName: operator,
      note: note.trim() || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  const fieldError = (name: string) =>
    error?.fields[name] ? (
      <span className="field-note field-note--error">{error.fields[name]}</span>
    ) : null;

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>Disposal run</h1>
        <span className="muted">
          Load {load.label}, {load.truck.name}
        </span>
      </header>
      <main className="mobile__body">
        <div className="card stack gap-4">
          <span className="label">On the truck</span>
          <b className="text-lg">
            {number(load.collectedGallons)} gallons collected
          </b>
          <span className="muted">
            From {load.pickups.length}{" "}
            {load.pickups.length === 1 ? "pickup" : "pickups"}. Facility:{" "}
            {facility?.name ?? "not set yet, ask the office"}.
          </span>
        </div>

        <label className="label" htmlFor={ids.date}>
          Date of disposal
        </label>
        <input
          className="field"
          id={ids.date}
          type="date"
          value={disposedOn}
          max={today}
          onChange={(event) => setDisposedOn(event.target.value)}
        />
        {fieldError("disposedOn")}

        <label className="label" htmlFor={ids.received}>
          Gallons received, from the ticket
        </label>
        <input
          className="field"
          id={ids.received}
          inputMode="numeric"
          value={received}
          onChange={(event) =>
            setReceived(event.target.value.replace(/[^0-9]/g, ""))
          }
        />
        {fieldError("gallonsReceived")}
        {gap !== 0 && gallons !== null && (
          <Notice tone="info">
            {gap > 0
              ? `${number(gap)} gallons less than collected.`
              : `${number(-gap)} gallons more than collected.`}{" "}
            Add a note if you know why.
          </Notice>
        )}

        <label className="label" htmlFor={ids.ticket}>
          Ticket number
        </label>
        <input
          className="field"
          id={ids.ticket}
          value={ticket}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => setTicket(event.target.value)}
        />
        {fieldError("ticketNumber")}

        <span className="label">Photo of the ticket</span>
        {photo && (
          // A photo from the API: next/image cannot load private files.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="ticket-photo"
            src={fileUrl(photo)}
            alt={`Ticket of load ${load.label}`}
          />
        )}
        <FileButton
          accept="image/jpeg,image/png,image/webp"
          camera
          block
          disabled={photoBusy}
          onFiles={(files) => void addPhoto(files[0])}
        >
          {photoBusy
            ? "Adding photo"
            : photo
              ? "Take the photo again"
              : "Take a photo of the ticket"}
        </FileButton>

        <label className="label" htmlFor={ids.hauler}>
          Your printed name
        </label>
        <input
          className="field"
          id={ids.hauler}
          value={hauler}
          maxLength={120}
          autoComplete="name"
          onChange={(event) => setHauler(event.target.value)}
        />
        <SignatureSlot
          role="hauler"
          label="Your signature"
          fileId={signed.hauler}
          pad={haulerPad}
          onRedo={() => setSigned((current) => ({ ...current, hauler: null }))}
          onDrawn={(value) =>
            setDrawn((current) => ({ ...current, hauler: value }))
          }
        />

        <label className="label" htmlFor={ids.operator}>
          Facility operator, printed name
        </label>
        <input
          className="field"
          id={ids.operator}
          value={operator}
          maxLength={120}
          onChange={(event) => setOperator(event.target.value)}
        />
        {fieldError("operatorName")}
        <SignatureSlot
          role="operator"
          label="Facility operator signature"
          fileId={signed.operator}
          pad={operatorPad}
          onRedo={() =>
            setSigned((current) => ({ ...current, operator: null }))
          }
          onDrawn={(value) =>
            setDrawn((current) => ({ ...current, operator: value }))
          }
        />

        <label className="label" htmlFor={ids.note}>
          Note, optional
        </label>
        <textarea
          className="field"
          id={ids.note}
          rows={3}
          value={note}
          maxLength={1000}
          onChange={(event) => setNote(event.target.value)}
        />
        {error && <Notice tone="error">{error.message}</Notice>}
        <p className="muted">
          Saving fills the disposal part of every manifest on this load. The
          office then checks the gallons and closes the load.
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          block
          disabled={busy || photoBusy}
          onClick={() => void save()}
          style={{ minHeight: 54, fontSize: 16 }}
        >
          {busy ? "Saving" : "Save disposal"}
        </Button>
      </footer>
    </>
  );
}

function SignatureSlot({
  role,
  label,
  fileId,
  pad,
  onRedo,
  onDrawn,
}: {
  role: Role;
  label: string;
  fileId: string | null;
  pad: React.RefObject<SignaturePadHandle | null>;
  onRedo: () => void;
  onDrawn: (drawn: boolean) => void;
}) {
  return (
    <>
      <span className="label">{label}</span>
      {fileId ? (
        <div className="stack gap-4">
          {/* A signature from the API: next/image cannot load private files. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="signature-pad signature-image"
            src={fileUrl(fileId)}
            alt={label}
          />
          <button type="button" className="link-button" onClick={onRedo}>
            Sign again
          </button>
        </div>
      ) : (
        <SignaturePad key={role} ref={pad} label={label} onChange={onDrawn} />
      )}
    </>
  );
}

/** After saving: what went on the manifests. */
export function DisposalSaved({ load }: { load: TechLoad }) {
  const disposal = load.disposal;
  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.today}>Back to today</Link>
        <h1>Disposal saved</h1>
        <span className="muted">
          Load {load.label}, {load.truck.name}
        </span>
      </header>
      <main className="mobile__body">
        <Notice tone="success">
          The disposal part of every manifest on this load is filled in. The
          office checks the gallons and closes the load.
        </Notice>
        <div className="card stack gap-4">
          <span>
            {number(load.collectedGallons)} gallons collected,{" "}
            {disposal?.gallonsReceived === null ||
            disposal?.gallonsReceived === undefined
              ? "none recorded"
              : `${number(disposal.gallonsReceived)} received`}
            .
          </span>
          <span className="muted">
            Ticket {disposal?.ticketNumber ?? "not recorded"}.{" "}
            {load.signed ? "Signed by both." : "Not signed by both yet."}
          </span>
        </div>
      </main>
      <footer className="mobile__footer">
        <Button href={routes.tech.today} block>
          Back to today
        </Button>
      </footer>
    </>
  );
}
