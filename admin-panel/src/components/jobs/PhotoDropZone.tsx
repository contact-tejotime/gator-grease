"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { Button, Icon, Notice, TextButton } from "@/components/ui";
import { cx } from "@/lib/cx";
import { PHOTO_STAGES, type PhotoStage } from "@/lib/forms";
import { shrinkPhoto, upload } from "@/lib/upload";

const PHOTO_TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif";

type Queued = {
  id: number;
  file: File;
  stage: PhotoStage;
  preview: string;
  state: "uploading" | "failed";
  error?: string;
};

/**
 * "Add photos from the office": drop photos or choose files, and say which
 * part of the report they belong to. For photos a customer emails in, or
 * taken on another phone. Each one is sent at once.
 */
export function PhotoDropZone({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<PhotoStage>("before");
  const [caption, setCaption] = useState("");
  const [queue, setQueue] = useState<Queued[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const stageId = useId();
  const captionId = useId();

  // Let go of the previews held in memory when the page closes.
  const latest = useRef(queue);
  useEffect(() => {
    latest.current = queue;
  }, [queue]);
  useEffect(
    () => () => {
      for (const item of latest.current) URL.revokeObjectURL(item.preview);
    },
    [],
  );

  async function send(item: Queued) {
    setQueue((current) =>
      current.map((queued) =>
        queued.id === item.id ? { ...queued, state: "uploading" } : queued,
      ),
    );
    const query = new URLSearchParams({ stage: item.stage });
    if (caption.trim()) query.set("caption", caption.trim());
    const small = await shrinkPhoto(item.file);
    const result = await upload(
      "POST",
      `/jobs/${jobId}/photos?${query}`,
      small,
      item.file.name,
    );
    if (result.ok) {
      URL.revokeObjectURL(item.preview);
      setQueue((current) => current.filter((queued) => queued.id !== item.id));
      setNotice(`${item.file.name} added under ${PHOTO_STAGES[item.stage]}.`);
      router.refresh();
    } else {
      setQueue((current) =>
        current.map((queued) =>
          queued.id === item.id
            ? { ...queued, state: "failed", error: result.error.message }
            : queued,
        ),
      );
    }
  }

  function add(files: FileList | null) {
    const chosen = [...(files ?? [])].filter((file) =>
      file.type.startsWith("image/"),
    );
    if (chosen.length === 0) return;
    setNotice(null);
    const added = chosen.map((file) => ({
      id: (counter.current += 1),
      file,
      stage,
      preview: URL.createObjectURL(file),
      state: "uploading" as const,
    }));
    setQueue((current) => [...current, ...added]);
    for (const item of added) void send(item);
  }

  function remove(item: Queued) {
    URL.revokeObjectURL(item.preview);
    setQueue((current) => current.filter((queued) => queued.id !== item.id));
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    add(event.dataTransfer.files);
  }

  return (
    <div className="stack">
      <label className="label" htmlFor={stageId}>
        File under
      </label>
      <select
        className="field"
        id={stageId}
        value={stage}
        onChange={(event) => setStage(event.target.value as PhotoStage)}
      >
        {Object.entries(PHOTO_STAGES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label className="label" htmlFor={captionId}>
        Caption, optional
      </label>
      <input
        className="field"
        id={captionId}
        value={caption}
        maxLength={120}
        onChange={(event) => setCaption(event.target.value)}
      />
      <div
        className={cx("dropzone", dragging && "is-dragging")}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <Icon name="upload" />
        <b>Drop photos here</b>
        <Button variant="secondary" onClick={() => fileInput.current?.click()}>
          Choose files
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={PHOTO_TYPES}
          multiple
          hidden
          aria-label="Choose photos to add"
          onChange={(event) => {
            add(event.target.files);
            // The same file can be chosen again after a failed try.
            event.target.value = "";
          }}
        />
      </div>
      {notice && <Notice tone="success">{notice}</Notice>}
      {queue.length > 0 && (
        <ul className="photo-queue" aria-label="Photos being added">
          {queue.map((item) => (
            <li key={item.id} className="photo-queue__item">
              {/* A preview of a file on this computer: next/image cannot load it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="photo-tile__picture"
                style={{ aspectRatio: "1 / 1", objectFit: "cover" }}
                src={item.preview}
                alt=""
              />
              <div className="grow">
                <b className="photo-queue__name">{item.file.name}</b>
                <span
                  className={cx(
                    "subline photo-tile__status",
                    item.state === "failed" ? "is-failed" : "is-uploading",
                  )}
                >
                  {item.state === "failed"
                    ? `Not added: ${item.error}`
                    : `Adding under ${PHOTO_STAGES[item.stage]}`}
                </span>
              </div>
              {item.state === "failed" && (
                <>
                  <TextButton
                    onClick={() => void send(item)}
                    aria-label={`Try ${item.file.name} again`}
                  >
                    Try again
                  </TextButton>
                  <TextButton
                    onClick={() => remove(item)}
                    aria-label={`Remove ${item.file.name}`}
                  >
                    Remove
                  </TextButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        For photos a customer emails in, or taken on another phone. JPG, PNG,
        WebP or HEIC. They go into the report, and are never replaced.
      </p>
    </div>
  );
}
