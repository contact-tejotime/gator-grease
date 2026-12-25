"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { send } from "@/lib/send";

type Trap = {
  id: string;
  number: number;
  capacityGallons: number;
  capacityEstimated: boolean;
};

/**
 * The size of a trap the office only estimated: the technician measures it
 * on site. The office checks the price afterwards.
 */
export function TrapSizeCheck({ traps }: { traps: Trap[] }) {
  const [list, setList] = useState(traps);
  const estimated = list.filter((trap) => trap.capacityEstimated);
  if (estimated.length === 0) return null;
  return (
    <div className="card stack gap-6">
      <span className="label">Check the trap size</span>
      {estimated.map((trap) => (
        <TrapRow
          key={trap.id}
          trap={trap}
          onSaved={(saved) =>
            setList((current) =>
              current.map((item) => (item.id === saved.id ? saved : item)),
            )
          }
        />
      ))}
    </div>
  );
}

function TrapRow({
  trap,
  onSaved,
}: {
  trap: Trap;
  onSaved: (trap: Trap) => void;
}) {
  const [gallons, setGallons] = useState(String(trap.capacityGallons));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `trap-size-${trap.id}`;

  async function save() {
    setBusy(true);
    setError(null);
    const result = await send<{ trap: Trap }>(
      "POST",
      `/tech/traps/${trap.id}/confirm-size`,
      { capacityGallons: Number(gallons) },
    );
    setBusy(false);
    if (result.ok) onSaved(result.data.trap);
    else setError(result.error.fields.capacityGallons ?? result.error.message);
  }

  return (
    <div className="stack gap-4">
      <label className="label" htmlFor={id}>
        Trap {trap.number}: the office estimated {trap.capacityGallons} gal.
        Measured size, gallons
      </label>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <input
          className="field"
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          value={gallons}
          onChange={(event) => setGallons(event.target.value)}
        />
        <Button
          variant="secondary"
          disabled={busy || gallons === ""}
          onClick={() => void save()}
        >
          {busy ? "Saving" : "Confirm"}
        </Button>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
