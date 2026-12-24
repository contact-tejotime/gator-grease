"use client";

import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type FileButtonProps = {
  /** File types, for example "image/*" or ".csv". */
  accept: string;
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  /** Opens the camera on a phone. */
  camera?: boolean;
  variant?: "primary" | "secondary";
  block?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
  children: ReactNode;
};

/** Looks like a button and opens the file picker, or the camera. */
export function FileButton({
  accept,
  onFiles,
  multiple,
  camera,
  variant = "secondary",
  block,
  disabled,
  children,
  ...rest
}: FileButtonProps) {
  return (
    <label
      className={cx(
        "btn file-button",
        variant === "secondary" && "btn--secondary",
        block && "btn--block",
        disabled && "is-disabled",
      )}
    >
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        capture={camera ? "environment" : undefined}
        disabled={disabled}
        aria-label={rest["aria-label"]}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // The same file can be chosen again after a failed try.
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      {children}
    </label>
  );
}
