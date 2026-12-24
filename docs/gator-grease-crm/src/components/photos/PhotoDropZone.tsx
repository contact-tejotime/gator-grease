"use client";

import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button, Icon, TextButton } from "@/components/ui";
import { cx } from "@/lib/cx";
import type { PhotoStage } from "@/lib/types";
import { PhotoThumb } from "./PhotoThumb";
import {
  PHOTO_FILE_TYPES,
  PHOTO_STAGES,
  type PickedPhoto,
  imageFilesOf,
  pickedPhotosFrom,
} from "./photoFiles";

type QueuedPhoto = PickedPhoto & { stage: PhotoStage };

/**
 * "Add photos from the office" on the job card: drop photos or choose files,
 * and say which part of the report they belong to. For photos a customer
 * emails in, or taken on another phone.
 *
 * Dropping, choosing and removing work here. Nothing is sent yet: the photos
 * wait in the list until the upload is wired where the comment says.
 */
export function PhotoDropZone() {
  const [stage, setStage] = useState<PhotoStage>("before");
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const stageId = useId();

  // Let go of the pictures held in memory when the page closes.
  const latestQueue = useRef(queue);
  useEffect(() => {
    latestQueue.current = queue;
  }, [queue]);
  useEffect(
    () => () => {
      for (const photo of latestQueue.current) release(photo);
    },
    [],
  );

  function add(files: FileList | null) {
    const added = pickedPhotosFrom(imageFilesOf(files), () =>
      stageLabel(stage),
    ).map((photo) => ({ ...photo, stage }));
    if (added.length === 0) return;
    setQueue((current) => [...current, ...added]);
    // Wire the upload here: send each file with the job, the stage and the
    // name of the person adding it, then show it in its section of this page.
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    add(event.target.files);
    // Lets the same file be chosen again later.
    event.target.value = "";
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    add(event.dataTransfer.files);
  }

  function remove(photo: QueuedPhoto) {
    release(photo);
    setQueue((current) => current.filter((queued) => queued !== photo));
  }

  return (
    <div className="stack">
      <div
        className={cx("dropzone", dragging && "is-dragging")}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={dropFiles}
      >
        <Icon name="upload" />
        <b>Drop photos here</b>
        <Button variant="secondary" onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={PHOTO_FILE_TYPES}
          multiple
          hidden
          onChange={chooseFiles}
        />
      </div>
      <label className="label" htmlFor={stageId}>
        File under
      </label>
      <select
        className="field"
        id={stageId}
        value={stage}
        onChange={(event) => setStage(event.target.value as PhotoStage)}
      >
        {PHOTO_STAGES.map((option) => (
          <option key={option.stage} value={option.stage}>
            {option.label}
          </option>
        ))}
      </select>
      {queue.length > 0 && (
        <ul className="photo-queue" aria-label="Photos waiting to be added">
          {queue.map((photo) => (
            <li key={photo.id} className="photo-queue__item">
              <PhotoThumb photo={photo} ratio="1 / 1" />
              <div className="grow">
                <b className="photo-queue__name">{photo.fileName}</b>
                <span className="subline">
                  {stageLabel(photo.stage)}. Waiting to upload.
                </span>
              </div>
              <TextButton
                onClick={() => remove(photo)}
                aria-label={`Remove ${photo.fileName}`}
              >
                Remove
              </TextButton>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        For photos a customer emails in, or taken on another phone. JPG, PNG or
        HEIC.
      </p>
    </div>
  );
}

function stageLabel(stage: PhotoStage): string {
  return PHOTO_STAGES.find((option) => option.stage === stage)?.label ?? "";
}

/** Lets go of the picture a photo was showing from this computer. */
function release(photo: PickedPhoto) {
  if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
}
