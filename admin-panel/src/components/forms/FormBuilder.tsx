"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiForm,
  Button,
  CheckField,
  Dialog,
  Notice,
  PageHead,
  Pill,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui";
import {
  ANSWER_TYPES,
  type AnswerType,
  type DraftQuestion,
  type FormView,
} from "@/lib/forms";
import { routes } from "@/lib/routes";
import { send } from "@/lib/send";

/** A key the API accepts. New questions get one at once, so rules can point at them. */
const newKey = () =>
  `q_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

const draftOf = (form: FormView): DraftQuestion[] =>
  form.questions.map((question) => ({
    draftId: question.id,
    key: question.key,
    text: question.text,
    type: question.type,
    required: question.required,
    help: question.help,
    choices: question.choices,
    skipIfKey: question.skipIfKey,
    skipIfValue: question.skipIfValue,
    system: question.system,
  }));

const hasChoices = (type: AnswerType) =>
  type === "single_choice" || type === "multiple_choice";

const GALLONS_NOTE =
  "The truck load and the manifest count these gallons. With no trap gallons left on the form, a job makes no manifest.";

/** What stops working without a question, where it is more than a blank. */
const WITHOUT: Record<string, string> = {
  trap_1_gallons: GALLONS_NOTE,
  traps_2_8_gallons: GALLONS_NOTE,
  hauler_signature:
    "The state asks for this signature: without it a job's manifest cannot be sent.",
  customer_signature:
    "The state asks for this signature when the restaurant is open: without it that manifest cannot be sent.",
};

/** Office 9. Forms builder. A form that was removed can only be read. */
export function FormBuilder({ form }: { form: FormView }) {
  const canEdit = !form.archived;
  const router = useRouter();
  const [name, setName] = useState(form.name);
  const [badge, setBadge] = useState(form.badge);
  const [version, setVersion] = useState(form.version.number);
  const [questions, setQuestions] = useState(() => draftOf(form));
  const [selected, setSelected] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [copying, setCopying] = useState(false);

  // Leaving with changes that are not saved asks first.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const current = questions[selected];

  function change(next: DraftQuestion[], select = selected) {
    setQuestions(next);
    setSelected(Math.max(0, Math.min(select, next.length - 1)));
    setChanged(true);
    setNotice(null);
  }

  function update(patch: Partial<DraftQuestion>) {
    if (!current) return;
    change(
      questions.map((question, index) =>
        index === selected ? { ...question, ...patch } : question,
      ),
    );
  }

  function move(step: -1 | 1) {
    const target = selected + step;
    if (!current || target < 0 || target >= questions.length) return;
    const next = [...questions];
    next.splice(selected, 1);
    next.splice(target, 0, current);
    setErrors({});
    change(next, target);
  }

  function add() {
    const next = [...questions];
    next.splice(selected + 1, 0, {
      draftId: newKey(),
      key: newKey(),
      text: "New question",
      type: "text",
      required: true,
      help: null,
      choices: [],
      skipIfKey: null,
      skipIfValue: null,
      system: false,
    });
    setErrors({});
    change(next, selected + 1);
  }

  function duplicate() {
    if (!current) return;
    const next = [...questions];
    next.splice(selected + 1, 0, {
      ...current,
      draftId: newKey(),
      key: newKey(),
      text: `${current.text}, copy`,
      system: false,
    });
    setErrors({});
    change(next, selected + 1);
  }

  function remove() {
    if (!current) return;
    // Rules that pointed at the question go with it.
    const next = questions
      .filter((_, index) => index !== selected)
      .map((question) => ({
        ...question,
        skipIfKey:
          question.skipIfKey === current.key ? null : question.skipIfKey,
        skipIfValue:
          question.skipIfKey === current.key ? null : question.skipIfValue,
        choices:
          question.type === "number_total"
            ? question.choices.filter((key) => key !== current.key)
            : question.choices,
      }));
    setErrors({});
    change(next, selected);
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    const result = await send<FormView>("PUT", `/forms/${form.id}`, {
      name,
      badge,
      questions: questions.map((question) => ({
        key: question.key,
        text: question.text,
        type: question.type,
        required: question.required,
        help: question.help?.trim() || null,
        // Empty lines in the options box are not options.
        choices: question.choices.map((line) => line.trim()).filter(Boolean),
        skipIfKey: question.skipIfKey,
        skipIfValue: question.skipIfKey ? question.skipIfValue : null,
      })),
    });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.error.fields);
      // Open the first question with a problem.
      const first = Object.keys(result.error.fields)
        .map((field) => /^questions\.(\d+)\./.exec(field)?.[1])
        .find((index) => index !== undefined);
      if (first !== undefined) setSelected(Number(first));
      setNotice({ tone: "error", text: result.error.message });
      return;
    }
    setErrors({});
    setQuestions(draftOf(result.data));
    setVersion(result.data.version.number);
    setChanged(false);
    setNotice({
      tone: "success",
      text: `Saved as version ${result.data.version.number}. New reports use it; started ones keep theirs.`,
    });
    router.refresh();
  }

  async function removeForm() {
    if (!window.confirm(`Remove "${form.name}"? Reports made with it stay.`)) {
      return;
    }
    setBusy(true);
    const result = await send("DELETE", `/forms/${form.id}`);
    setBusy(false);
    if (!result.ok) {
      setNotice({ tone: "error", text: result.error.message });
      return;
    }
    setChanged(false);
    router.push(routes.forms);
  }

  const errorOf = (field: string) => errors[`questions.${selected}.${field}`];
  const earlier = questions
    .slice(0, selected)
    .filter(
      (question) =>
        question.key &&
        question.type !== "photo" &&
        question.type !== "signature" &&
        question.type !== "number_total",
    );
  const ruleSource = questions.find(
    (question) => current?.skipIfKey && question.key === current.skipIfKey,
  );
  const numberQuestions = questions.filter(
    (question, index) => question.type === "number" && index !== selected,
  );

  return (
    <>
      <PageHead
        trail={[{ label: "Forms", href: routes.forms }]}
        title={name || form.name}
        detail={`Version ${version}. ${
          canEdit
            ? "Saving makes a new version: reports already started keep theirs."
            : "This form was removed. Reports made with it keep it."
        }`}
      >
        <a
          className="btn btn--secondary"
          href={routes.formExport(form.id)}
          download
        >
          Export form
        </a>
        {canEdit && (
          <>
            <Button variant="secondary" onClick={() => setCopying(true)}>
              Copy form
            </Button>
            <Button
              variant="quiet"
              disabled={busy}
              onClick={() => void removeForm()}
            >
              Remove form
            </Button>
            <Button disabled={busy || !changed} onClick={() => void save()}>
              {busy ? "Saving" : "Save form"}
            </Button>
          </>
        )}
      </PageHead>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {errors.questions && <Notice tone="error">{errors.questions}</Notice>}
      <div className="split">
        <div className="card card--flush split__main">
          <div className="card__header">
            <h2>Questions</h2>
            {canEdit && (
              <div className="row">
                <Button variant="secondary" onClick={add}>
                  Add question
                </Button>
                <Button
                  variant="secondary"
                  disabled={!current || current.type === "signature"}
                  onClick={duplicate}
                >
                  Duplicate
                </Button>
                <Button
                  variant="secondary"
                  disabled={selected === 0}
                  onClick={() => move(-1)}
                >
                  Move up
                </Button>
                <Button
                  variant="secondary"
                  disabled={selected >= questions.length - 1}
                  onClick={() => move(1)}
                >
                  Move down
                </Button>
              </div>
            )}
          </div>
          <div className="table-scroll">
            <table className="table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "8%" }}>
                    No.
                  </th>
                  <th scope="col" style={{ width: "50%" }}>
                    Question
                  </th>
                  <th scope="col" style={{ width: "24%" }}>
                    Answer type
                  </th>
                  <th scope="col" style={{ width: "18%" }}>
                    Rule
                  </th>
                </tr>
              </thead>
              <tbody>
                {questions.map((question, index) => {
                  const wrong = Object.keys(errors).some((field) =>
                    field.startsWith(`questions.${index}.`),
                  );
                  return (
                    <tr
                      key={question.draftId}
                      className={index === selected ? "is-selected" : undefined}
                      aria-current={index === selected ? "true" : undefined}
                    >
                      <td>{index + 1}</td>
                      <td>
                        <button
                          type="button"
                          className="link-button question-pick"
                          aria-pressed={index === selected}
                          onClick={() => setSelected(index)}
                        >
                          {question.text || "Untitled question"}
                        </button>
                        {question.system && (
                          <span className="subline">Feeds the report</span>
                        )}
                        {question.skipIfKey && (
                          <span className="subline">
                            Skipped when{" "}
                            {questions.find(
                              (other) => other.key === question.skipIfKey,
                            )?.text ?? "an earlier answer"}{" "}
                            is {question.skipIfValue}
                          </span>
                        )}
                        {wrong && (
                          <span className="subline field-note--error">
                            Check this question
                          </span>
                        )}
                      </td>
                      <td>{ANSWER_TYPES[question.type]}</td>
                      <td>
                        <Pill tone={question.required ? "green" : "neutral"}>
                          {question.required ? "Required" : "Optional"}
                        </Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack split__side">
          <div className="card stack">
            <h2>Form settings</h2>
            <TextField
              label="Form name"
              value={name}
              disabled={!canEdit}
              maxLength={120}
              error={errors.name}
              onChange={(event) => {
                setName(event.target.value);
                setChanged(true);
              }}
            />
            <TextField
              label="Badge shown on jobs"
              value={badge}
              disabled={!canEdit}
              maxLength={40}
              error={errors.badge}
              onChange={(event) => {
                setBadge(event.target.value);
                setChanged(true);
              }}
            />
            <p className="muted">
              The PDF uses the company&apos;s layout. Company and customer
              details are filled in from the records.
            </p>
            {form.templates.length > 0 && (
              <p className="muted">
                Used by {form.templates.map((item) => item.name).join(", ")}.
              </p>
            )}
          </div>
          {current && (
            <div className="card stack" key={current.draftId}>
              <h2>
                {canEdit ? "Edit" : "Question"} {selected + 1}
              </h2>
              <TextField
                label="Question text"
                value={current.text}
                disabled={!canEdit}
                maxLength={200}
                error={errorOf("text")}
                onChange={(event) => update({ text: event.target.value })}
              />
              <SelectField
                label="Answer type"
                value={current.type}
                disabled={!canEdit || current.system}
                hint={
                  current.system
                    ? "It feeds the report or the manifest, so its type stays."
                    : undefined
                }
                error={errorOf("type")}
                onChange={(event) =>
                  update({
                    type: event.target.value as AnswerType,
                    choices: [],
                  })
                }
              >
                {Object.entries(ANSWER_TYPES)
                  .filter(([type]) => type !== "signature" || current.system)
                  .map(([type, label]) => (
                    <option key={type} value={type}>
                      {label}
                    </option>
                  ))}
              </SelectField>
              <TextField
                label="Help text"
                value={current.help ?? ""}
                disabled={!canEdit}
                maxLength={400}
                error={errorOf("help")}
                onChange={(event) => update({ help: event.target.value })}
              />
              {hasChoices(current.type) && (
                <TextAreaField
                  label="Options, one on each line"
                  rows={5}
                  value={current.choices.join("\n")}
                  disabled={!canEdit}
                  error={errorOf("choices")}
                  onChange={(event) =>
                    update({ choices: event.target.value.split("\n") })
                  }
                />
              )}
              {current.type === "number_total" && (
                <fieldset className="stack gap-8 plain-fieldset">
                  <legend className="label">Adds up these answers</legend>
                  {numberQuestions.length === 0 && (
                    <p className="muted">Add a number question first.</p>
                  )}
                  {numberQuestions.map((question) => (
                    <CheckField
                      key={question.draftId}
                      checked={current.choices.includes(question.key ?? "")}
                      disabled={!canEdit}
                      onChange={(event) =>
                        update({
                          choices: event.target.checked
                            ? [...current.choices, question.key ?? ""]
                            : current.choices.filter(
                                (key) => key !== question.key,
                              ),
                        })
                      }
                    >
                      {question.text}
                    </CheckField>
                  ))}
                  {errorOf("choices") && (
                    <span className="field-note field-note--error">
                      {errorOf("choices")}
                    </span>
                  )}
                </fieldset>
              )}
              <SelectField
                label="Skip this question if"
                value={current.skipIfKey ?? ""}
                disabled={!canEdit}
                error={errorOf("skipIfKey")}
                onChange={(event) =>
                  update({
                    skipIfKey: event.target.value || null,
                    skipIfValue: null,
                  })
                }
              >
                <option value="">No rule set</option>
                {earlier.map((question) => (
                  <option key={question.draftId} value={question.key ?? ""}>
                    {question.text}
                  </option>
                ))}
              </SelectField>
              {current.skipIfKey &&
                (ruleSource && hasChoices(ruleSource.type) ? (
                  <SelectField
                    label="has the answer"
                    value={current.skipIfValue ?? ""}
                    disabled={!canEdit}
                    error={errorOf("skipIfValue")}
                    onChange={(event) =>
                      update({ skipIfValue: event.target.value || null })
                    }
                  >
                    <option value="">Choose the answer</option>
                    {ruleSource.choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </SelectField>
                ) : (
                  <TextField
                    label="has the answer"
                    value={current.skipIfValue ?? ""}
                    disabled={!canEdit}
                    maxLength={200}
                    error={errorOf("skipIfValue")}
                    onChange={(event) =>
                      update({ skipIfValue: event.target.value || null })
                    }
                  />
                ))}
              <CheckField
                checked={current.required}
                disabled={!canEdit}
                onChange={(event) => update({ required: event.target.checked })}
              >
                Answer is required
              </CheckField>
              {canEdit && (
                <Button variant="secondary" onClick={remove}>
                  Remove question
                </Button>
              )}
              {current.system && canEdit && (
                <p className="muted">
                  {WITHOUT[current.key ?? ""] ??
                    "The report, the totals or the manifest use this answer."}{" "}
                  Once the form is saved without it, a new question with the
                  same words does not take its place.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {copying && (
        <Dialog title="Copy form" onClose={() => setCopying(false)}>
          <ApiForm<{ id: string }>
            method="POST"
            path={`/forms/${form.id}/duplicate`}
            submitLabel="Copy"
            body={(values) => ({ name: values.text("name") })}
            actions={
              <Button variant="secondary" onClick={() => setCopying(false)}>
                Cancel
              </Button>
            }
            onSaved={(data) => {
              setCopying(false);
              router.push(routes.form(data.id));
            }}
          >
            {(fieldErrors) => (
              <>
                <TextField
                  label="Name of the copy"
                  name="name"
                  autoComplete="off"
                  defaultValue={`${form.name}, copy`}
                  error={fieldErrors.name}
                />
                <p className="muted">
                  The copy starts from the saved version, not from changes that
                  are not saved.
                </p>
              </>
            )}
          </ApiForm>
        </Dialog>
      )}
    </>
  );
}
