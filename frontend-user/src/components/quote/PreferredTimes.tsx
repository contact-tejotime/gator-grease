"use client";

import { useState } from "react";
import { Notice, Segmented, SegmentedOption } from "@/components/ui";
import { quotePath } from "@/lib/quote";
import { useAction } from "@/lib/useAction";
import { PREFERRED, type PreferredTime } from "@/lib/words";

/** Saves the choice as soon as it is tapped. */
export function PreferredTimes({
  token,
  saved,
}: {
  token: string;
  saved: PreferredTime | null;
}) {
  const [value, setValue] = useState(saved);
  const { run, error } = useAction();

  async function choose(next: PreferredTime) {
    const before = value;
    setValue(next);
    const ok = await run("PATCH", `${quotePath(token)}/preferred-time`, {
      preferredTime: next,
    });
    if (!ok) setValue(before);
  }

  return (
    <>
      <span className="label">Best time for a visit</span>
      {error && <Notice tone="error">{error.message}</Notice>}
      <Segmented label="Best time for a visit" block>
        {(Object.keys(PREFERRED) as PreferredTime[]).map((name) => (
          <SegmentedOption
            key={name}
            active={value === name}
            onClick={() => void choose(name)}
          >
            {PREFERRED[name]}
          </SegmentedOption>
        ))}
      </Segmented>
    </>
  );
}
