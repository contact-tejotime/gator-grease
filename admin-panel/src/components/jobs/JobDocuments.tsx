"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState, FileButton, fileUrl, Notice } from "@/components/ui";
import { dateTime } from "@/lib/format";
import type { DiaryEntry } from "@/lib/jobs";
import { upload } from "@/lib/upload";

/** Files of a job: what the system made and what the office added. */
export function JobDocuments({
  jobId,
  files,
  timeZone,
}: {
  jobId: string;
  files: DiaryEntry[];
  timeZone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(chosen: File[]) {
    setBusy(true);
    setError(null);
    for (const file of chosen) {
      const result = await upload("POST", `/jobs/${jobId}/documents`, file);
      if (!result.ok) {
        setError(`${file.name}: ${result.error.message}`);
        break;
      }
    }
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="card card--flush">
      <div className="card__header">
        <h2>Documents</h2>
        <FileButton
          accept="application/pdf,image/jpeg,image/png,image/webp"
          multiple
          disabled={busy}
          onFiles={(chosen) => void add(chosen)}
        >
          {busy ? "Saving" : "Add document"}
        </FileButton>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {files.length === 0 && (
        <EmptyState title="No documents yet">
          Signed quotes, manifests and files you add show up here.
        </EmptyState>
      )}
      {files.map((entry) => (
        <div className="list-row list-row--compact" key={entry.id}>
          <div className="break-word" style={{ flex: "1 1 170px" }}>
            <a
              href={fileUrl(entry.fileId ?? "")}
              target="_blank"
              rel="noreferrer"
            >
              {entry.fileName}
            </a>
            <span className="subline">
              {dateTime(entry.at, timeZone)}, {entry.author}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
