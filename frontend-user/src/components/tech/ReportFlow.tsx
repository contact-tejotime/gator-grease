"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, CheckRow, Grid, Notice, ProgressBar } from "@/components/ui";
import { number } from "@/lib/format";
import {
  hasAnswer,
  isSkipped,
  reportPath,
  SIGN_KEYS,
  STAGE_WORDS,
  type AnswerValue,
  type DamageNote,
  type ReportQuestion,
  type SavedAnswer,
  type TechReport,
} from "@/lib/report";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";
import { PhotoQuestion } from "./PhotoQuestion";
import { TrapSizeCheck } from "./TrapSizeCheck";

type ReportFlowProps = {
  initial: TechReport;
  /** The question to open, by its number. */
  start: number | null;
};

/** What the box shows: numbers are typed as text until they are saved. */
type Draft = string | string[] | null;

const typed = (question: ReportQuestion) =>
  question.type !== "photo" &&
  question.type !== "signature" &&
  question.type !== "number_total";

const onSignScreen = (question: ReportQuestion) =>
  SIGN_KEYS.includes(question.key) || question.type === "signature";

/** Today where the company is, as the date box wants it. */
const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const without = <T,>(record: Record<string, T>, key: string) =>
  Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== key),
  ) as Record<string, T>;

/**
 * Technician 3. The service report, one question at a time. Answers save
 * when the technician moves on; on a weak signal they wait on the phone and
 * send again by themselves while the page is open.
 */
export function ReportFlow({ initial, start }: ReportFlowProps) {
  const router = useRouter();
  const jobId = initial.job.id;
  const locked = initial.report.status !== "in_progress";
  const [questions, setQuestions] = useState(initial.questions);
  const [photos, setPhotos] = useState(initial.photos);
  const [damage, setDamage] = useState(initial.damage);
  const [pending, setPending] = useState<Record<string, AnswerValue | null>>(
    {},
  );
  const [saving, setSaving] = useState(0);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  const answersOf = (list: ReportQuestion[]) =>
    new Map(
      list.flatMap((question) =>
        typed(question) && hasAnswer(question.answer)
          ? [[question.key, question.answer as AnswerValue] as const]
          : [],
      ),
    );
  const answers = answersOf(questions);
  const shownOf = (list: ReportQuestion[]) => {
    const known = answersOf(list);
    return list.filter(
      (question) => !onSignScreen(question) && !isSkipped(question, known),
    );
  };
  const shown = shownOf(questions);

  const [currentId, setCurrentId] = useState(() => {
    const at =
      shown.find((question) => question.position === start) ??
      shown.find((question) => question.position >= (start ?? 0)) ??
      shown[0];
    return at?.id ?? null;
  });
  const current =
    shown.find((question) => question.id === currentId) ?? shown[0] ?? null;
  const [draft, setDraft] = useState<Draft>(() => draftOf(current));

  function draftOf(question: ReportQuestion | null | undefined): Draft {
    if (!question) return null;
    const { answer } = question;
    if (typeof answer === "number") return String(answer);
    if (answer !== null) return answer;
    // Suggestions the technician only has to check.
    if (question.type === "date") return todayIn(initial.timeZone);
    if (question.key === "driver_name") return initial.technician.name;
    return question.type === "multiple_choice" ? [] : null;
  }

  /* ---------- Saving ---------- */

  async function push(questionId: string, value: AnswerValue | null) {
    setSaving((count) => count + 1);
    const result = await send<SavedAnswer>(
      "PUT",
      `${reportPath(jobId)}/answers/${questionId}`,
      { value },
    );
    setSaving((count) => count - 1);
    if (result.ok) {
      setPending((current) => without(current, questionId));
      const waiting = pendingRef.current;
      // The server's answers, except the ones still on their way.
      setQuestions((list) =>
        list.map((question) => {
          const saved = result.data.questions.find(
            (item) => item.id === question.id,
          );
          if (
            !saved ||
            (question.id !== questionId && question.id in waiting)
          ) {
            return question;
          }
          return {
            ...question,
            answer: saved.answer,
            answered: saved.answered,
          };
        }),
      );
      return;
    }
    if (result.error.code === "offline") {
      setPending((current) => ({ ...current, [questionId]: value }));
      return;
    }
    setPending((current) => without(current, questionId));
    setProblems((current) => ({
      ...current,
      [questionId]: result.error.fields.value ?? result.error.message,
    }));
  }

  // Answers that waited for a signal go again: when it is back, and every
  // 10 seconds while the page is open.
  useEffect(() => {
    if (Object.keys(pending).length === 0) return;
    const again = () => {
      for (const [id, value] of Object.entries(pendingRef.current)) {
        void push(id, value);
      }
    };
    window.addEventListener("online", again);
    const timer = window.setInterval(again, 10_000);
    return () => {
      window.removeEventListener("online", again);
      window.clearInterval(timer);
    };
    // push only reads refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Object.keys(pending).length]);

  /** Turns what is in the box into an answer. Undefined: it does not fit. */
  function valueOf(question: ReportQuestion, value: Draft) {
    if (value === null) return null;
    if (question.type === "number") {
      if (typeof value !== "string" || value.trim() === "") return null;
      const parsed = Number(value.replace(",", "."));
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
    }
    if (typeof value === "string") return value.trim() || null;
    return value.length > 0 ? value : null;
  }

  /** Saves the answer in the box when it changed. Returns the new list. */
  function commit(value: Draft = draft): ReportQuestion[] | null {
    if (!current || locked || !typed(current)) return questions;
    const answer = valueOf(current, value);
    if (answer === undefined) {
      setProblems((list) => ({
        ...list,
        [current.id]: "Enter a number, 0 or more.",
      }));
      return null;
    }
    const before = current.answer;
    const same =
      JSON.stringify(before ?? null) === JSON.stringify(answer ?? null);
    if (same) return questions;
    const next = questions.map((question) =>
      question.id === current.id
        ? { ...question, answer, answered: hasAnswer(answer) }
        : question,
    );
    setQuestions(next);
    setProblems((list) => without(list, current.id));
    void push(current.id, answer);
    return next;
  }

  function open(question: ReportQuestion) {
    setCurrentId(question.id);
    setDraft(draftOf(question));
    window.history.replaceState(
      null,
      "",
      routes.tech.report(jobId, question.position),
    );
    window.scrollTo({ top: 0 });
  }

  function move(step: 1 | -1) {
    const list = commit();
    if (!list || !current) return;
    const steps = shownOf(list);
    const index = steps.findIndex((question) => question.id === current.id);
    const target = steps[index + step];
    if (target) {
      open(target);
    } else if (step === 1) {
      router.push(locked ? routes.tech.done(jobId) : routes.tech.sign(jobId));
    } else {
      router.push(routes.tech.job(jobId));
    }
  }

  /* ---------- What the screen shows ---------- */

  const photosOf = (question: ReportQuestion) =>
    photos.filter((photo) => photo.questionId === question.id);
  const totalOf = (question: ReportQuestion) =>
    question.choices.reduce((sum, key) => {
      const value = answers.get(key);
      return sum + (typeof value === "number" ? value : 0);
    }, 0);
  const isDone = (question: ReportQuestion) =>
    question.type === "photo"
      ? photosOf(question).length > 0
      : question.type === "number_total"
        ? question.choices.some((key) => answers.has(key))
        : question.type === "signature"
          ? question.answered
          : hasAnswer(question.answer);
  const visible = questions.filter((question) => !isSkipped(question, answers));
  const answered = visible.filter(isDone).length;
  const waiting = Object.keys(pending).length;
  const entered = current
    ? questions.filter(
        (question) =>
          question.position < current.position &&
          (question.type === "number" || question.type === "number_total") &&
          isDone(question),
      )
    : [];

  if (!current) {
    return (
      <>
        <header className="mobile__header">
          <Link href={routes.tech.job(jobId)}>Back to job</Link>
          <h1>Service report</h1>
        </header>
        <main className="mobile__body">
          <Notice>This report has no questions to fill in here.</Notice>
          <Button href={routes.tech.sign(jobId)} block>
            Sign and complete
          </Button>
        </main>
      </>
    );
  }

  const problem = problems[current.id];
  const stepIndex = shown.findIndex((question) => question.id === current.id);
  const last = stepIndex === shown.length - 1;

  return (
    <>
      <header className="mobile__header">
        <Link href={routes.tech.job(jobId)}>Back to job</Link>
        <h1>
          {current.type === "photo" && current.stage
            ? STAGE_WORDS[current.stage]
            : "Service report"}
        </h1>
        <span className="muted">
          Question {current.position} of {questions.length}.{" "}
          {initial.location.name}, job {initial.job.number}.
        </span>
      </header>
      <main className="mobile__body gap-8">
        <ProgressBar
          value={visible.length ? (answered / visible.length) * 100 : 0}
          label={`${answered} of ${visible.length} answered`}
        />
        {locked && (
          <Notice>
            This report is signed and locked. You can read it, not change it.
          </Notice>
        )}
        {current.type === "photo" ? (
          <>
            <h2>{current.text}</h2>
            {current.help && <p>{current.help}</p>}
            <PhotoQuestion
              key={current.id}
              jobId={jobId}
              question={current}
              photos={photosOf(current)}
              damage={
                current.stage === "before" || current.stage === "after"
                  ? damage[current.stage]
                  : null
              }
              locked={locked}
              onPhotos={(list) =>
                setPhotos((all) => [
                  ...all.filter((photo) => photo.questionId !== current.id),
                  ...list,
                ])
              }
              onDamage={(note: DamageNote | null) => {
                const stage = current.stage;
                if (stage === "before" || stage === "after") {
                  setDamage((all) => ({ ...all, [stage]: note }));
                }
              }}
            />
          </>
        ) : (
          <>
            <h2 id={`question-${current.id}`}>
              {["date", "number", "text", "long_text"].includes(
                current.type,
              ) ? (
                <label htmlFor={`answer-${current.id}`}>{current.text}</label>
              ) : (
                current.text
              )}
            </h2>
            {current.help && <p className="muted">{current.help}</p>}
            {current.key === "trap_1_gallons" && (
              <TrapSizeCheck traps={initial.traps} />
            )}
            <AnswerBox
              question={current}
              draft={draft}
              total={totalOf(current)}
              disabled={locked}
              onDraft={setDraft}
              onPick={(value) => {
                setDraft(value);
                commit(value);
              }}
            />
            {!current.required && (
              <span className="muted" style={{ fontSize: 13 }}>
                Optional.
              </span>
            )}
          </>
        )}
        {problem && <Notice tone="error">{problem}</Notice>}
        {entered.length > 0 && (
          <>
            <span className="label" style={{ marginTop: 6 }}>
              Already entered
            </span>
            <div className="card" style={{ padding: 12 }}>
              <Grid columns={2} gap={8}>
                {entered.map((question) => (
                  <span key={question.id}>
                    {question.text}:{" "}
                    <b>
                      {number(
                        question.type === "number_total"
                          ? totalOf(question)
                          : Number(question.answer),
                      )}
                    </b>
                  </span>
                ))}
              </Grid>
            </div>
          </>
        )}
        <p className="muted" style={{ fontSize: 13 }} role="status">
          {waiting > 0
            ? `${waiting === 1 ? "One answer waits" : `${waiting} answers wait`} for a signal. ${waiting === 1 ? "It sends" : "They send"} by itself while this page is open.`
            : saving > 0
              ? "Saving."
              : locked
                ? ""
                : "Answers save by themselves when you move on."}
        </p>
      </main>
      <footer className="mobile__footer">
        <Button
          variant="secondary"
          style={{ flex: 1, minHeight: 54 }}
          onClick={() => move(-1)}
        >
          Previous
        </Button>
        <Button
          style={{ flex: 2, minHeight: 54, fontSize: 16 }}
          onClick={() => move(1)}
        >
          {last ? (locked ? "Finish" : "Sign and complete") : "Next"}
        </Button>
      </footer>
    </>
  );
}

function AnswerBox({
  question,
  draft,
  total,
  disabled,
  onDraft,
  onPick,
}: {
  question: ReportQuestion;
  draft: Draft;
  total: number;
  disabled: boolean;
  onDraft: (value: Draft) => void;
  /** A tapped option saves at once. */
  onPick: (value: Draft) => void;
}) {
  const id = `answer-${question.id}`;
  const text = typeof draft === "string" ? draft : "";
  switch (question.type) {
    case "date":
      return (
        <input
          className="field"
          id={id}
          type="date"
          value={text}
          disabled={disabled}
          onChange={(event) => onDraft(event.target.value)}
        />
      );
    case "number":
      return (
        <input
          className="field"
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={text}
          disabled={disabled}
          onChange={(event) => onDraft(event.target.value)}
        />
      );
    case "number_total":
      return (
        <div className="card stack gap-4" id={id}>
          <b className="text-lg">{number(total)} gal</b>
          <span className="muted">Added up from the answers before.</span>
        </div>
      );
    case "long_text":
      return (
        <textarea
          className="field"
          id={id}
          rows={5}
          maxLength={4000}
          value={text}
          disabled={disabled}
          onChange={(event) => onDraft(event.target.value)}
        />
      );
    case "single_choice":
      return (
        <div
          className="stack gap-6"
          role="group"
          aria-labelledby={`question-${question.id}`}
        >
          {question.choices.map((choice) => (
            <CheckRow
              key={choice}
              radio
              checked={draft === choice}
              selected={draft === choice}
              interactive={!disabled}
              onClick={disabled ? undefined : () => onPick(choice)}
            >
              <span>{choice}</span>
            </CheckRow>
          ))}
        </div>
      );
    case "multiple_choice": {
      const ticked = Array.isArray(draft) ? draft : [];
      return (
        <div
          className="stack gap-6"
          role="group"
          aria-labelledby={`question-${question.id}`}
        >
          {question.choices.map((choice) => (
            <CheckRow
              key={choice}
              checked={ticked.includes(choice)}
              interactive={!disabled}
              onClick={
                disabled
                  ? undefined
                  : () =>
                      onPick(
                        ticked.includes(choice)
                          ? ticked.filter((item) => item !== choice)
                          : // Kept in the order of the form.
                            question.choices.filter(
                              (item) =>
                                item === choice || ticked.includes(item),
                            ),
                      )
              }
            >
              <span>{choice}</span>
            </CheckRow>
          ))}
        </div>
      );
    }
    default:
      return (
        <input
          className="field"
          id={id}
          value={text}
          maxLength={500}
          disabled={disabled}
          onChange={(event) => onDraft(event.target.value)}
        />
      );
  }
}
