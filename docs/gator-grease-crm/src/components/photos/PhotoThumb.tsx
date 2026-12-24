"use client";

import { useState } from "react";
import type { PickedPhoto } from "./photoFiles";

type PhotoThumbProps = {
  photo: PickedPhoto;
  /** Width to height, for example "1 / 1". */
  ratio: string;
};

/**
 * The picture of a photo tile. A photo that is still on the device is shown
 * from the device; a sample photo of the design, or a file the browser cannot
 * display (HEIC outside Safari), shows its name on the gray slot instead.
 */
export function PhotoThumb({ photo, ratio }: PhotoThumbProps) {
  const [failedUrl, setFailedUrl] = useState<string>();

  if (photo.previewUrl && photo.previewUrl !== failedUrl) {
    return (
      // A preview of a file on this device: next/image cannot load a blob address.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="photo-tile__picture"
        style={{ aspectRatio: ratio }}
        src={photo.previewUrl}
        alt={photo.caption}
        onError={() => setFailedUrl(photo.previewUrl)}
      />
    );
  }

  return (
    <span
      className="photo-tile__picture picture-slot"
      style={{ aspectRatio: ratio }}
    >
      {photo.previewUrl
        ? (photo.fileName ?? photo.caption)
        : (photo.placeholder ?? photo.caption)}
    </span>
  );
}
