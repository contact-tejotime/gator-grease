"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileButton, fileUrl, Notice } from "@/components/ui";
import type { Contract } from "@/lib/contracts";
import { date } from "@/lib/format";
import { upload } from "@/lib/upload";

/** The signed agreement: a PDF or a photo of the paper. */
export function AgreementCard({ contract }: { contract: Contract }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add([file]: File[]) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await upload(
      "PUT",
      `/contracts/${contract.id}/agreement`,
      file,
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="card stack">
      <h2>Agreement</h2>
      {contract.agreement ? (
        <p>
          <a
            href={fileUrl(contract.agreement.id)}
            target="_blank"
            rel="noreferrer"
          >
            {contract.agreement.name}
          </a>
          <span className="subline">
            {contract.signedOn
              ? `Signed ${date(contract.signedOn)}`
              : "Signing date not set"}
          </span>
        </p>
      ) : (
        <p className="muted">
          {contract.signedOn
            ? `Signed ${date(contract.signedOn)}. No copy uploaded.`
            : "Not signed yet. Upload the signed copy when it comes back."}
        </p>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {contract.status !== "ended" && (
        <FileButton
          accept="application/pdf,image/jpeg,image/png"
          onFiles={(files) => void add(files)}
          disabled={busy}
          aria-label="Signed agreement file"
        >
          {busy
            ? "Uploading"
            : contract.agreement
              ? "Replace the copy"
              : "Upload signed agreement"}
        </FileButton>
      )}
    </div>
  );
}
