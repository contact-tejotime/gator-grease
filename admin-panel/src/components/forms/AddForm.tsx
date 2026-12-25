"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiForm, Button, Dialog, Icon, TextField } from "@/components/ui";
import { routes } from "@/lib/routes";

/** "Add form": a name, then the builder opens with the standard questions. */
export function AddForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Icon name="plus" /> Add form
      </Button>
      {open && (
        <Dialog title="Add form" onClose={() => setOpen(false)}>
          <ApiForm<{ id: string }>
            method="POST"
            path="/forms"
            submitLabel="Add form"
            body={(form) => ({
              name: form.text("name"),
              badge: form.text("badge") || undefined,
            })}
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            }
            onSaved={(data) => router.push(routes.form(data.id))}
          >
            {(errors) => (
              <>
                <TextField
                  label="Form name"
                  name="name"
                  autoComplete="off"
                  error={errors.name}
                />
                <TextField
                  label="Badge shown on jobs, optional"
                  name="badge"
                  autoComplete="off"
                  placeholder="Service report"
                  error={errors.badge}
                />
                <p className="muted">
                  It starts with the 23 questions of the grease trap service
                  report. Change them after.
                </p>
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
