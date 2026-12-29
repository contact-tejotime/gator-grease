import { beforeAll, describe, expect, it } from "vitest";
import { signaturePicture, trapPhoto } from "../src/db/sample/pictures.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import {
  completionSteps,
  type CompletionStep,
} from "../src/modules/reports/service.ts";
import { STARTER_FORM, SYSTEM_KEYS } from "../src/modules/reports/questions.ts";
import { createTestApp, errorOf, type TestUser } from "./helpers.ts";
import { addPlace, addPrices } from "./records.ts";

/*
 * Module 5: the forms builder, the service report on the technician's phone,
 * photos, damage notes, signatures, completing a job, and what the office
 * sees afterwards.
 */

const test = await createTestApp();
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type QuestionView = Json & {
  key: string;
  position: number;
  text: string;
  type: string;
  required: boolean;
  choices: string[];
  skipped: boolean;
  answered: boolean;
  answer: unknown;
  stage: string | null;
};
type ReportAnswer = {
  report: Json & {
    status: string;
    form: string;
    lockedAt: string | null;
    totalGallons: number | null;
    openForBusiness: boolean | null;
  };
  questions: QuestionView[];
  photos: (Json & { stage: string; fileId: string; caption: string | null })[];
  damage: { before: Json | null; after: Json | null };
  signatures: { hauler: Json | null; customer: Json | null };
  progress: { answered: number; total: number; next: number | null };
  missing: { key: string; position: number; text: string }[];
  gallons: { totalGallons: number };
  traps: (Json & { number: number; capacityGallons: number })[];
};
type FormAnswer = Json & {
  name: string;
  version: { number: number };
  questions: (Json & {
    key: string;
    text: string;
    type: string;
    required: boolean;
    help: string | null;
    choices: string[];
    skipIfKey: string | null;
    skipIfValue: string | null;
    system: boolean;
  })[];
};

const TZ = "America/New_York";
let owner: Call;
let office: Call;
let luis: TestUser;
let luisPhone: Call;
let drashyaPhone: Call;
let otherOwner: Call;
let otherOffice: Call;
let otherPhone: Call;
let cleaningId: string;
let truck: string;

const photo = trapPhoto({ dirty: true });
const ink = signaturePicture(1);
const today = () => localDate(test.context.now(), TZ);
let slot = 0;
/** A time of its own for each booking: Luis does one job at a time. */
const nextSlot = () => {
  const index = slot++;
  const hour = 6 + (index % 12);
  return {
    date: addDays(today(), Math.floor(index / 12)),
    time: `${String(hour).padStart(2, "0")}:00`,
  };
};

/** A fresh work order for Luis, started on site today. */
async function startedJob(gallons = [50, 50]) {
  const place = await addPlace(office, gallons);
  const made = await office("post", "/jobs", {
    locationId: place.locationId,
    templateId: cleaningId,
  });
  expect(made.status).toBe(201);
  const job = (made.body as { job: Json & { number: number } }).job;
  await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
  const booked = await office("post", "/bookings", {
    jobId: job.id,
    technicianId: luis.id,
    truckId: truck,
    ...nextSlot(),
  });
  expect(booked.status, JSON.stringify(booked.body)).toBe(201);
  return { ...place, job };
}

async function start(jobId: string) {
  await luisPhone("post", `/tech/jobs/${jobId}/start`).expect(204);
}

const reportOf = async (jobId: string, phone = luisPhone) => {
  const answer = await phone("get", `/tech/jobs/${jobId}/report`);
  expect(answer.status).toBe(200);
  return answer.body as ReportAnswer;
};

const questionOf = (report: ReportAnswer, key: string) => {
  const question = report.questions.find((item) => item.key === key);
  if (!question) throw new Error(`No ${key} question`);
  return question;
};

const answer = (jobId: string, questionId: string, value: unknown) =>
  luisPhone("put", `/tech/jobs/${jobId}/report/answers/${questionId}`, {
    value,
  });

const upload = (
  call: Call,
  url: string,
  data: Buffer,
  type = "image/png",
  name = "photo.png",
) =>
  call("post", url)
    .set("content-type", type)
    .set("x-file-name", encodeURIComponent(name))
    .send(data);

const sign = (jobId: string, role: string, name: string, data = ink) =>
  luisPhone(
    "put",
    `/tech/jobs/${jobId}/signatures/${role}?name=${encodeURIComponent(name)}`,
  )
    .set("content-type", "image/png")
    .send(data);

/** Answers every typed question of the report the way a technician would. */
async function fillIn(jobId: string, gallons: [number, number | null]) {
  const report = await reportOf(jobId);
  for (const question of report.questions) {
    let value: unknown = null;
    switch (question.key) {
      case SYSTEM_KEYS.removalDate:
        value = today();
        break;
      case SYSTEM_KEYS.trap1Gallons:
        value = gallons[0];
        break;
      case SYSTEM_KEYS.otherTrapsGallons:
        value = gallons[1];
        break;
      case SYSTEM_KEYS.grayWaterGallons:
        value = Math.round((gallons[0] + (gallons[1] ?? 0)) * 0.7);
        break;
      case SYSTEM_KEYS.fogGallons:
        value = 26;
        break;
      case SYSTEM_KEYS.serviceResult:
        value = "Completed";
        break;
      default:
        if (question.type === "text") value = "Luis Ramos";
        if (question.type === "long_text") value = "Trap 1: under the sink.";
        if (question.type === "number") value = 3;
        if (question.type === "multiple_choice") value = question.choices;
        if (question.type === "single_choice") value = question.choices[0];
        if (question.type === "date") value = today();
    }
    if (value === null) continue;
    const saved = await answer(jobId, question.id, value);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  }
  return reportOf(jobId);
}

async function photograph(jobId: string, report: ReportAnswer) {
  for (const question of report.questions.filter(
    (item) => item.type === "photo",
  )) {
    const saved = await upload(
      luisPhone,
      `/tech/jobs/${jobId}/photos?questionId=${question.id}`,
      photo,
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  }
  for (const stage of ["before", "after"]) {
    await luisPhone("put", `/tech/jobs/${jobId}/damage-notes/${stage}`, {
      damageSeen: false,
    }).expect(200);
  }
}

beforeAll(async () => {
  const company = await test.createCompany("Report Grease");
  const ownerUser = await test.createUser(company.id, ["admin"], {
    name: "Mitul",
  });
  const officeUser = await test.createUser(company.id, ["admin"], {
    name: "Office Person",
  });
  luis = await test.createUser(company.id, ["technician"], {
    name: "Luis Ramos",
  });
  const drashya = await test.createUser(company.id, ["technician"], {
    name: "Drashya",
  });
  owner = await test.as(ownerUser);
  office = await test.as(officeUser);
  luisPhone = await test.as(luis);
  drashyaPhone = await test.as(drashya);
  ({ cleaningId } = await addPrices(owner));
  const made = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [250, 250],
    defaultDriverId: luis.id,
  });
  expect(made.status).toBe(201);
  truck = (made.body as Json).id;

  const other = await test.createCompany("Other Grease");
  otherOwner = await test.as(
    await test.createUser(other.id, ["admin"], { name: "Other Owner" }),
  );
  otherOffice = await test.as(
    await test.createUser(other.id, ["admin"], { name: "Other Office" }),
  );
  otherPhone = await test.as(
    await test.createUser(other.id, ["technician"], { name: "Other Tech" }),
  );
});

describe("forms", () => {
  let formId: string;

  it("starts a new form from the design; a technician cannot make one", async () => {
    const made = await owner("post", "/forms", { name: "Cleaning report" });
    expect(made.status).toBe(201);
    const form = made.body as FormAnswer;
    formId = form.id;
    expect(form.version.number).toBe(1);
    expect(form.questions).toHaveLength(STARTER_FORM.questions.length);
    expect(form.questions[0]).toMatchObject({
      key: SYSTEM_KEYS.removalDate,
      system: true,
    });
    await luisPhone("post", "/forms", { name: "Not mine" }).expect(403);
    const list = (await office("get", "/forms")).body as {
      forms: { id: string; questionCount: number }[];
    };
    expect(list.forms).toContainEqual(
      expect.objectContaining({ id: formId, questionCount: 23 }),
    );
    expect((await office("get", `/forms/${formId}`)).status).toBe(200);
    // A name is needed, and it is unique.
    const nameless = await owner("post", "/forms", { name: "  " });
    expect(errorOf(nameless).fields).toHaveProperty("name");
    const twice = await owner("post", "/forms", { name: "CLEANING REPORT" });
    expect(twice.status).toBe(409);
  });

  it("checks the questions of a new version", async () => {
    const form = (await owner("get", `/forms/${formId}`)).body as FormAnswer;
    const questions = form.questions.map(
      ({
        key,
        text,
        type,
        required,
        help,
        choices,
        skipIfKey,
        skipIfValue,
      }) => ({
        key,
        text,
        type,
        required,
        help,
        choices,
        skipIfKey,
        skipIfValue,
      }),
    );
    const save = (list: unknown[]) =>
      owner("put", `/forms/${formId}`, {
        name: "Cleaning report",
        badge: "Service report",
        questions: list,
      });

    expect(errorOf(await save([])).fields).toHaveProperty("questions");

    const retyped = await save(
      questions.map((item) =>
        item.key === SYSTEM_KEYS.trap1Gallons
          ? { ...item, type: "text" }
          : item,
      ),
    );
    expect(errorOf(retyped).fields).toHaveProperty("questions.8.type");

    const noChoices = await save([
      ...questions,
      { text: "Grease color", type: "single_choice", choices: [] },
    ]);
    expect(errorOf(noChoices).fields).toHaveProperty("questions.23.choices");

    const badSkip = await save([
      {
        text: "Why was it skipped?",
        type: "text",
        skipIfKey: SYSTEM_KEYS.serviceResult,
        skipIfValue: "Completed",
      },
      ...questions,
    ]);
    expect(errorOf(badSkip).fields).toHaveProperty("questions.0.skipIfKey");

    const signature = await save([
      ...questions,
      { text: "Manager signature", type: "signature" },
    ]);
    expect(errorOf(signature).fields).toHaveProperty("questions.23.type");

    // Reworded, moved, and one question more: version 2.
    const reworded = questions.map((item) =>
      item.key === SYSTEM_KEYS.driverName ? { ...item, text: "Driver" } : item,
    );
    const saved = await save([
      ...reworded.slice(0, 20),
      {
        key: "partial_reason",
        text: "Why was the service partial?",
        type: "long_text",
        skipIfKey: SYSTEM_KEYS.serviceResult,
        skipIfValue: "Completed",
      },
      ...reworded.slice(20),
    ]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const view = saved.body as FormAnswer;
    expect(view.version.number).toBe(2);
    expect(view.questions).toHaveLength(24);
    expect(view.questions[1]?.text).toBe("Driver");
    expect(view.questions[20]).toMatchObject({
      key: "partial_reason",
      system: false,
      required: true,
    });
  });

  it("copies, exports and archives a form", async () => {
    const copy = await owner("post", `/forms/${formId}/duplicate`, {
      name: "Cleaning report, Collier County",
    });
    expect(copy.status, JSON.stringify(copy.body)).toBe(201);
    const copied = copy.body as FormAnswer;
    expect(copied.questions).toHaveLength(24);
    // The copy keeps the keys: its system questions still feed the report.
    expect(copied.questions[20]).toMatchObject({
      key: "partial_reason",
      skipIfKey: SYSTEM_KEYS.serviceResult,
      system: false,
    });
    expect(copied.questions[0]).toMatchObject({
      key: SYSTEM_KEYS.removalDate,
      system: true,
    });

    const file = await office("get", `/forms/${formId}/export`);
    expect(file.status).toBe(200);
    expect(file.headers["content-disposition"]).toContain("attachment");
    const exported = JSON.parse(file.text) as { questions: unknown[] };
    expect(exported.questions).toHaveLength(24);
    expect(exported.questions[0]).not.toHaveProperty("id");

    // A template on the copy keeps it; without the template it can go.
    const template = await owner("patch", `/job-templates/${cleaningId}`, {
      formId: copied.id,
    });
    expect(template.status).toBe(200);
    expect((template.body as { formId: string }).formId).toBe(copied.id);
    expect((await owner("delete", `/forms/${copied.id}`)).status).toBe(409);
    await owner("patch", `/job-templates/${cleaningId}`, {
      formId: formId,
    }).expect(200);
    expect((await owner("delete", `/forms/${copied.id}`)).status).toBe(204);
    const list = (await owner("get", "/forms")).body as {
      forms: { id: string; templates: string[] }[];
    };
    expect(list.forms.map((item) => item.id)).not.toContain(copied.id);
    expect(list.forms.find((item) => item.id === formId)?.templates).toEqual([
      "Grease trap cleaning",
    ]);
    // An archived form cannot go on a template.
    const archived = await owner("patch", `/job-templates/${cleaningId}`, {
      formId: copied.id,
    });
    expect(errorOf(archived).fields).toHaveProperty("formId");
  });

  it("keeps each company's forms to itself", async () => {
    await otherOwner("get", `/forms/${formId}`).expect(404);
    await otherOwner("put", `/forms/${formId}`, {
      name: "Mine now",
      badge: "Mine",
      questions: [{ text: "Anything?", type: "text" }],
    }).expect(404);
    await otherOwner("post", `/forms/${formId}/duplicate`, {
      name: "Copy",
    }).expect(404);
    await otherOwner("delete", `/forms/${formId}`).expect(404);
    await otherOffice("get", `/forms/${formId}/export`).expect(404);
    const theirs = (await otherOwner("get", "/forms")).body as {
      forms: unknown[];
    };
    expect(theirs.forms).toEqual([]);
    // Nor can another company's form go on a template.
    const own = await otherOwner("post", "/forms", { name: "Theirs" });
    const wrong = await owner("patch", `/job-templates/${cleaningId}`, {
      formId: (own.body as Json).id,
    });
    expect(errorOf(wrong).fields).toHaveProperty("formId");
  });
});

describe("the report on the phone", () => {
  it("opens when the technician starts the job", async () => {
    const { job } = await startedJob();
    // Before the start there is nothing to fill in.
    const early = await luisPhone("get", `/tech/jobs/${job.id}/report`);
    expect(errorOf(early).code).toBe("not_started");
    const card = (await office("get", `/jobs/${job.id}`)).body as {
      report: unknown;
    };
    expect(card.report).toBeNull();

    await start(job.id);
    const report = await reportOf(job.id);
    expect(report.report).toMatchObject({
      status: "in_progress",
      form: "Cleaning report",
    });
    expect(report.questions).toHaveLength(24);
    expect(report.progress).toMatchObject({ answered: 0, next: 1 });
    // The "partial" question hides until the result says partial... only
    // once the result is answered.
    expect(questionOf(report, "partial_reason").skipped).toBe(false);
    expect(report.missing.map((item) => item.key)).toContain("damage_before");
    expect(report.traps.map((trap) => trap.capacityGallons)).toEqual([50, 50]);

    const later = (await office("get", `/jobs/${job.id}`)).body as {
      report: { status: string; total: number; positions: { before: number } };
    };
    expect(later.report).toMatchObject({ status: "in_progress", total: 24 });
    expect(later.report.positions.before).toBe(5);

    const phone = (await luisPhone("get", `/tech/jobs/${job.id}`)).body as {
      report: { answered: number };
    };
    expect(phone.report.answered).toBe(0);
  });

  it("checks each answer against its question", async () => {
    const { job } = await startedJob();
    await start(job.id);
    const report = await reportOf(job.id);
    const id = (key: string) => questionOf(report, key).id;
    const checks = report.questions.find(
      (item) => item.type === "multiple_choice",
    );

    for (const [key, value] of [
      [SYSTEM_KEYS.removalDate, "2026-13-45"],
      [SYSTEM_KEYS.removalDate, "tomorrow"],
      [SYSTEM_KEYS.trap1Gallons, "lots"],
      [SYSTEM_KEYS.trap1Gallons, -4],
      [SYSTEM_KEYS.serviceResult, "Perfect"],
      [SYSTEM_KEYS.totalGallons, 96],
      [SYSTEM_KEYS.beforePhotos, "a photo"],
      [SYSTEM_KEYS.haulerSignature, "Luis"],
    ] as const) {
      const wrong = await answer(job.id, id(key), value);
      expect(wrong.status, `${key} ${String(value)}`).toBe(400);
      expect(errorOf(wrong).fields).toHaveProperty("value");
    }
    const unknownOption = await answer(job.id, checks?.id ?? "", [
      "Not a check",
    ]);
    expect(unknownOption.status).toBe(400);
    const twice = await answer(job.id, checks?.id ?? "", [
      checks?.choices[0],
      checks?.choices[0],
    ]);
    expect(twice.status).toBe(400);
    const tooLong = await answer(
      job.id,
      id(SYSTEM_KEYS.findings),
      "x".repeat(4001),
    );
    expect(tooLong.status).toBe(400);
    await luisPhone(
      "put",
      `/tech/jobs/${job.id}/report/answers/00000000-0000-4000-8000-000000000000`,
      { value: "x" },
    ).expect(404);
    await luisPhone(
      "put",
      `/tech/jobs/${job.id}/report/answers/${id(SYSTEM_KEYS.driverName)}`,
      { value: { name: "Luis" } },
    ).expect(400);

    // Good answers count, the total adds itself up, and emptying clears.
    await answer(job.id, id(SYSTEM_KEYS.trap1Gallons), 48).expect(200);
    const second = await answer(
      job.id,
      id(SYSTEM_KEYS.otherTrapsGallons),
      48.004,
    );
    expect(second.status).toBe(200);
    const body = second.body as {
      progress: { answered: number };
      gallons: { totalGallons: number };
      questions: { id: string; answer: unknown; answered: boolean }[];
    };
    expect(body.gallons.totalGallons).toBe(96);
    expect(body.progress.answered).toBe(3);
    expect(
      body.questions.find((item) => item.id === id(SYSTEM_KEYS.totalGallons)),
    ).toMatchObject({ answer: 96, answered: true });
    const name = await answer(
      job.id,
      id(SYSTEM_KEYS.driverName),
      "  Luis Ramos ",
    );
    expect(
      (name.body as { question: { answer: string } }).question.answer,
    ).toBe("Luis Ramos");
    const cleared = await answer(job.id, id(SYSTEM_KEYS.driverName), "");
    expect(
      (cleared.body as { question: { answered: boolean } }).question.answered,
    ).toBe(false);

    // A skip rule hides the question once its answer is given.
    const result = await answer(
      job.id,
      id(SYSTEM_KEYS.serviceResult),
      "Completed",
    );
    const skipped = (
      result.body as {
        questions: { id: string; skipped: boolean }[];
      }
    ).questions.find((item) => item.id === id("partial_reason"));
    expect(skipped?.skipped).toBe(true);
  });

  it("keeps another technician and another company out", async () => {
    const { job } = await startedJob();
    await start(job.id);
    const report = await reportOf(job.id);
    const question = questionOf(report, SYSTEM_KEYS.driverName);
    for (const phone of [drashyaPhone, otherPhone]) {
      await phone("get", `/tech/jobs/${job.id}/report`).expect(404);
      await phone("put", `/tech/jobs/${job.id}/report/answers/${question.id}`, {
        value: "Someone else",
      }).expect(404);
      await phone("put", `/tech/jobs/${job.id}/damage-notes/before`, {
        damageSeen: false,
      }).expect(404);
      expect(
        (await upload(phone, `/tech/jobs/${job.id}/photos?stage=before`, photo))
          .status,
      ).toBe(404);
      await phone("post", `/tech/jobs/${job.id}/complete`, {
        openForBusiness: false,
      }).expect(404);
      await phone("get", `/tech/jobs/${job.id}/summary`).expect(404);
    }
    await otherOffice("get", `/jobs/${job.id}/report`).expect(404);
    await otherOffice("get", `/jobs/${job.id}/report/pdf`).expect(404);
    await otherOffice("get", `/jobs/${job.id}/photos`).expect(404);
    await otherOffice("get", `/jobs/${job.id}/photos.zip`).expect(404);
    expect(
      (await upload(otherOffice, `/jobs/${job.id}/photos?stage=other`, photo))
        .status,
    ).toBe(404);
  });

  it("takes photos, and shows them only to the people of the job", async () => {
    const { job } = await startedJob();
    await start(job.id);
    const report = await reportOf(job.id);
    const before = questionOf(report, SYSTEM_KEYS.beforePhotos);
    const url = `/tech/jobs/${job.id}/photos`;

    const wrongType = await upload(
      luisPhone,
      `${url}?questionId=${before.id}`,
      Buffer.from("%PDF-1.7 not a photo"),
      "application/pdf",
    );
    expect(errorOf(wrongType).code).toBe("wrong_file_type");
    const notPhotoQuestion = await upload(
      luisPhone,
      `${url}?questionId=${questionOf(report, SYSTEM_KEYS.driverName).id}`,
      photo,
    );
    expect(errorOf(notPhotoQuestion).fields).toHaveProperty("questionId");
    const nowhere = await upload(luisPhone, url, photo);
    expect(errorOf(nowhere).fields).toHaveProperty("stage");
    expect(
      (await upload(luisPhone, `${url}?latitude=200&stage=before`, photo))
        .status,
    ).toBe(400);

    // A photo sent later keeps when it was taken; the future does not count.
    const takenAt = new Date(test.context.now().getTime() - 20 * 60_000);
    const saved = await upload(
      luisPhone,
      `${url}?questionId=${before.id}&caption=Trap%201&takenAt=${encodeURIComponent(takenAt.toISOString())}&latitude=26.6&longitude=-81.6`,
      photo,
    );
    expect(saved.status).toBe(201);
    const first = (
      saved.body as {
        photo: Json & { fileId: string; takenAt: string; position: number };
      }
    ).photo;
    expect(first).toMatchObject({ stage: "before", position: 1 });
    expect(first.takenAt).toBe(takenAt.toISOString());
    const future = await upload(
      luisPhone,
      `${url}?stage=before&takenAt=${encodeURIComponent(addDays(today(), 3) + "T00:00:00Z")}`,
      photo,
    );
    const second = (
      future.body as {
        photo: { id: string; takenAt: string; position: number };
      }
    ).photo;
    expect(second.position).toBe(2);
    expect(second.takenAt).toBe(test.context.now().toISOString());

    // The technician of the job and the office open the file; nobody else.
    expect((await luisPhone("get", `/files/${first.fileId}`)).body).toEqual(
      photo,
    );
    await office("get", `/files/${first.fileId}`).expect(200);
    await drashyaPhone("get", `/files/${first.fileId}`).expect(404);
    await otherOffice("get", `/files/${first.fileId}`).expect(404);

    const caption = await luisPhone("patch", `/tech/photos/${first.id}`, {
      caption: "Trap 1, lid off",
    });
    expect(caption.status).toBe(200);
    await drashyaPhone("patch", `/tech/photos/${first.id}`, {
      caption: "Mine",
    }).expect(404);
    await otherPhone("delete", `/tech/photos/${first.id}`).expect(404);

    // Retake: the photo and its file are gone.
    await luisPhone("delete", `/tech/photos/${second.id}`).expect(204);
    const shown = await reportOf(job.id);
    expect(shown.photos.map((item) => item.id)).toEqual([first.id]);
    expect(questionOf(shown, SYSTEM_KEYS.beforePhotos).answered).toBe(true);

    // The office adds a photo the customer emailed; the phone cannot change it.
    const fromOffice = await upload(
      office,
      `/jobs/${job.id}/photos?stage=other&caption=From%20the%20customer`,
      photo,
    );
    expect(fromOffice.status).toBe(201);
    const officePhoto = (fromOffice.body as { photo: Json }).photo;
    expect(officePhoto).toMatchObject({ source: "office", stage: "other" });
    await luisPhone("delete", `/tech/photos/${officePhoto.id}`).expect(409);
    const page = (await office("get", `/jobs/${job.id}/photos`)).body as {
      locked: boolean;
      photos: { source: string }[];
    };
    expect(page.locked).toBe(false);
    expect(page.photos.map((item) => item.source).sort()).toEqual([
      "office",
      "technician",
    ]);
    const card = (await office("get", `/jobs/${job.id}`)).body as {
      diary: { text: string }[];
    };
    expect(card.diary.map((item) => item.text)).toEqual(
      expect.arrayContaining([
        'Photo added: before cleaning, "Trap 1".',
        "Photo removed: before cleaning.",
        'Photo added: other, "From the customer". Added from the office.',
      ]),
    );
  });

  it("notes damage with a description and photos of this job", async () => {
    const { job } = await startedJob();
    await start(job.id);
    const other = await startedJob();
    await start(other.job.id);
    const before = questionOf(await reportOf(job.id), SYSTEM_KEYS.beforePhotos);
    const shot = await upload(
      luisPhone,
      `/tech/jobs/${job.id}/photos?questionId=${before.id}`,
      photo,
    );
    const photoId = (shot.body as { photo: Json }).photo.id;
    const elsewhere = await upload(
      luisPhone,
      `/tech/jobs/${other.job.id}/photos?stage=before`,
      photo,
    );
    const url = `/tech/jobs/${job.id}/damage-notes/before`;

    const silent = await luisPhone("put", url, { damageSeen: true });
    expect(errorOf(silent).fields).toHaveProperty("description");
    const wrongPhoto = await luisPhone("put", url, {
      damageSeen: true,
      description: "Cracked tile",
      photoIds: [(elsewhere.body as { photo: Json }).photo.id],
    });
    expect(errorOf(wrongPhoto).fields).toHaveProperty("photoIds");
    await luisPhone("put", `/tech/jobs/${job.id}/damage-notes/during`, {
      damageSeen: false,
    }).expect(404);

    const saved = await luisPhone("put", url, {
      damageSeen: true,
      description: "Cracked floor tile left of trap 1. See photo 3.",
      photoIds: [photoId],
    });
    expect(saved.status).toBe(200);
    const body = saved.body as {
      damage: { damageSeen: boolean; photoIds: string[] };
      missing: { key: string }[];
    };
    expect(body.damage).toMatchObject({
      damageSeen: true,
      photoIds: [photoId],
    });
    expect(body.missing.map((item) => item.key)).not.toContain("damage_before");
    // Saving the same again writes no second diary line.
    await luisPhone("put", url, {
      damageSeen: true,
      description: "Cracked floor tile left of trap 1. See photo 3.",
      photoIds: [photoId],
    }).expect(200);
    const card = (await office("get", `/jobs/${job.id}`)).body as {
      diary: { text: string }[];
    };
    expect(
      card.diary.filter((item) => item.text.startsWith("Damage noted")),
    ).toHaveLength(1);
  });

  it("measures a trap the crew only estimated", async () => {
    const place = await addPlace(office, [50]);
    const location = (await office("get", `/locations/${place.locationId}`))
      .body as { traps: Json[] };
    const trapId = location.traps[0]?.id ?? "";
    await office("patch", `/traps/${trapId}`, {
      capacityEstimated: true,
    }).expect(200);
    const made = await office("post", "/jobs", {
      locationId: place.locationId,
      templateId: cleaningId,
    });
    const jobId = (made.body as { job: Json }).job.id;
    await office("post", `/jobs/${jobId}/make-work-order`).expect(204);
    await office("post", "/bookings", {
      jobId,
      technicianId: luis.id,
      truckId: truck,
      ...nextSlot(),
    }).expect(201);

    const url = `/tech/traps/${trapId}/confirm-size`;
    await drashyaPhone("post", url, { capacityGallons: 75 }).expect(404);
    await otherPhone("post", url, { capacityGallons: 75 }).expect(404);
    await luisPhone("post", url, { capacityGallons: 0 }).expect(400);
    const saved = await luisPhone("post", url, { capacityGallons: 75 });
    expect(saved.status).toBe(200);
    expect((saved.body as { trap: Json }).trap).toMatchObject({
      capacityGallons: 75,
      capacityEstimated: false,
    });
    const card = (await office("get", `/jobs/${jobId}`)).body as {
      diary: { text: string }[];
    };
    expect(card.diary[0]?.text).toBe(
      "Trap 1 measured at 75 gallons. Was 50 gallons, estimated: check the price.",
    );
  });
});

describe("completing the job", () => {
  it("completes with a form that dropped every question it started with", async () => {
    const made = await owner("post", "/forms", { name: "One question" });
    const form = made.body as FormAnswer;
    const saved = await owner("put", `/forms/${form.id}`, {
      name: "One question",
      badge: "Service report",
      questions: [{ text: "All done?", type: "text", required: true }],
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect((saved.body as FormAnswer).questions).toHaveLength(1);
    await owner("patch", `/job-templates/${cleaningId}`, {
      formId: form.id,
    }).expect(200);
    try {
      const { job } = await startedJob();
      await start(job.id);
      const report = await reportOf(job.id);
      expect(report.questions).toHaveLength(1);
      await answer(job.id, report.questions[0]?.id ?? "", "Yes").expect(200);
      // Open for business, and still nobody is asked to sign.
      const done = await luisPhone("post", `/tech/jobs/${job.id}/complete`, {
        openForBusiness: true,
      });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body).toMatchObject({
        job: { status: "completed" },
        gallons: { total: 0 },
      });
      await office("get", `/jobs/${job.id}/report/pdf`).expect(200);
    } finally {
      await owner("patch", `/job-templates/${cleaningId}`, {
        formId: null,
      }).expect(200);
    }
  });

  it("refuses until every answer, photo, damage note and signature is there", async () => {
    const { job } = await startedJob();
    await start(job.id);
    const complete = (openForBusiness: boolean) =>
      luisPhone("post", `/tech/jobs/${job.id}/complete`, { openForBusiness });

    const empty = await complete(false);
    expect(errorOf(empty).code).toBe("report_incomplete");
    const { missing } = errorOf(empty).details as {
      missing: { key: string }[];
    };
    expect(missing.map((item) => item.key)).toEqual(
      expect.arrayContaining([
        SYSTEM_KEYS.removalDate,
        SYSTEM_KEYS.beforePhotos,
        "damage_before",
        SYSTEM_KEYS.haulerSignature,
      ]),
    );
    await luisPhone("post", `/tech/jobs/${job.id}/complete`, {}).expect(400);

    const report = await fillIn(job.id, [48, 48]);
    await photograph(job.id, report);
    const notSigned = await complete(false);
    expect(errorOf(notSigned).message).toContain("Hauler signature");

    // Signatures: a PNG drawing and a name.
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    expect(errorOf(await sign(job.id, "hauler", "Luis Ramos", jpeg)).code).toBe(
      "wrong_file_type",
    );
    expect((await sign(job.id, "hauler", " ")).status).toBe(400);
    expect((await sign(job.id, "operator", "Luis Ramos")).status).toBe(404);
    expect((await sign(job.id, "hauler", "Luis Ramos")).status).toBe(200);

    // The restaurant is open: the person there signs too.
    const open = await complete(true);
    expect(errorOf(open).message).toContain("Customer signature");
    expect((await sign(job.id, "customer", "Ken Wu")).status).toBe(200);

    const seen: number[] = [];
    const step: CompletionStep = (_context, _tx, input) => {
      seen.push(input.gallons.totalGallons);
      return Promise.resolve();
    };
    completionSteps.push(step);
    try {
      const done = await complete(true);
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body).toMatchObject({
        job: { status: "completed" },
        report: {
          status: "held",
          signatures: [
            { role: "hauler", name: "Luis Ramos" },
            { role: "customer", name: "Ken Wu" },
          ],
        },
        gallons: { total: 96, grayWater: 67, fog: 26 },
      });
    } finally {
      completionSteps.splice(completionSteps.indexOf(step), 1);
    }
    expect(seen).toEqual([96]);

    const card = (await office("get", `/jobs/${job.id}`)).body as {
      job: { status: string; closedAt: string | null };
      booking: unknown;
      report: { status: string; lockedAt: string; totalGallons: number };
      diary: { text: string }[];
    };
    expect(card.job.status).toBe("completed");
    expect(card.job.closedAt).not.toBeNull();
    // The visit is no longer open on the board.
    expect(card.booking).toBeNull();
    expect(card.report).toMatchObject({ status: "held", totalGallons: 96 });
    expect(card.diary.map((item) => item.text)).toEqual(
      expect.arrayContaining([
        "Completed on site. 96 gallons removed. Service report signed and locked.",
        "Service report PDF made.",
      ]),
    );

    // Locked: the phone reads it and changes nothing.
    const locked = await reportOf(job.id);
    expect(locked.report).toMatchObject({
      status: "held",
      openForBusiness: true,
      totalGallons: 96,
    });
    const question = questionOf(locked, SYSTEM_KEYS.driverName);
    expect(errorOf(await answer(job.id, question.id, "Changed")).code).toBe(
      "report_locked",
    );
    expect(
      (
        await upload(
          luisPhone,
          `/tech/jobs/${job.id}/photos?stage=after`,
          photo,
        )
      ).status,
    ).toBe(409);
    await luisPhone("delete", `/tech/photos/${locked.photos[0]?.id}`).expect(
      409,
    );
    expect((await sign(job.id, "hauler", "Someone")).status).toBe(409);
    expect(errorOf(await complete(false)).code).toBe("report_locked");

    const summary = await luisPhone("get", `/tech/jobs/${job.id}/summary`);
    expect(summary.body).toMatchObject({
      gallons: { total: 96 },
      report: { status: "held", photos: 3 },
    });
    expect((summary.body as { finishedAt: string | null }).finishedAt).toBe(
      test.context.now().toISOString(),
    );
  });

  it("gives the office the report, its PDF and a zip of the photos", async () => {
    const { job } = await startedJob([100]);
    await start(job.id);

    // While it is filled in, the PDF is a draft.
    const draft = await office("get", `/jobs/${job.id}/report/pdf`);
    expect(draft.status).toBe(200);
    expect(draft.headers["content-type"]).toBe("application/pdf");
    expect(draft.headers["content-disposition"]).toContain("draft");

    const report = await fillIn(job.id, [90, null]);
    await photograph(job.id, report);
    await sign(job.id, "hauler", "Luis Ramos").expect(200);
    await luisPhone("post", `/tech/jobs/${job.id}/complete`, {
      openForBusiness: false,
    }).expect(200);

    const view = await office("get", `/jobs/${job.id}/report`);
    expect(view.status).toBe(200);
    expect((view.body as ReportAnswer).report).toMatchObject({
      status: "held",
      totalGallons: 90,
      openForBusiness: false,
    });
    const pdf = await office("get", `/jobs/${job.id}/report/pdf`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(pdf.headers["content-disposition"]).not.toContain("draft");
    const bytes = pdf.body as Buffer;
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // The same kept PDF the second time.
    const again = await office("get", `/jobs/${job.id}/report/pdf`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(Buffer.compare(again.body as Buffer, bytes)).toBe(0);

    const zip = await office("get", `/jobs/${job.id}/photos.zip`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(zip.status).toBe(200);
    expect(zip.headers["content-disposition"]).toContain(
      `job-${job.number}-photos.zip`,
    );
    const data = zip.body as Buffer;
    expect(data.readUInt32LE(0)).toBe(0x04034b50);
    // The end record counts the files: one per photo question.
    const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    expect(data.readUInt16LE(end + 10)).toBe(3);

    // The office can still add a photo to a locked report.
    const added = await upload(
      office,
      `/jobs/${job.id}/photos?stage=after&caption=Taken%20by%20the%20manager`,
      photo,
    );
    expect(added.status).toBe(201);
    const page = (await office("get", `/jobs/${job.id}/photos`)).body as {
      locked: boolean;
      photos: unknown[];
    };
    expect(page).toMatchObject({ locked: true });
    expect(page.photos).toHaveLength(4);
    const bad = await upload(
      office,
      `/jobs/${job.id}/photos?stage=inside`,
      photo,
    );
    expect(bad.status).toBe(400);
  });

  it("starts with the starter form when the company has none", async () => {
    // The other company has one form, made in the forms test. A company
    // with none gets the design's form when its first job starts.
    const company = await test.createCompany("New Grease");
    const boss = await test.as(
      await test.createUser(company.id, ["admin"], { name: "New Owner" }),
    );
    const tech = await test.createUser(company.id, ["technician"], {
      name: "New Tech",
    });
    const phone = await test.as(tech);
    const { cleaningId: templateId } = await addPrices(boss);
    const place = await addPlace(boss, [50]);
    const made = await boss("post", "/jobs", {
      locationId: place.locationId,
      templateId,
    });
    const jobId = (made.body as { job: Json }).job.id;
    await boss("post", `/jobs/${jobId}/make-work-order`).expect(204);
    await boss("post", "/bookings", {
      jobId,
      technicianId: tech.id,
      date: today(),
      time: "10:00",
    }).expect(201);
    await phone("post", `/tech/jobs/${jobId}/start`).expect(204);
    const report = await reportOf(jobId, phone);
    expect(report.report.form).toBe(STARTER_FORM.name);
    const forms = (await boss("get", "/forms")).body as { forms: unknown[] };
    expect(forms.forms).toHaveLength(1);
  });
});
