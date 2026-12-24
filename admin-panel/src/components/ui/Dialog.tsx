"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";

type DialogProps = {
  title: string;
  onClose: () => void;
  /** For forms with two columns. */
  wide?: boolean;
  children: ReactNode;
};

/**
 * A window over the page. Show it to open it, remove it to close it. The
 * browser keeps the focus inside, and Escape closes it.
 */
export function Dialog({ title, onClose, wide, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={cx("dialog", wide && "dialog--wide")}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        // The dark area around the window belongs to the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog__body stack">
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
