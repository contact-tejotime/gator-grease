"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ApiForm, Button, Dialog, TextField } from "@/components/ui";
import { useAction } from "@/lib/useAction";

export type SavedView = { id: string; name: string; query: string };

/** The filters someone keeps under a name, for one list. */
export function SavedViews({
  page,
  views,
}: {
  page: string;
  views: SavedView[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const current = new URLSearchParams(search);
  current.delete("page");
  const query = current.toString();
  const active = views.find((view) => view.query === query);
  return (
    <>
      {views.map((view) => (
        <Link
          key={view.id}
          className="chip"
          href={view.query ? `${pathname}?${view.query}` : pathname}
          aria-current={view === active ? "true" : undefined}
        >
          {view.name}
        </Link>
      ))}
      {active ? (
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() => void run("DELETE", `/saved-views/${active.id}`)}
        >
          Remove this view
        </Button>
      ) : (
        query && (
          <Button variant="quiet" onClick={() => setOpen(true)}>
            Save this view
          </Button>
        )
      )}
      {open && (
        <Dialog title="Save this view" onClose={() => setOpen(false)}>
          <ApiForm
            method="POST"
            path="/saved-views"
            body={(form) => ({ page, query, name: form.text("name") })}
            submitLabel="Save"
            actions={
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            }
            onSaved={() => {
              setOpen(false);
              router.refresh();
            }}
          >
            {(errors) => (
              <TextField
                label="Name of the view"
                name="name"
                maxLength={40}
                autoComplete="off"
                error={errors.name}
              />
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
