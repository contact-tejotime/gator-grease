import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import type { AppContext } from "../../context.ts";
import {
  isUniqueViolation,
  type Executor,
  type Transaction,
} from "../../db/client.ts";
import {
  formQuestions,
  forms,
  formVersions,
  jobTemplates,
  serviceReports,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import {
  isSystemKey,
  ROLE_OF_KEY,
  STARTER_FORM,
  type Question,
  type QuestionInput,
} from "./questions.ts";

/* The forms builder: a form, its versions and their questions. */

export type Form = typeof forms.$inferSelect;
export type FormVersion = typeof formVersions.$inferSelect;

export type FormInput = {
  name: string;
  badge: string;
  questions: QuestionInput[];
};

export async function requireForm(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<Form> {
  const [form] = await executor
    .select()
    .from(forms)
    .where(and(eq(forms.companyId, companyId), eq(forms.id, id)));
  if (!form) throw notFound("This form does not exist.");
  return form;
}

/** The newest version of a form. */
export async function currentVersionOf(
  executor: Executor,
  formId: string,
): Promise<FormVersion> {
  const [version] = await executor
    .select()
    .from(formVersions)
    .where(eq(formVersions.formId, formId))
    .orderBy(desc(formVersions.number))
    .limit(1);
  if (!version) throw new Error("This form has no version.");
  return version;
}

export function questionsOf(
  executor: Executor,
  versionId: string,
): Promise<Question[]> {
  return executor
    .select()
    .from(formQuestions)
    .where(eq(formQuestions.versionId, versionId))
    .orderBy(asc(formQuestions.position));
}

/** Live forms with how many questions each has and who uses it. */
export async function listForms(executor: Executor, companyId: string) {
  const rows = await executor
    .select()
    .from(forms)
    .where(and(eq(forms.companyId, companyId), isNull(forms.archivedAt)))
    .orderBy(asc(forms.createdAt));
  const templates = await executor
    .select({ formId: jobTemplates.formId, name: jobTemplates.name })
    .from(jobTemplates)
    .where(
      and(
        eq(jobTemplates.companyId, companyId),
        isNull(jobTemplates.archivedAt),
      ),
    );
  const list = [];
  for (const form of rows) {
    const version = await currentVersionOf(executor, form.id);
    const [questions] = await executor
      .select({ total: count() })
      .from(formQuestions)
      .where(eq(formQuestions.versionId, version.id));
    list.push({
      id: form.id,
      name: form.name,
      badge: form.badge,
      version: version.number,
      updatedAt: version.createdAt,
      questionCount: questions?.total ?? 0,
      templates: templates
        .filter((template) => template.formId === form.id)
        .map((template) => template.name),
    });
  }
  return { forms: list };
}

const describe = (question: Question) => ({
  id: question.id,
  key: question.key,
  position: question.position,
  text: question.text,
  type: question.type,
  required: question.required,
  help: question.help,
  choices: question.choices,
  skipIfKey: question.skipIfKey,
  skipIfValue: question.skipIfValue,
  system: question.system,
});
export type QuestionView = ReturnType<typeof describe>;

export async function readForm(
  executor: Executor,
  companyId: string,
  id: string,
) {
  const form = await requireForm(executor, companyId, id);
  const version = await currentVersionOf(executor, form.id);
  const questions = await questionsOf(executor, version.id);
  const templates = await executor
    .select({ id: jobTemplates.id, name: jobTemplates.name })
    .from(jobTemplates)
    .where(
      and(eq(jobTemplates.formId, form.id), isNull(jobTemplates.archivedAt)),
    );
  return {
    id: form.id,
    name: form.name,
    badge: form.badge,
    archived: form.archivedAt !== null,
    version: { id: version.id, number: version.number, at: version.createdAt },
    questions: questions.map(describe),
    templates,
  };
}
export type FormView = Awaited<ReturnType<typeof readForm>>;

/** The form as a file people can keep or load into another company. */
export async function exportForm(
  executor: Executor,
  companyId: string,
  id: string,
) {
  const view = await readForm(executor, companyId, id);
  return {
    name: view.name,
    badge: view.badge,
    questions: view.questions.map((question) => ({
      key: question.key,
      text: question.text,
      type: question.type,
      required: question.required,
      help: question.help,
      choices: question.choices,
      skipIfKey: question.skipIfKey,
      skipIfValue: question.skipIfValue,
    })),
  };
}

const newKey = () => `q_${randomBytes(6).toString("hex")}`;

/**
 * Checks the questions of a new version against the version before it: the
 * system questions stay, keep their type, and their keys are unique.
 */
function checkQuestions(
  input: QuestionInput[],
  before: Question[],
): (QuestionInput & { key: string; system: boolean })[] {
  const fields: Record<string, string> = {};
  const seen = new Set<string>();
  const previous = new Map(before.map((question) => [question.key, question]));
  const questions = input.map((question, index) => {
    const field = `questions.${index}`;
    const key = question.key?.trim() || newKey();
    if (seen.has(key)) fields[`${field}.key`] = "This key is used twice.";
    seen.add(key);
    const old = previous.get(key);
    const system = old?.system ?? (isSystemKey(key) && before.length === 0);
    if (old?.system && old.type !== question.type) {
      fields[`${field}.type`] =
        `"${old.text}" feeds the report: its type cannot change.`;
    }
    if (question.type === "signature" && !ROLE_OF_KEY[key]) {
      fields[`${field}.type`] =
        "Signatures are the two on the Sign screen. Choose another type.";
    }
    if (
      (question.type === "single_choice" ||
        question.type === "multiple_choice") &&
      question.choices.length === 0
    ) {
      fields[`${field}.choices`] = "Add the options to choose from.";
    }
    if (question.type === "number_total") {
      const sources = question.choices.filter((item) =>
        input.some(
          (other) =>
            other !== question &&
            (other.key?.trim() || "") === item &&
            other.type === "number",
        ),
      );
      if (sources.length === 0) {
        fields[`${field}.choices`] =
          "Name the number questions this one adds up.";
      }
    }
    return { ...question, key, system };
  });
  if (questions.length === 0) {
    fields.questions = "Add at least one question.";
  }
  for (const question of before) {
    if (question.system && !seen.has(question.key)) {
      fields.questions = `"${question.text}" feeds the report or the manifest. It can be moved or reworded, not removed.`;
    }
  }
  for (const [index, question] of questions.entries()) {
    if (!question.skipIfKey) continue;
    const other = questions.find(
      (item) => item.key === question.skipIfKey && item !== question,
    );
    if (!other || questions.indexOf(other) > index) {
      fields[`questions.${index}.skipIfKey`] =
        "Point at a question that comes before this one.";
    } else if (question.skipIfValue === null) {
      fields[`questions.${index}.skipIfValue`] =
        "Say which answer skips this question.";
    }
  }
  if (Object.keys(fields).length > 0) {
    throw badRequest("Check the marked fields.", fields);
  }
  return questions;
}

async function insertVersion(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  form: Form,
  createdBy: string | null,
  questions: ReturnType<typeof checkQuestions>,
): Promise<FormVersion> {
  const [last] = await tx
    .select({ number: formVersions.number })
    .from(formVersions)
    .where(eq(formVersions.formId, form.id))
    .orderBy(desc(formVersions.number))
    .limit(1);
  const [version] = await tx
    .insert(formVersions)
    .values({
      companyId: form.companyId,
      formId: form.id,
      number: (last?.number ?? 0) + 1,
      createdBy,
      createdAt: context.now(),
    })
    .returning();
  if (!version) throw new Error("The form version was not saved.");
  await tx.insert(formQuestions).values(
    questions.map((question, position) => ({
      companyId: form.companyId,
      versionId: version.id,
      position: position + 1,
      key: question.key,
      text: question.text,
      type: question.type,
      required: question.required,
      help: question.help,
      choices: question.choices,
      skipIfKey: question.skipIfKey,
      skipIfValue: question.skipIfValue,
      system: question.system,
    })),
  );
  return version;
}

const nameTaken = (error: unknown) => {
  if (isUniqueViolation(error, "forms_name_key")) {
    throw conflict("A form with this name exists already.", {
      name: "A form with this name exists already.",
    });
  }
  throw error;
};

/** A form with its first version. Without questions it starts from the design. */
export async function createForm(
  context: Pick<AppContext, "now">,
  tx: Transaction,
  companyId: string,
  createdBy: string | null,
  input: Partial<FormInput> & { name: string },
): Promise<Form> {
  const questions = checkQuestions(
    input.questions ?? STARTER_FORM.questions,
    [],
  );
  const [form] = await tx
    .insert(forms)
    .values({
      companyId,
      name: input.name,
      badge: input.badge ?? input.name,
      createdAt: context.now(),
    })
    .returning()
    .catch(nameTaken);
  if (!form) throw new Error("The form was not saved.");
  await insertVersion(context, tx, form, createdBy, questions);
  return form;
}

export function addForm(
  context: AppContext,
  user: CurrentUser,
  input: Partial<FormInput> & { name: string },
) {
  return context.db.transaction(async (tx) => {
    const form = await createForm(context, tx, user.companyId, user.id, input);
    return readForm(tx, user.companyId, form.id);
  });
}

/** Saving makes a new version. Reports in progress keep the old one. */
export function saveForm(
  context: AppContext,
  user: CurrentUser,
  id: string,
  input: FormInput,
) {
  return context.db.transaction(async (tx) => {
    const form = await requireForm(tx, user.companyId, id);
    if (form.archivedAt) throw conflict("This form was removed.");
    const current = await currentVersionOf(tx, form.id);
    const before = await questionsOf(tx, current.id);
    const questions = checkQuestions(input.questions, before);
    await tx
      .update(forms)
      .set({ name: input.name, badge: input.badge })
      .where(eq(forms.id, form.id))
      .catch(nameTaken);
    await insertVersion(context, tx, form, user.id, questions);
    return readForm(tx, user.companyId, form.id);
  });
}

/** A copy under a new name, to change without touching the original. */
export function duplicateForm(
  context: AppContext,
  user: CurrentUser,
  id: string,
  name: string,
) {
  return context.db.transaction(async (tx) => {
    const form = await requireForm(tx, user.companyId, id);
    const current = await currentVersionOf(tx, form.id);
    // Keys are unique within a version, so the copy keeps them: its system
    // questions still feed the totals, the signatures and the manifest.
    const questions = (await questionsOf(tx, current.id)).map((question) => ({
      key: question.key,
      text: question.text,
      type: question.type,
      required: question.required,
      help: question.help,
      choices: question.choices,
      skipIfKey: question.skipIfKey,
      skipIfValue: question.skipIfValue,
    }));
    const copy = await createForm(context, tx, user.companyId, user.id, {
      name,
      badge: form.badge,
      questions,
    });
    return readForm(tx, user.companyId, copy.id);
  });
}

/** A form that no template uses can go. Reports keep their version. */
export async function removeForm(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  const { db, now } = context;
  const form = await requireForm(db, user.companyId, id);
  const [used] = await db
    .select({ name: jobTemplates.name })
    .from(jobTemplates)
    .where(
      and(eq(jobTemplates.formId, form.id), isNull(jobTemplates.archivedAt)),
    );
  if (used) {
    throw conflict(
      `The job template "${used.name}" uses this form. Change the template first.`,
    );
  }
  const versions = await db
    .select({ id: formVersions.id })
    .from(formVersions)
    .where(eq(formVersions.formId, form.id));
  const [open] = await db
    .select({ id: serviceReports.id })
    .from(serviceReports)
    .where(
      and(
        inArray(
          serviceReports.versionId,
          versions.map((version) => version.id),
        ),
        eq(serviceReports.status, "in_progress"),
      ),
    )
    .limit(1);
  if (open) {
    throw conflict("A technician is filling in this form right now.");
  }
  await db
    .update(forms)
    .set({ archivedAt: now() })
    .where(eq(forms.id, form.id));
}

/**
 * The form a job's report uses: the template's, or the company's first one.
 * Null when the company has no form at all.
 */
export async function formForTemplate(
  executor: Executor,
  companyId: string,
  template: { formId: string | null },
): Promise<Form | null> {
  if (template.formId) {
    const [form] = await executor
      .select()
      .from(forms)
      .where(eq(forms.id, template.formId));
    if (form && !form.archivedAt) return form;
  }
  const [first] = await executor
    .select()
    .from(forms)
    .where(and(eq(forms.companyId, companyId), isNull(forms.archivedAt)))
    .orderBy(asc(forms.createdAt))
    .limit(1);
  return first ?? null;
}
