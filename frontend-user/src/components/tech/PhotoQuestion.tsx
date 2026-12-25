"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Button,
  CheckField,
  fileUrl,
  Grid,
  Icon,
  Notice,
  Segmented,
  SegmentedOption,
} from "@/components/ui";
import { cx } from "@/lib/cx";
import type { DamageNote, ReportPhoto, ReportQuestion } from "@/lib/report";
import { send } from "@/lib/send";
import { shrinkPhoto, uploadWithProgress } from "@/lib/upload";

/** A photo on this screen: sent, on its way, or waiting for a signal. */
type Tile = {
  id: string;
  photo: ReportPhoto | null;
  preview: string | null;
  file: Blob | null;
  takenAt: string;
  status: "uploaded" | "uploading" | "waiting" | "failed";
  progress: number;
  error?: string;
  /** The photo this one replaces once it is sent. */
  replaces?: string;
};

type PhotoQuestionProps = {
  jobId: string;
  question: ReportQuestion;
  photos: ReportPhoto[];
  /** Asked for the before and after photos. */
  damage: DamageNote | null;
  locked: boolean;
  onPhotos: (photos: ReportPhoto[]) => void;
  onDamage: (note: DamageNote | null) => void;
};

const tileOf = (photo: ReportPhoto): Tile => ({
  id: photo.id,
  photo,
  preview: null,
  file: null,
  takenAt: photo.takenAt,
  status: "uploaded",
  progress: 100,
});

/** Where the phone is, when it says so within a few seconds. Never asked twice. */
let place: Promise<GeolocationCoordinates | null> | null = null;
function whereAmI(): Promise<GeolocationCoordinates | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  place ??= new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      () => resolve(null),
      { timeout: 5000, maximumAge: 10 * 60_000 },
    );
  });
  return place;
}

/**
 * A photo question of the service report: take photos or pick them from the
 * phone, see each one upload, retake or delete one, and say whether there
 * was damage. Photos wait on the phone and send again while the page is open.
 */
export function PhotoQuestion({
  jobId,
  question,
  photos,
  damage,
  locked,
  onPhotos,
  onDamage,
}: PhotoQuestionProps) {
  const [tiles, setTiles] = useState<Tile[]>(() => photos.map(tileOf));
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState({
    damageSeen: damage?.damageSeen ?? null,
    description: damage?.description ?? "",
    photoIds: damage?.photoIds ?? [],
  });
  const [noteError, setNoteError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const retake = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const descriptionId = useId();
  const asksDamage = question.stage === "before" || question.stage === "after";

  // Tell the report about every photo that is on the server.
  const latest = useRef(tiles);
  useEffect(() => {
    latest.current = tiles;
  }, [tiles]);
  const reported = useRef(onPhotos);
  useEffect(() => {
    reported.current = onPhotos;
  }, [onPhotos]);
  useEffect(() => {
    reported.current(
      tiles.flatMap((tile) =>
        tile.status === "uploaded" && tile.photo ? [tile.photo] : [],
      ),
    );
  }, [tiles]);

  // Let go of the pictures held in memory when the screen closes.
  useEffect(
    () => () => {
      for (const tile of latest.current) {
        if (tile.preview) URL.revokeObjectURL(tile.preview);
      }
    },
    [],
  );

  // Photos that waited for a signal go again: when it is back, and every
  // 15 seconds while this screen is open.
  useEffect(() => {
    const again = () => {
      for (const tile of latest.current) {
        if (tile.status === "waiting") void sendTile(tile);
      }
    };
    window.addEventListener("online", again);
    const timer = window.setInterval(again, 15_000);
    return () => {
      window.removeEventListener("online", again);
      window.clearInterval(timer);
    };
    // sendTile only reads refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = (id: string, change: Partial<Tile>) =>
    setTiles((current) =>
      current.map((tile) => (tile.id === id ? { ...tile, ...change } : tile)),
    );

  async function sendTile(tile: Tile) {
    if (!tile.file) return;
    patch(tile.id, { status: "uploading", progress: 0, error: undefined });
    const query = new URLSearchParams({
      questionId: question.id,
      takenAt: tile.takenAt,
    });
    const coords = await whereAmI();
    if (coords) {
      query.set("latitude", coords.latitude.toFixed(6));
      query.set("longitude", coords.longitude.toFixed(6));
    }
    const result = await uploadWithProgress<{ photo: ReportPhoto }>(
      "POST",
      `/tech/jobs/${jobId}/photos?${query}`,
      tile.file,
      `${question.text}.jpg`,
      (progress) => patch(tile.id, { progress }),
    );
    if (result.ok) {
      patch(tile.id, {
        status: "uploaded",
        photo: result.data.photo,
        file: null,
        progress: 100,
      });
      // A retake: the old photo goes once the new one is safe.
      if (tile.replaces) {
        const old = latest.current.find((item) => item.id === tile.replaces);
        if (old?.photo) await send("DELETE", `/tech/photos/${old.photo.id}`);
        setTiles((current) =>
          current.filter((item) => item.id !== tile.replaces),
        );
      }
    } else if (result.error.code === "offline") {
      patch(tile.id, { status: "waiting" });
    } else {
      patch(tile.id, { status: "failed", error: result.error.message });
    }
  }

  async function add(files: File[], replaces?: string) {
    const chosen = files.filter((file) => file.type.startsWith("image/"));
    for (const file of chosen) {
      counter.current += 1;
      const tile: Tile = {
        id: `local-${counter.current}`,
        photo: null,
        preview: URL.createObjectURL(file),
        file: null,
        takenAt: new Date().toISOString(),
        status: "uploading",
        progress: 0,
        replaces,
      };
      setTiles((current) => [...current, tile]);
      // Smaller first, so it goes through on a weak signal.
      const small = await shrinkPhoto(file);
      const ready = { ...tile, file: small };
      patch(tile.id, { file: small });
      void sendTile(ready);
    }
  }

  async function remove(tile: Tile) {
    setSelected(null);
    if (tile.photo) {
      patch(tile.id, { status: "uploading", progress: 100 });
      const result = await send("DELETE", `/tech/photos/${tile.photo.id}`);
      if (!result.ok) {
        patch(tile.id, { status: "uploaded" });
        setNoteError(result.error.message);
        return;
      }
    }
    if (tile.preview) URL.revokeObjectURL(tile.preview);
    setTiles((current) => current.filter((item) => item.id !== tile.id));
  }

  async function saveNote(next: typeof note) {
    setNote(next);
    setNoteError(null);
    if (next.damageSeen === null || !question.stage || !asksDamage) return;
    if (next.damageSeen && !next.description.trim()) return;
    const result = await send<{ damage: DamageNote }>(
      "PUT",
      `/tech/jobs/${jobId}/damage-notes/${question.stage}`,
      {
        damageSeen: next.damageSeen,
        description: next.damageSeen ? next.description.trim() : null,
        photoIds: next.damageSeen
          ? next.photoIds.filter((id) =>
              latest.current.some((tile) => tile.photo?.id === id),
            )
          : [],
      },
    );
    if (result.ok) onDamage(result.data.damage);
    else setNoteError(result.error.message);
  }

  const chosen = tiles.find((tile) => tile.id === selected);
  const sent = tiles.filter((tile) => tile.photo);

  return (
    <>
      {!locked && (
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <Button
            onClick={() => camera.current?.click()}
            style={{ flex: 1.2, minHeight: 54, fontSize: 16 }}
          >
            <Icon name="camera" /> Take photo
          </Button>
          <Button
            variant="secondary"
            onClick={() => library.current?.click()}
            style={{ flex: 1, minHeight: 54 }}
          >
            From phone
          </Button>
        </div>
      )}
      {/* capture opens the camera on the back of the phone straight away. */}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Take a photo"
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <input
        ref={library}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Choose photos from the phone"
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <input
        ref={retake}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Retake the photo"
        onChange={(event) => {
          const old = chosen;
          setSelected(null);
          if (old)
            void add([...(event.target.files ?? [])].slice(0, 1), old.id);
          event.target.value = "";
        }}
      />
      {tiles.length > 0 && (
        <Grid columns={3} gap={8}>
          {tiles.map((tile, index) => (
            <button
              key={tile.id}
              type="button"
              className={cx(
                "photo-tile",
                tile.id === selected && "is-selected",
              )}
              aria-pressed={tile.id === selected}
              disabled={locked}
              onClick={() => setSelected(tile.id === selected ? null : tile.id)}
            >
              {/* Pictures from the phone or the API: next/image cannot load them. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="photo-tile__picture"
                style={{ aspectRatio: "1 / 1" }}
                src={
                  tile.preview ?? (tile.photo ? fileUrl(tile.photo.fileId) : "")
                }
                alt={tile.photo?.caption ?? `Photo ${index + 1}`}
              />
              <b>{tile.photo?.caption ?? `Photo ${index + 1}`}</b>
              <span
                className={`photo-tile__status is-${tile.status === "waiting" ? "failed" : tile.status}`}
              >
                {tile.status === "uploaded"
                  ? "Uploaded"
                  : tile.status === "uploading"
                    ? `Uploading ${tile.progress}%`
                    : tile.status === "waiting"
                      ? "Waiting for signal"
                      : "Not sent"}
              </span>
            </button>
          ))}
        </Grid>
      )}
      {chosen && !locked ? (
        <div className="stack gap-6" role="group" aria-label="Selected photo">
          {chosen.status === "failed" && (
            <Notice tone="error">{chosen.error}</Notice>
          )}
          <div className="row">
            {chosen.status === "failed" && (
              <Button
                variant="secondary"
                style={{ flex: 1 }}
                onClick={() => void sendTile(chosen)}
              >
                Try again
              </Button>
            )}
            <Button
              variant="secondary"
              style={{ flex: 1 }}
              onClick={() => retake.current?.click()}
            >
              Retake
            </Button>
            <Button
              variant="secondary"
              style={{ flex: 1 }}
              onClick={() => void remove(chosen)}
            >
              Delete
            </Button>
          </div>
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 13 }}>
          {locked
            ? "The report is signed: photos are locked."
            : tiles.length > 0
              ? "Tap a photo to retake or delete it."
              : "No photos yet. Take at least one of each trap."}
        </p>
      )}
      {asksDamage && (
        <>
          <span className="label">
            {question.stage === "before"
              ? "Damage already there?"
              : "Any damage after cleaning?"}
          </span>
          <Segmented
            label={
              question.stage === "before"
                ? "Damage already there?"
                : "Any damage after cleaning?"
            }
            block
          >
            <SegmentedOption
              active={note.damageSeen === false}
              onClick={() =>
                !locked && void saveNote({ ...note, damageSeen: false })
              }
            >
              No damage
            </SegmentedOption>
            <SegmentedOption
              active={note.damageSeen === true}
              onClick={() =>
                !locked && void saveNote({ ...note, damageSeen: true })
              }
            >
              Yes, damage seen
            </SegmentedOption>
          </Segmented>
          {note.damageSeen && (
            <>
              <label className="label" htmlFor={descriptionId}>
                What and where
              </label>
              <input
                className="field"
                id={descriptionId}
                value={note.description}
                disabled={locked}
                maxLength={1000}
                onChange={(event) =>
                  setNote({ ...note, description: event.target.value })
                }
                onBlur={() => void saveNote(note)}
              />
              {!note.description.trim() && (
                <p className="muted" style={{ fontSize: 13 }} role="status">
                  Say what the damage is and where, so the office can show it
                  later.
                </p>
              )}
              {sent.length > 0 && (
                <fieldset className="stack gap-6 plain-fieldset">
                  <legend className="label">Shown in</legend>
                  {sent.map((tile, index) => (
                    <CheckField
                      key={tile.id}
                      disabled={locked}
                      checked={note.photoIds.includes(tile.photo?.id ?? "")}
                      onChange={(event) => {
                        const id = tile.photo?.id ?? "";
                        void saveNote({
                          ...note,
                          photoIds: event.target.checked
                            ? [...note.photoIds, id]
                            : note.photoIds.filter((item) => item !== id),
                        });
                      }}
                    >
                      Photo {index + 1}
                    </CheckField>
                  ))}
                </fieldset>
              )}
            </>
          )}
          {noteError && <Notice tone="error">{noteError}</Notice>}
        </>
      )}
    </>
  );
}
