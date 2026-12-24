"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ApiForm,
  Button,
  Dialog,
  Notice,
  TextButton,
  TextField,
} from "@/components/ui";
import { date } from "@/lib/format";
import type { ClosedDay, Queue } from "@/lib/scheduling";
import { send } from "@/lib/send";

/** Queues for jobs that wait, and the days the company is closed. */
export function SchedulingSettings({
  queues,
  closedDays,
  canEdit,
}: {
  queues: Queue[];
  closedDays: ClosedDay[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"queue" | "day" | Queue | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(method: "PATCH" | "DELETE", path: string, body?: object) {
    setError(null);
    const result = await send(method, path, body);
    if (!result.ok) setError(result.error.message);
    else router.refresh();
  }

  return (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="card stack">
        <div className="spread">
          <h2>Queues</h2>
          {canEdit && (
            <Button variant="secondary" onClick={() => setOpen("queue")}>
              Add a queue
            </Button>
          )}
        </div>
        <p className="muted">
          A job that cannot be booked yet goes in a queue, with a date to look
          at it again. It stays under To schedule on the dispatch board.
        </p>
        {queues.length === 0 ? (
          <p className="muted">No queues yet.</p>
        ) : (
          <ul className="plain-list stack gap-4">
            {queues.map((queue) => (
              <li key={queue.id} className="spread">
                <span>{queue.name}</span>
                {canEdit && (
                  <span className="row">
                    <TextButton onClick={() => setOpen(queue)}>
                      Rename
                    </TextButton>
                    <TextButton
                      onClick={() =>
                        void act("PATCH", `/queues/${queue.id}`, {
                          archived: true,
                        })
                      }
                    >
                      Remove
                    </TextButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="card stack">
        <div className="spread">
          <h2>Closed days</h2>
          {canEdit && (
            <Button variant="secondary" onClick={() => setOpen("day")}>
              Add a day
            </Button>
          )}
        </div>
        <p className="muted">
          Nothing is booked on these days, and contract visits move to the next
          working day.
        </p>
        {closedDays.length === 0 ? (
          <p className="muted">No closed days ahead.</p>
        ) : (
          <ul className="plain-list stack gap-4">
            {closedDays.map((day) => (
              <li key={day.id} className="spread">
                <span>
                  <b>{date(day.date, { weekday: "short" })}</b>, {day.reason}
                </span>
                {canEdit && (
                  <TextButton
                    onClick={() => void act("DELETE", `/closed-days/${day.id}`)}
                  >
                    Remove
                  </TextButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {open === "queue" || (open && typeof open === "object") ? (
        <Dialog
          title={typeof open === "object" ? "Rename the queue" : "Add a queue"}
          onClose={() => setOpen(null)}
        >
          <ApiForm
            method={typeof open === "object" ? "PATCH" : "POST"}
            path={typeof open === "object" ? `/queues/${open.id}` : "/queues"}
            submitLabel="Save"
            body={(form) => ({ name: form.text("name") })}
            onSaved={() => {
              setOpen(null);
              router.refresh();
            }}
            actions={
              <Button variant="secondary" onClick={() => setOpen(null)}>
                Cancel
              </Button>
            }
          >
            {(errors) => (
              <TextField
                label="Name"
                name="name"
                defaultValue={typeof open === "object" ? open.name : ""}
                autoComplete="off"
                placeholder="Waiting for the customer"
                error={errors.name}
              />
            )}
          </ApiForm>
        </Dialog>
      ) : open === "day" ? (
        <Dialog title="Add a closed day" onClose={() => setOpen(null)}>
          <ApiForm
            method="POST"
            path="/closed-days"
            submitLabel="Save"
            body={(form) => ({
              date: form.text("date"),
              reason: form.text("reason"),
            })}
            onSaved={() => {
              setOpen(null);
              router.refresh();
            }}
            actions={
              <Button variant="secondary" onClick={() => setOpen(null)}>
                Cancel
              </Button>
            }
          >
            {(errors) => (
              <>
                <TextField
                  label="Date"
                  name="date"
                  type="date"
                  error={errors.date}
                />
                <TextField
                  label="Why"
                  name="reason"
                  placeholder="Christmas Day"
                  autoComplete="off"
                  error={errors.reason}
                />
              </>
            )}
          </ApiForm>
        </Dialog>
      ) : null}
    </>
  );
}
