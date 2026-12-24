"use client";

import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import {
  Button,
  Grid,
  Icon,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { cx } from "@/lib/cx";
import { damageNoteComplete } from "@/lib/rules";
import type { DamageNote } from "@/lib/types";
import { PhotoThumb } from "./PhotoThumb";
import {
  type PickedPhoto,
  imageFilesOf,
  pickedPhotosFrom,
  uploadStatusText,
} from "./photoFiles";

type PhotoCaptureProps = {
  /** Photos already taken for this question. */
  initialPhotos: PickedPhoto[];
  /** The answer to "Damage already there?" so far. */
  initialDamage: Pick<DamageNote, "damageSeen" | "description">;
};

/**
 * A photo question of the service report on the technician's phone: take a
 * photo with the camera or pick one from the phone, see every photo with its
 * upload state, retake or delete one, and note damage that was already there.
 *
 * Choosing, showing, retaking and deleting work here. Nothing is sent yet:
 * a new photo stays "Waiting to upload" until the upload is wired where the
 * comments say.
 */
export function PhotoCapture({
  initialPhotos,
  initialDamage,
}: PhotoCaptureProps) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [selectedId, setSelectedId] = useState<string>();
  const [damageSeen, setDamageSeen] = useState(initialDamage.damageSeen);
  const [description, setDescription] = useState(
    initialDamage.description ?? "",
  );
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const retakeInput = useRef<HTMLInputElement>(null);
  const descriptionId = useId();

  // The pictures shown from the phone are held in memory until they are let
  // go. Let go of whatever is left when the screen closes.
  const latestPhotos = useRef(photos);
  useEffect(() => {
    latestPhotos.current = photos;
  }, [photos]);
  useEffect(
    () => () => {
      for (const photo of latestPhotos.current) release(photo);
    },
    [],
  );

  const selected = photos.find((photo) => photo.id === selectedId);

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = imageFilesOf(event.target.files);
    // Lets the technician choose the same file again later.
    event.target.value = "";
    if (files.length === 0) return;
    const added = pickedPhotosFrom(
      files,
      (index) => `Photo ${photos.length + index + 1}`,
    );
    setPhotos((current) => [...current, ...added]);
    // Wire the upload here: make each file smaller (photoUploadSize in
    // lib/rules.ts), send it with the time, the place and the technician,
    // and move its photo through "uploading" to "uploaded". Keep the file on
    // the phone and try again when there is no signal.
  }

  function retakeSelected(event: ChangeEvent<HTMLInputElement>) {
    const [file] = imageFilesOf(event.target.files);
    event.target.value = "";
    if (!file || !selected) return;
    const [replacement] = pickedPhotosFrom([file], () => selected.caption);
    release(selected);
    setPhotos((current) =>
      current.map((photo) =>
        photo.id === selected.id ? { ...replacement, id: photo.id } : photo,
      ),
    );
    setSelectedId(undefined);
    // Wire the upload here too: the new file replaces the old photo.
  }

  function deleteSelected() {
    if (!selected) return;
    release(selected);
    setPhotos((current) => current.filter((photo) => photo !== selected));
    setSelectedId(undefined);
    // Wire the delete here when the photo is already on the server.
  }

  return (
    <>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <Button
          onClick={() => cameraInput.current?.click()}
          style={{ flex: 1.2, minHeight: 54, fontSize: 16 }}
        >
          <Icon name="camera" /> Take photo
        </Button>
        <Button
          variant="secondary"
          onClick={() => libraryInput.current?.click()}
          style={{ flex: 1, minHeight: 54 }}
        >
          From phone
        </Button>
      </div>
      {/* capture opens the camera on the back of the phone straight away. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={addPhotos}
      />
      <input
        ref={libraryInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={addPhotos}
      />
      <input
        ref={retakeInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={retakeSelected}
      />
      <Grid columns={3} gap={8}>
        {photos.map((photo) => (
          <button
            key={photo.id}
            type="button"
            className={cx(
              "photo-tile",
              photo.id === selectedId && "is-selected",
            )}
            aria-pressed={photo.id === selectedId}
            onClick={() =>
              setSelectedId(photo.id === selectedId ? undefined : photo.id)
            }
          >
            <PhotoThumb photo={photo} ratio="1 / 1" />
            <b>{photo.caption}</b>
            <span className={`photo-tile__status is-${photo.status}`}>
              {uploadStatusText(photo)}
            </span>
          </button>
        ))}
      </Grid>
      {selected ? (
        <div className="row" role="group" aria-label={selected.caption}>
          <Button
            variant="secondary"
            onClick={() => retakeInput.current?.click()}
            style={{ flex: 1 }}
          >
            Retake
          </Button>
          <Button
            variant="secondary"
            onClick={deleteSelected}
            style={{ flex: 1 }}
          >
            Delete
          </Button>
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 13 }}>
          {photos.length > 0
            ? "Tap a photo to view, retake or delete it."
            : "No photos yet. Take at least one of each trap."}
        </p>
      )}
      <span className="label">Damage already there?</span>
      <Segmented label="Damage already there?" block>
        <SegmentedOption
          active={!damageSeen}
          onClick={() => setDamageSeen(false)}
        >
          No damage
        </SegmentedOption>
        <SegmentedOption
          active={damageSeen}
          onClick={() => setDamageSeen(true)}
        >
          Yes, damage seen
        </SegmentedOption>
      </Segmented>
      {damageSeen && (
        <>
          <label className="label" htmlFor={descriptionId}>
            What and where
          </label>
          <input
            className="field"
            id={descriptionId}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          {!damageNoteComplete({ damageSeen, description }) && (
            <p className="muted" style={{ fontSize: 13 }} role="status">
              Say what the damage is and where, so the office can show it later.
            </p>
          )}
        </>
      )}
    </>
  );
}

/** Lets go of the picture a photo was showing from the phone. */
function release(photo: PickedPhoto) {
  if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
}
