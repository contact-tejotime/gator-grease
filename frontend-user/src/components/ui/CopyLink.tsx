"use client";

import { useRef, useState } from "react";
import { Button } from "./Button";

type CopyLinkProps = {
  /** Names the box for screen readers, for example "Invite link". */
  label: string;
  url: string;
};

/** A private link to hand over by hand, with a copy button. */
export function CopyLink({ label, url }: CopyLinkProps) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No permission: the link is selected, so Ctrl+C or a long press works.
      setCopied(false);
    }
  }

  return (
    <div className="copy-link">
      <input
        ref={input}
        className="field"
        aria-label={label}
        value={url}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <Button variant="secondary" onClick={() => void copy()}>
        <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
      </Button>
    </div>
  );
}
