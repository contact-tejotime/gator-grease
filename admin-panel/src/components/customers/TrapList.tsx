"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  FileButton,
  Notice,
  Photo,
  PictureSlot,
  Pill,
  TextButton,
} from "@/components/ui";
import { trapKind, type Trap } from "@/lib/customers";
import { number } from "@/lib/format";
import { shrinkPhoto, upload } from "@/lib/upload";
import { useAction } from "@/lib/useAction";
import { TrapFields } from "./TrapFields";

type Open =
  | { kind: "add" }
  | { kind: "edit"; trap: Trap }
  | { kind: "remove"; trap: Trap };

/** The traps of a saved location, each with its photo. */
export function TrapList({
  locationId,
  traps,
}: {
  locationId: string;
  traps: Trap[];
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const close = () => setOpen(null);

  async function savePhoto(trap: Trap, file: File) {
    setUploading(trap.id);
    setPhotoError(null);
    const result = await upload(
      "PUT",
      `/traps/${trap.id}/photo`,
      await shrinkPhoto(file),
      `trap-${trap.number}.jpg`,
    );
    setUploading(null);
    if (!result.ok) setPhotoError(result.error.message);
    router.refresh();
  }

  const editing = open?.kind === "edit" ? open.trap : undefined;
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Traps</h2>
        {traps.length < 8 && (
          <Button variant="secondary" onClick={() => setOpen({ kind: "add" })}>
            Add trap
          </Button>
        )}
      </div>
      {(error || photoError) && (
        <Notice tone="error">{photoError ?? error?.message}</Notice>
      )}
      {traps.length === 0 && (
        <p className="muted">
          No traps yet. The size of the traps decides the price of a cleaning.
        </p>
      )}
      {traps.map((trap) => (
        <div key={trap.id} className="row trap-row">
          {trap.photoFileId ? (
            <Photo
              fileId={trap.photoFileId}
              alt={`Trap ${trap.number}, ${trap.position ?? "position not noted"}`}
            />
          ) : (
            <PictureSlot label={`Trap ${trap.number} photo`} width={120} />
          )}
          <div className="stack gap-4 grow">
            <b>
              Trap {trap.number}: {trapKind(trap.kind)},{" "}
              {number(trap.capacityGallons)} gal
            </b>
            <span className="muted">
              {trap.position ?? "Position not noted"}
            </span>
            {trap.capacityEstimated && (
              <span>
                <Pill tone="amber">Size is an estimate</Pill>
              </span>
            )}
            <span className="row">
              <TextButton
                aria-label={`Edit trap ${trap.number}`}
                onClick={() => setOpen({ kind: "edit", trap })}
              >
                Edit
              </TextButton>
              <TextButton
                aria-label={`Remove trap ${trap.number}`}
                onClick={() => setOpen({ kind: "remove", trap })}
              >
                Remove
              </TextButton>
              <FileButton
                accept="image/*"
                disabled={uploading !== null}
                aria-label={`Photo of trap ${trap.number}`}
                onFiles={([file]) => file && void savePhoto(trap, file)}
              >
                {uploading === trap.id
                  ? "Uploading"
                  : trap.photoFileId
                    ? "New photo"
                    : "Add photo"}
              </FileButton>
            </span>
          </div>
        </div>
      ))}

      {(open?.kind === "add" || open?.kind === "edit") && (
        <Dialog
          title={editing ? `Edit trap ${editing.number}` : "Add trap"}
          onClose={close}
        >
          <ApiForm
            method={editing ? "PATCH" : "POST"}
            path={
              editing
                ? `/traps/${editing.id}`
                : `/locations/${locationId}/traps`
            }
            body={(form) => ({
              kind: form.text("kind"),
              capacityGallons: form.number("capacityGallons"),
              capacityEstimated: form.checked("capacityEstimated"),
              position: form.text("position"),
            })}
            submitLabel="Save"
            actions={
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
            }
            onSaved={() => {
              close();
              router.refresh();
            }}
          >
            {(errors) => <TrapFields trap={editing} errors={errors} />}
          </ApiForm>
        </Dialog>
      )}

      {open?.kind === "remove" && (
        <Dialog title={`Remove trap ${open.trap.number}?`} onClose={close}>
          <p>Old reports and manifests keep it. New jobs do not list it.</p>
          <div className="row">
            <Button
              className="btn--danger"
              disabled={busy}
              onClick={() =>
                void run("DELETE", `/traps/${open.trap.id}`).then(close)
              }
            >
              Remove trap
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
