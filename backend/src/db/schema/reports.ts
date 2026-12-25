import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { files, users } from "./auth.ts";
import { identity, moment } from "./columns.ts";
import { forms, jobs } from "./jobs.ts";

/*
 * Module 5: the versions and questions of the forms the owner builds (the
 * forms themselves are in jobs.ts), the service report a technician fills in
 * on site, its photos, the damage notes and the signatures.
 */

/** What a question asks for. number_total is added up from other numbers. */
export const answerType = pgEnum("answer_type", [
  "date",
  "text",
  "long_text",
  "number",
  "number_total",
  "single_choice",
  "multiple_choice",
  "photo",
  "signature",
]);

/**
 * Saving a form makes a new version. A report keeps the version it started
 * on, so an old report always shows the questions it answered.
 */
export const formVersions = pgTable(
  "form_versions",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    formId: uuid("form_id").notNull(),
    number: integer("number").notNull(),
    createdBy: uuid("created_by"),
  },
  (table) => [
    foreignKey({
      name: "form_versions_form_fk",
      columns: [table.companyId, table.formId],
      foreignColumns: [forms.companyId, forms.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "form_versions_created_by_fk",
      columns: [table.companyId, table.createdBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("form_versions_company_id_id_key").on(table.companyId, table.id),
    unique("form_versions_number_key").on(table.formId, table.number),
  ],
);

export const formQuestions = pgTable(
  "form_questions",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    versionId: uuid("version_id").notNull(),
    position: integer("position").notNull(),
    /**
     * The same across versions, so answers and skip rules keep their meaning.
     * System questions have a fixed key: the report and the manifest read
     * them by it. Other questions get a random one.
     */
    key: text("key").notNull(),
    text: text("text").notNull(),
    type: answerType("type").notNull(),
    required: boolean("required").notNull().default(true),
    help: text("help"),
    choices: text("choices")
      .array()
      .notNull()
      .default(sql`'{}'`),
    /** Hide this question when the question with this key has this answer. */
    skipIfKey: text("skip_if_key"),
    skipIfValue: text("skip_if_value"),
    /** Set on the questions the report and the manifest read. */
    system: boolean("system").notNull().default(false),
  },
  (table) => [
    foreignKey({
      name: "form_questions_version_fk",
      columns: [table.companyId, table.versionId],
      foreignColumns: [formVersions.companyId, formVersions.id],
    }).onDelete("cascade"),
    unique("form_questions_company_id_id_key").on(table.companyId, table.id),
    unique("form_questions_key_key").on(table.versionId, table.key),
    index("form_questions_version_idx").on(table.versionId, table.position),
  ],
);

/**
 * in_progress: the technician is filling it in. held: finished and locked,
 * waiting for full payment. sent: emailed to the customer.
 */
export const reportStatus = pgEnum("report_status", [
  "in_progress",
  "held",
  "sent",
]);

export const serviceReports = pgTable(
  "service_reports",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    versionId: uuid("version_id").notNull(),
    status: reportStatus("status").notNull().default("in_progress"),
    /** Copied from the answers when the report is completed. */
    totalGallons: integer("total_gallons"),
    grayWaterGallons: integer("gray_water_gallons"),
    fogGallons: integer("fog_gallons"),
    /** "Completed", "Completed with exceptions" or "Partial". */
    result: text("result"),
    /**
     * Asked on the Sign screen: was the restaurant open? Then the person there
     * must sign. The manifest prints it as "service during business hours".
     */
    openForBusiness: boolean("open_for_business"),
    startedBy: uuid("started_by"),
    completedBy: uuid("completed_by"),
    lockedAt: moment("locked_at"),
    sentAt: moment("sent_at"),
    pdfFileId: uuid("pdf_file_id"),
  },
  (table) => [
    foreignKey({
      name: "service_reports_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "service_reports_version_fk",
      columns: [table.companyId, table.versionId],
      foreignColumns: [formVersions.companyId, formVersions.id],
    }),
    foreignKey({
      name: "service_reports_started_by_fk",
      columns: [table.companyId, table.startedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "service_reports_completed_by_fk",
      columns: [table.companyId, table.completedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    foreignKey({
      name: "service_reports_pdf_fk",
      columns: [table.companyId, table.pdfFileId],
      foreignColumns: [files.companyId, files.id],
    }),
    unique("service_reports_company_id_id_key").on(table.companyId, table.id),
    unique("service_reports_job_key").on(table.jobId),
    check(
      "service_reports_locked_when_held",
      sql`(${table.status} = 'in_progress') = (${table.lockedAt} is null)`,
    ),
  ],
);

/** One answer per question. Photos and signatures are rows of their own. */
export const reportAnswers = pgTable(
  "report_answers",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    reportId: uuid("report_id").notNull(),
    questionId: uuid("question_id").notNull(),
    /** Text, number, or a list of choices, as the question type says. */
    value: jsonb("value").notNull(),
    answeredBy: uuid("answered_by"),
    answeredAt: moment("answered_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "report_answers_report_fk",
      columns: [table.companyId, table.reportId],
      foreignColumns: [serviceReports.companyId, serviceReports.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "report_answers_question_fk",
      columns: [table.companyId, table.questionId],
      foreignColumns: [formQuestions.companyId, formQuestions.id],
    }),
    foreignKey({
      name: "report_answers_answered_by_fk",
      columns: [table.companyId, table.answeredBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("report_answers_question_key").on(table.reportId, table.questionId),
  ],
);

/** The photo questions of the report. "other" stays on the job, unprinted. */
export const photoStage = pgEnum("photo_stage", [
  "before",
  "after",
  "work_area",
  "other",
]);

export const photoSource = pgEnum("photo_source", ["technician", "office"]);

export const photos = pgTable(
  "photos",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    /** The report question it answers, when a technician took it. */
    questionId: uuid("question_id"),
    stage: photoStage("stage").notNull(),
    fileId: uuid("file_id").notNull(),
    /** "Trap 1, lid on" */
    caption: text("caption"),
    takenAt: moment("taken_at").notNull(),
    takenBy: uuid("taken_by"),
    /** Where the phone was. Empty for photos added from the office. */
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    source: photoSource("source").notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    foreignKey({
      name: "photos_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "photos_question_fk",
      columns: [table.companyId, table.questionId],
      foreignColumns: [formQuestions.companyId, formQuestions.id],
    }),
    foreignKey({
      name: "photos_file_fk",
      columns: [table.companyId, table.fileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "photos_taken_by_fk",
      columns: [table.companyId, table.takenBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("photos_company_id_id_key").on(table.companyId, table.id),
    index("photos_job_idx").on(table.jobId, table.stage, table.position),
  ],
);

export const damageStage = pgEnum("damage_stage", ["before", "after"]);

/**
 * "Any damage?", asked with the before photos and again with the after
 * photos. It protects the company when a customer later says the crew broke
 * something.
 */
export const damageNotes = pgTable(
  "damage_notes",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    stage: damageStage("stage").notNull(),
    damageSeen: boolean("damage_seen").notNull(),
    /** What and where. Needed when damage was seen. */
    description: text("description"),
    recordedBy: uuid("recorded_by"),
    recordedAt: moment("recorded_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "damage_notes_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "damage_notes_recorded_by_fk",
      columns: [table.companyId, table.recordedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("damage_notes_company_id_id_key").on(table.companyId, table.id),
    unique("damage_notes_stage_key").on(table.jobId, table.stage),
    check(
      "damage_notes_seen_has_description",
      sql`not ${table.damageSeen} or ${table.description} is not null`,
    ),
  ],
);

/** The photos that show the damage. */
export const damageNotePhotos = pgTable(
  "damage_note_photos",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    noteId: uuid("note_id").notNull(),
    photoId: uuid("photo_id").notNull(),
  },
  (table) => [
    foreignKey({
      name: "damage_note_photos_note_fk",
      columns: [table.companyId, table.noteId],
      foreignColumns: [damageNotes.companyId, damageNotes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "damage_note_photos_photo_fk",
      columns: [table.companyId, table.photoId],
      foreignColumns: [photos.companyId, photos.id],
    }).onDelete("cascade"),
    unique("damage_note_photos_key").on(table.noteId, table.photoId),
  ],
);

/**
 * hauler: the technician. customer: the person at the restaurant. operator:
 * the person at the disposal facility, on a load (module 6).
 */
export const signatureRole = pgEnum("signature_role", [
  "hauler",
  "customer",
  "operator",
]);

/** A drawn signature, kept as a picture with the typed name. */
export const signatures = pgTable(
  "signatures",
  {
    ...identity(),
    companyId: uuid("company_id").notNull(),
    jobId: uuid("job_id").notNull(),
    role: signatureRole("role").notNull(),
    name: text("name").notNull(),
    fileId: uuid("file_id").notNull(),
    signedBy: uuid("signed_by"),
    signedAt: moment("signed_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "signatures_job_fk",
      columns: [table.companyId, table.jobId],
      foreignColumns: [jobs.companyId, jobs.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "signatures_file_fk",
      columns: [table.companyId, table.fileId],
      foreignColumns: [files.companyId, files.id],
    }),
    foreignKey({
      name: "signatures_signed_by_fk",
      columns: [table.companyId, table.signedBy],
      foreignColumns: [users.companyId, users.id],
    }),
    unique("signatures_company_id_id_key").on(table.companyId, table.id),
    unique("signatures_role_key").on(table.jobId, table.role),
  ],
);
