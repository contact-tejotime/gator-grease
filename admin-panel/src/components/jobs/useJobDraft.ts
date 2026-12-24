"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { JobRecord, Line } from "@/lib/jobs";
import { send } from "@/lib/send";

type Changes = Record<string, unknown>;

/**
 * A job that saves by itself. Changes wait a moment, go out one after the
 * other, and the answer of the server is what the page shows.
 */
export function useJobDraft(initial: JobRecord) {
  const [record, setRecord] = useState(initial);
  const [state, setState] = useState<"saved" | "saving" | "failed">("saved");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  /** Goes up when the server made new price lines. */
  const [linesVersion, setLinesVersion] = useState(0);
  const waiting = useRef<{ fields: Changes; lines: Line[] | null }>({
    fields: {},
    lines: null,
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<boolean>>(Promise.resolve(true));
  const path = `/jobs/${initial.job.id}`;

  const push = useCallback(async (): Promise<boolean> => {
    const { fields, lines } = waiting.current;
    waiting.current = { fields: {}, lines: null };
    if (Object.keys(fields).length === 0 && !lines) return true;
    setState("saving");
    let last: JobRecord | null = null;
    if (Object.keys(fields).length > 0) {
      const result = await send<JobRecord>("PATCH", path, fields);
      if (!result.ok) {
        setState("failed");
        setErrors(result.error.fields);
        setMessage(result.error.message);
        return false;
      }
      last = result.data;
      if ("templateId" in fields || "category" in fields) {
        setLinesVersion((version) => version + 1);
      }
    }
    if (lines) {
      const result = await send<JobRecord>("PUT", `${path}/lines`, { lines });
      if (!result.ok) {
        setState("failed");
        setMessage(
          Object.values(result.error.fields)[0] ?? result.error.message,
        );
        return false;
      }
      last = result.data;
    }
    if (last) setRecord(last);
    setErrors({});
    setMessage(null);
    // Words typed while this request was out are still waiting their turn.
    const { fields: more, lines: moreLines } = waiting.current;
    setState(Object.keys(more).length > 0 || moreLines ? "saving" : "saved");
    return true;
  }, [path]);

  /** Saves what is waiting now. False when that did not work. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current = running.current.then(push);
    return running.current;
  }, [push]);

  const later = useCallback(
    (wait: number) => {
      clearTimeout(timer.current);
      // The page says "Saving" from the first keystroke, not only once the
      // request is on its way: leaving before that would lose the words.
      setState("saving");
      timer.current = setTimeout(() => void flush(), wait);
    },
    [flush],
  );

  // Leaving the page must not lose the last words.
  useEffect(() => () => void flush(), [flush]);

  return {
    record,
    state,
    errors,
    message,
    linesVersion,
    flush,
    /** Choices save at once, typed text after a short pause. */
    change(fields: Changes, wait = 0) {
      Object.assign(waiting.current.fields, fields);
      later(wait);
    },
    changeLines(lines: Line[]) {
      waiting.current.lines = lines;
      later(0);
    },
  };
}
