"use client";

import { TextButton } from "@/components/ui";
import { useAction } from "@/lib/useAction";

type ArchiveCustomerProps = { id: string; archived: boolean };

/** Hides a customer from the lists, or brings them back. Nothing is deleted. */
export function ArchiveCustomer({ id, archived }: ArchiveCustomerProps) {
  const { run, busy, error } = useAction();
  return (
    <>
      <TextButton
        disabled={busy}
        onClick={() =>
          void run("PATCH", `/customers/${id}`, { archived: !archived })
        }
      >
        {archived ? "Restore this customer" : "Archive this customer"}
      </TextButton>
      {error && <span role="alert"> {error.message}</span>}
    </>
  );
}
