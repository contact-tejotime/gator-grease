import type { PhotoStage, PhotoUploadStatus } from "@/lib/types";

/** What the office can add from a computer. Phones send what the camera gives. */
export const PHOTO_FILE_TYPES = "image/jpeg,image/png,image/heic,image/heif";

/** The photo questions of the service report, in the order they are asked. */
export const PHOTO_STAGES: Array<{ stage: PhotoStage; label: string }> = [
  { stage: "before", label: "Before cleaning" },
  { stage: "after", label: "After cleaning" },
  { stage: "work_area", label: "Completed work area" },
  { stage: "other", label: "Other, not printed in the report" },
];

/** A photo as the pickers hold it before the server has it. */
export type PickedPhoto = {
  id: string;
  caption: string;
  status: PhotoUploadStatus;
  /** 0 to 100 while uploading. */
  progress?: number;
  /**
   * Address of the picture to show. Empty for the sample photos of the
   * design, which have no picture behind them.
   */
  previewUrl?: string;
  /** Text on the gray slot of a sample photo: "Photo 1". */
  placeholder?: string;
  /** Shown instead of the picture when the browser cannot display the file. */
  fileName?: string;
};

/** Keeps the pictures out of whatever was dropped or chosen. */
export function imageFilesOf(files: FileList | null): File[] {
  return Array.from(files ?? []).filter(
    (file) =>
      file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name),
  );
}

/**
 * Turns chosen files into photos that wait to upload. The caller must hand
 * each previewUrl back to URL.revokeObjectURL when the photo goes away.
 */
export function pickedPhotosFrom(
  files: File[],
  caption: (index: number) => string,
): PickedPhoto[] {
  return files.map((file, index) => ({
    id: crypto.randomUUID(),
    caption: caption(index),
    status: "waiting",
    previewUrl: URL.createObjectURL(file),
    fileName: file.name,
  }));
}

/** The line under a photo that says where it is on its way to the server. */
export function uploadStatusText(photo: PickedPhoto): string {
  switch (photo.status) {
    case "uploaded":
      return "Uploaded";
    case "uploading":
      return `Uploading, ${photo.progress ?? 0}%`;
    case "failed":
      return "Not uploaded yet";
    case "waiting":
      return "Waiting to upload";
  }
}
