"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  fileUrl,
  Pill,
  TextField,
  TimelineItem,
} from "@/components/ui";
import { dateTime } from "@/lib/format";
import type { DiaryEntry } from "@/lib/jobs";

const DELIVERY = {
  queued: { label: "Sending", tone: "neutral" },
  sent: null,
  failed: { label: "Not delivered", tone: "red" },
  not_configured: { label: "Not sent, switched off", tone: "amber" },
} as const;

/** Everything that happened to a job, newest first. */
export function Diary({
  entries,
  timeZone,
}: {
  entries: DiaryEntry[];
  timeZone: string;
}) {
  if (entries.length === 0) return <p className="muted">Nothing yet.</p>;
  return entries.map((entry) => {
    const delivery = entry.delivery && DELIVERY[entry.delivery];
    return (
      <TimelineItem key={entry.id}>
        <span className="label">
          {dateTime(entry.at, timeZone)}, {entry.author}
        </span>
        <br />
        <span className="pre-line break-word">{entry.text}</span>
        {entry.fileId && (
          <>
            {" "}
            <a href={fileUrl(entry.fileId)} target="_blank" rel="noreferrer">
              {entry.fileName}
            </a>
          </>
        )}
        {delivery && (
          <>
            {" "}
            <Pill tone={delivery.tone}>{delivery.label}</Pill>
          </>
        )}
      </TimelineItem>
    );
  });
}

export function DiaryNote({ jobId }: { jobId: string }) {
  const router = useRouter();
  // A new key empties the box after saving.
  const [round, setRound] = useState(0);
  return (
    <ApiForm
      key={round}
      method="POST"
      path={`/jobs/${jobId}/diary`}
      body={(form) => ({ text: form.text("text") })}
      submitLabel="Add note"
      onSaved={() => {
        setRound(round + 1);
        router.refresh();
      }}
    >
      {(errors) => (
        <TextField
          label="Add a note"
          name="text"
          placeholder="Type a note for the diary"
          autoComplete="off"
          error={errors.text}
        />
      )}
    </ApiForm>
  );
}
