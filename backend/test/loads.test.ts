import { PDFDocument } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { signaturePicture, ticketPhoto } from "../src/db/sample/pictures.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import {
  daysLeftOf,
  dueOnOf,
  FLORIDA_RULE,
  gapWords,
  keepUntilOf,
} from "../src/modules/loads/rules.ts";
import { isPlaceholder } from "../src/lib/placeholders.ts";
import { SYSTEM_KEYS } from "../src/modules/reports/questions.ts";
import { manifestPdf, type PrintedManifest } from "../src/pdf/manifest.ts";
import { createTestApp, errorOf, type TestUser } from "./helpers.ts";
import { addPlace, addPrices } from "./records.ts";

/*
 * Module 6: completing a job puts its gallons on the truck's load and makes
 * its manifest; the disposal run empties the load and starts the 30 days;
 * the office closes the load and sends the manifest.
 */

const test = await createTestApp({ messagesOn: true });
const quiet = await createTestApp();
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type LoadView = Json & {
  label: string;
  number: number;
  status: string;
  collectedGallons: number;
  gapGallons: number | null;
  gapText: string | null;
  signed: boolean;
  pickups: (Json & {
    jobId: string | null;
    gallons: number;
    note: string | null;
    manifest: { id: string; label: string; status: string } | null;
  })[];
  disposal: (Json & { ticketPhotoFileId: string | null }) | null;
};
type ManifestAnswer = {
  manifest: Json & {
    label: string;
    status: string;
    dueOn: string | null;
    daysLeft: number | null;
    keepUntil: string | null;
    sentHow: string | null;
  };
  printed: PrintedManifest;
  missing: { part: string; text: string; fix: string }[];
  recipients: {
    restaurant: string[];
    county: { name: string; email: string | null };
    city: { name: string; email: string | null; saved: boolean };
  };
  deliveries?: { to: string; group: string; status: string }[];
  sent?: boolean;
};

const TZ = "America/New_York";
let owner: Call;
let office: Call;
let luis: TestUser;
let luisPhone: Call;
let drashyaPhone: Call;
let otherOffice: Call;
let otherOwner: Call;
let otherPhone: Call;
let cleaningId: string;
let truck: string;
let companyId: string;

const ink = signaturePicture(3);
const ticket = ticketPhoto(1);
const today = () => localDate(test.context.now(), TZ);
let slot = 0;
const nextSlot = () => {
  const index = slot++;
  return {
    date: addDays(today(), Math.floor(index / 12)),
    time: `${String(6 + (index % 12)).padStart(2, "0")}:00`,
  };
};

/** A job for Luis on Truck 1, completed with these gallons. */
async function completedJob(trap1: number, others: number | null = null) {
  const place = await addPlace(office, others === null ? [100] : [100, 50], {
    zip: "33971",
    contactEmail: "ken@diner.test",
  });
  const made = await office("post", "/jobs", {
    locationId: place.locationId,
    templateId: cleaningId,
  });
  const job = (made.body as { job: Json & { number: number } }).job;
  await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
  const booked = await office("post", "/bookings", {
    jobId: job.id,
    technicianId: luis.id,
    truckId: truck,
    ...nextSlot(),
  });
  expect(booked.status, JSON.stringify(booked.body)).toBe(201);
  await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
  const report = (await luisPhone("get", `/tech/jobs/${job.id}/report`))
    .body as {
    questions: (Json & { key: string; type: string; choices: string[] })[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === SYSTEM_KEYS.trap1Gallons) value = trap1;
    else if (question.key === SYSTEM_KEYS.otherTrapsGallons) value = others;
    else if (question.key === SYSTEM_KEYS.trapCondition) {
      value = "Trap 1: lid cracked, baffle good.";
    } else if (question.key === SYSTEM_KEYS.customerName) value = "Ken Wu";
    else if (question.key === SYSTEM_KEYS.serviceResult) value = "Completed";
    else if (question.type === "date") value = today();
    else if (question.type === "text") value = "Luis Ramos";
    else if (question.type === "long_text") value = "All good.";
    else if (question.type === "number") value = 4;
    else if (question.type === "multiple_choice") value = question.choices;
    else if (question.type === "single_choice") value = question.choices[0];
    else if (question.type === "photo") {
      await luisPhone(
        "post",
        `/tech/jobs/${job.id}/photos?questionId=${question.id}`,
      )
        .set("content-type", "image/png")
        .send(ticket)
        .expect(201);
    }
    if (value === null) continue;
    await luisPhone(
      "put",
      `/tech/jobs/${job.id}/report/answers/${question.id}`,
      { value },
    ).expect(200);
  }
  for (const stage of ["before", "after"]) {
    await luisPhone("put", `/tech/jobs/${job.id}/damage-notes/${stage}`, {
      damageSeen: false,
    }).expect(200);
  }
  for (const [role, name] of [
    ["hauler", "Luis Ramos"],
    ["customer", "Ken Wu"],
  ]) {
    await luisPhone(
      "put",
      `/tech/jobs/${job.id}/signatures/${role}?name=${encodeURIComponent(name ?? "")}`,
    )
      .set("content-type", "image/png")
      .send(ink)
      .expect(200);
  }
  const done = await luisPhone("post", `/tech/jobs/${job.id}/complete`, {
    openForBusiness: true,
  });
  expect(done.status, JSON.stringify(done.body)).toBe(200);
  return { ...place, job };
}

const loadsOf = async () =>
  (await office("get", "/loads")).body as {
    trucks: (Json & { name: string; openLoad: LoadView | null })[];
    toClose: LoadView[];
    closed: LoadView[];
  };

const manifestOf = async (id: string, call = office) => {
  const answer = await call("get", `/manifests/${id}`);
  expect(answer.status).toBe(200);
  return answer.body as ManifestAnswer;
};

const upload = (call: Call, url: string, data: Buffer, type = "image/png") =>
  call("put", url).set("content-type", type).send(data);

/** The technician's disposal run: ticket, both signatures, the gallons. */
async function dispose(loadId: string, received: number) {
  await upload(luisPhone, `/tech/loads/${loadId}/ticket-photo`, ticket).expect(
    200,
  );
  await upload(
    luisPhone,
    `/tech/loads/${loadId}/signatures/hauler?name=Luis%20Ramos`,
    ink,
  ).expect(200);
  await upload(
    luisPhone,
    `/tech/loads/${loadId}/signatures/operator?name=Dale%20Moore`,
    ink,
  ).expect(200);
  const saved = await luisPhone("put", `/tech/loads/${loadId}/disposal`, {
    disposedOn: today(),
    gallonsReceived: received,
    ticketNumber: "T-55871",
    operatorName: "Dale Moore",
    note: null,
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  return (saved.body as { load: LoadView }).load;
}

beforeAll(async () => {
  const company = await test.createCompany("Load Grease");
  companyId = company.id;
  owner = await test.as(
    await test.createUser(company.id, ["admin"], { name: "Mitul" }),
  );
  office = await test.as(
    await test.createUser(company.id, ["admin"], { name: "Office Person" }),
  );
  luis = await test.createUser(company.id, ["technician"], {
    name: "Luis Ramos",
  });
  luisPhone = await test.as(luis);
  drashyaPhone = await test.as(
    await test.createUser(company.id, ["technician"], { name: "Drashya" }),
  );
  ({ cleaningId } = await addPrices(owner));
  const made = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [250, 250, 250, 250],
    defaultDriverId: luis.id,
  });
  truck = (made.body as Json).id;

  const other = await test.createCompany("Other Load Grease");
  otherOffice = await test.as(
    await test.createUser(other.id, ["admin"], { name: "Other Office" }),
  );
  otherOwner = await test.as(
    await test.createUser(other.id, ["admin"], { name: "Other Owner" }),
  );
  otherPhone = await test.as(
    await test.createUser(other.id, ["technician"], { name: "Other Tech" }),
  );
});

describe("manifest rules", () => {
  it("counts the 30 days from the disposal, as Florida's form says", () => {
    // M-1024: removed 2 Dec, disposed 4 Dec, today is 23 Dec.
    const dueOn = dueOnOf(FLORIDA_RULE, {
      removedOn: "2026-12-02",
      disposedOn: "2026-12-04",
    });
    expect(dueOn).toBe("2027-01-03");
    expect(daysLeftOf(dueOn ?? "", "2026-12-23")).toBe(11);
    // M-1033 is still on the truck: no countdown yet.
    expect(
      dueOnOf(FLORIDA_RULE, { removedOn: "2026-12-23", disposedOn: null }),
    ).toBeNull();
    expect(
      dueOnOf(
        { days: 15, countedFrom: "removal" },
        { removedOn: "2026-12-23", disposedOn: null },
      ),
    ).toBe("2027-01-07");
    expect(daysLeftOf("2026-12-20", "2026-12-23")).toBe(-3);
    expect(gapWords(40)).toBe("40 gallons less than collected");
    expect(gapWords(-1)).toBe("1 gallon more than collected");
    expect(keepUntilOf("2028-02-29", { yearsKept: 1 })).toBe("2029-03-01");
    expect(keepUntilOf("2026-12-28", { yearsKept: 1 })).toBe("2027-12-28");
  });

  it("counts a value left as a sample placeholder as missing", () => {
    expect(isPlaceholder("[NUMBER]")).toBe(true);
    expect(isPlaceholder(" [FACILITY NAME] ")).toBe(true);
    expect(isPlaceholder("GH-1")).toBe(false);
    expect(isPlaceholder("Unit [2]")).toBe(false);
    expect(isPlaceholder("[]")).toBe(false);
    expect(isPlaceholder(null)).toBe(false);
  });

  it("fills in every field of the state's form", async () => {
    const printed: PrintedManifest = {
      number: "M-1024",
      hauler: {
        company: "Gator Grease",
        address: "1 Main St",
        city: "Fort Myers",
        state: "FL",
        zip: "33901",
        county: "Lee",
        phone: "239-555-0100",
        licenseNumber: "GH-1",
        contactName: "Mitul",
        contactEmail: "office@gator.test",
        driverName: "Luis Ramos",
        truckCapacityGallons: 1000,
        tankGallons: [250, 250, 250, 250],
        removalDate: "2026-12-02",
      },
      originator: {
        name: "Lakeside Deli",
        address: "12 Lake Rd",
        city: "Fort Myers",
        state: "FL",
        zip: "33907",
        county: "Lee",
        phone: "239-555-0151",
        contactName: "Tom Becker",
        contactEmail: "tom@deli.test",
        duringBusinessHours: true,
        removalDate: "2026-12-02",
        receptacle: {
          interceptor: false,
          trap: true,
          outside: false,
          inside: true,
          other: false,
        },
        trapCondition: "Good, lid intact",
        trapGallons: ["110", "70", "", "", "", "", "", ""],
        haulerName: "Luis Ramos",
        signedOn: "2026-12-02",
        operatorName: "Tom Becker",
      },
      disposal: {
        facility: "Fort Myers Facility",
        contactName: "Dale Moore",
        address: "9 Plant Rd",
        city: "Fort Myers",
        state: "FL",
        zip: "33905",
        county: "Lee",
        phone: "239-555-0199",
        disposedOn: "2026-12-04",
        gallonsReceived: 960,
        certified: true,
        ticketNumber: "T-55790",
        haulerName: "Luis Ramos",
        operatorName: "Dale Moore",
      },
      signatures: {
        hauler: null,
        originator: null,
        disposalHauler: null,
        operator: null,
      },
    };
    const open = await PDFDocument.load(
      await manifestPdf(
        printed,
        { hauler: ink, operator: ink },
        {
          flatten: false,
        },
      ),
    );
    const form = open.getForm();
    const value = (name: string) => form.getTextField(name).getText();
    expect(value("undefined")).toBe("M-1024");
    expect(value("Hauler Company Name")).toBe("Gator Grease");
    expect(value("Hauler License")).toBe("GH-1");
    expect(value("Truck Load Capacity")).toBe("1000");
    expect(value("Tank 4")).toBe("250");
    expect(value("Date of Grease Removal")).toBe("12/02/2026");
    expect(value("Originator Company Name")).toBe("Lakeside Deli");
    expect(value("Trap 1")).toBe("110");
    expect(value("Trap 2")).toBe("70");
    expect(value("Trap Condition")).toBe("Good, lid intact");
    expect(form.getRadioGroup("During Business Hours").getSelected()).toBe(
      "Yes",
    );
    expect(form.getCheckBox("Grease Trap").isChecked()).toBe(true);
    expect(form.getCheckBox("Grease Interceptor").isChecked()).toBe(false);
    expect(value("Total Amount of Grease Waste Received")).toBe("960");
    expect(value("Billing ReceiptTicket Number")).toBe("T-55790");
    expect(
      form
        .getRadioGroup("Disposal Facility Certified or Permitted")
        .getSelected(),
    ).toBe("Yes_2");
    expect(value("Disposal Facility Operators Name")).toBe("Dale Moore");
    // Flattened, nothing can be changed afterwards.
    const flat = await PDFDocument.load(await manifestPdf(printed, {}));
    expect(flat.getForm().getFields()).toHaveLength(0);
  });
});

describe("settings", () => {
  it("keeps one disposal facility; a technician cannot change it", async () => {
    expect((await office("get", "/disposal-facility")).body).toEqual({
      facility: null,
    });
    await luisPhone("patch", "/disposal-facility", { name: "Mine" }).expect(
      403,
    );
    const nameless = await owner("patch", "/disposal-facility", {
      city: "Fort Myers",
    });
    expect(errorOf(nameless).fields).toHaveProperty("name");
    const saved = await owner("patch", "/disposal-facility", {
      name: "Fort Myers Facility",
      address: "9 Plant Rd",
      city: "Fort Myers",
      state: "fl",
      zip: "33905",
      county: "Lee",
      phone: "239-555-0199",
      contactName: "Dale Moore",
      contactEmail: null,
      permitNumber: "P-1",
      certified: true,
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body).toMatchObject({
      facility: { name: "Fort Myers Facility", state: "FL" },
    });
    const again = await owner("patch", "/disposal-facility", {
      phone: "239-555-0198",
    });
    expect(again.body).toMatchObject({
      facility: { name: "Fort Myers Facility", phone: "239-555-0198" },
    });
    const bad = await owner("patch", "/disposal-facility", {
      contactEmail: "not an email",
    });
    expect(errorOf(bad).fields).toHaveProperty("contactEmail");
    // The other company has its own, empty.
    expect((await otherOffice("get", "/disposal-facility")).body).toEqual({
      facility: null,
    });
  });

  it("starts with Florida's rule, which an admin may change", async () => {
    const list = (await office("get", "/manifest-rules")).body as {
      rules: (Json & { state: string; days: number; yearsKept: number })[];
    };
    expect(list.rules).toEqual([
      expect.objectContaining({ state: "FL", days: 30, yearsKept: 1 }),
    ]);
    const id = list.rules[0]?.id ?? "";
    await luisPhone("patch", `/manifest-rules/${id}`, { days: 20 }).expect(403);
    await otherOwner("patch", `/manifest-rules/${id}`, { days: 20 }).expect(
      404,
    );
    const wrong = await owner("patch", `/manifest-rules/${id}`, { days: 0 });
    expect(errorOf(wrong).fields).toHaveProperty("days");
    await owner("patch", `/manifest-rules/${id}`, { days: 30 }).expect(200);
  });
});

describe("truck loads", () => {
  let firstJob: Awaited<ReturnType<typeof completedJob>>;
  let loadId: string;
  let manifestId: string;

  it("puts the gallons of a completed job on the truck and makes its manifest", async () => {
    firstJob = await completedJob(60, 40);
    const loads = await loadsOf();
    const open = loads.trucks.find((item) => item.id === truck)?.openLoad;
    expect(open).toMatchObject({ status: "open", collectedGallons: 100 });
    expect(open?.pickups).toHaveLength(1);
    expect(open?.pickups[0]).toMatchObject({
      jobId: firstJob.job.id,
      gallons: 100,
      manifest: { status: "waiting_for_disposal" },
    });
    loadId = open?.id ?? "";
    manifestId = open?.pickups[0]?.manifest?.id ?? "";
    // The board and the phone see it on the truck.
    const fleet = (await office("get", "/trucks")).body as {
      trucks: (Json & { onBoardGallons: number })[];
    };
    expect(fleet.trucks.find((item) => item.id === truck)?.onBoardGallons).toBe(
      100,
    );
    const day = (await luisPhone("get", "/tech/today")).body as {
      load: { id: string } | null;
    };
    expect(day.load?.id).toBe(loadId);
    // The job card shows both.
    const card = (await office("get", `/jobs/${firstJob.job.id}`)).body as {
      load: { id: string; gallons: number } | null;
      manifest: { id: string; status: string } | null;
    };
    expect(card.load).toMatchObject({ id: loadId, gallons: 100 });
    expect(card.manifest).toMatchObject({
      id: manifestId,
      status: "waiting_for_disposal",
    });
    // A second job goes on the same load.
    await completedJob(80);
    const after = await loadsOf();
    expect(
      after.trucks.find((item) => item.id === truck)?.openLoad,
    ).toMatchObject({ id: loadId, collectedGallons: 180 });
  });

  it("waits for the disposal before a manifest can be sent", async () => {
    const view = await manifestOf(manifestId);
    expect(view.manifest).toMatchObject({
      status: "waiting_for_disposal",
      dueOn: null,
      daysLeft: null,
    });
    expect(view.printed.hauler.tankGallons).toEqual([250, 250, 250, 250]);
    expect(view.printed.hauler.truckCapacityGallons).toBe(1000);
    expect(view.printed.originator).toMatchObject({
      duringBusinessHours: true,
      trapCondition: "Trap 1: lid cracked, baffle good.",
      trapGallons: ["60", "40", "", "", "", "", "", ""],
      operatorName: "Ken Wu",
      receptacle: { trap: true, inside: true },
    });
    expect(view.printed.disposal).toBeNull();
    expect(view.missing).toContainEqual(
      expect.objectContaining({ part: "C", fix: "load" }),
    );
    expect(view.missing).toContainEqual(
      expect.objectContaining({
        text: "Hauler license number",
        fix: "company",
      }),
    );
    const early = await office("post", `/manifests/${manifestId}/send`, {});
    expect(errorOf(early).code).toBe("manifest_waiting");
    // A draft can be printed already.
    const pdf = await office("get", `/manifests/${manifestId}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("lets only the truck's technician record the disposal run", async () => {
    const current = (await luisPhone("get", "/tech/loads/current")).body as {
      load: LoadView | null;
    };
    expect(current.load).toMatchObject({ id: loadId, collectedGallons: 180 });
    // Drashya does not drive Truck 1 today; the other company never sees it.
    await drashyaPhone("get", `/tech/loads/${loadId}`).expect(404);
    await upload(
      drashyaPhone,
      `/tech/loads/${loadId}/ticket-photo`,
      ticket,
    ).expect(404);
    await otherPhone("get", `/tech/loads/${loadId}`).expect(404);
    await otherOffice("get", `/loads/${loadId}`).expect(404);
    // The ticket photo and both signatures come first.
    const early = await luisPhone("put", `/tech/loads/${loadId}/disposal`, {
      disposedOn: today(),
      gallonsReceived: 175,
      ticketNumber: "T-55871",
      operatorName: "Dale Moore",
      note: null,
    });
    expect(errorOf(early).code).toBe("disposal_incomplete");
    // A drawn signature is a PNG, nothing else.
    const jpeg = await upload(
      luisPhone,
      `/tech/loads/${loadId}/signatures/hauler?name=Luis`,
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]),
      "image/jpeg",
    );
    expect(jpeg.status).toBe(400);
    const future = await luisPhone("put", `/tech/loads/${loadId}/disposal`, {
      disposedOn: addDays(today(), 1),
      gallonsReceived: 175,
      ticketNumber: "T-55871",
      operatorName: "Dale Moore",
      note: null,
    });
    expect(errorOf(future).fields).toHaveProperty("disposedOn");
    const load = await dispose(loadId, 175);
    expect(load).toMatchObject({
      status: "disposed",
      collectedGallons: 180,
      gapGallons: 5,
      gapText: "5 gallons less than collected",
      signed: true,
    });
    // The technician sees the ticket photo; another technician does not.
    const photo = load.disposal?.ticketPhotoFileId ?? "";
    expect((await luisPhone("get", `/files/${photo}`)).status).toBe(200);
    expect((await drashyaPhone("get", `/files/${photo}`)).status).toBe(404);
    // The truck is empty again, and the manifests have their deadline.
    const fleet = (await office("get", "/trucks")).body as {
      trucks: (Json & { onBoardGallons: number })[];
    };
    expect(fleet.trucks.find((item) => item.id === truck)?.onBoardGallons).toBe(
      0,
    );
    const view = await manifestOf(manifestId);
    expect(view.manifest).toMatchObject({
      status: "ready_to_send",
      dueOn: addDays(today(), 30),
      daysLeft: 30,
    });
    expect(view.printed.disposal).toMatchObject({
      facility: "Fort Myers Facility",
      gallonsReceived: 175,
      ticketNumber: "T-55871",
      operatorName: "Dale Moore",
      haulerName: "Luis Ramos",
    });
  });

  it("opens a new load with the next pickup", async () => {
    await completedJob(30);
    const loads = await loadsOf();
    const open = loads.trucks.find((item) => item.id === truck)?.openLoad;
    const first = loads.toClose.find((item) => item.id === loadId);
    expect(open?.number).toBe((first?.number ?? 0) + 1);
    expect(open?.collectedGallons).toBe(30);
  });

  it("asks for a note before closing a load that is short", async () => {
    const bare = await office("post", `/loads/${loadId}/close`, {});
    expect(errorOf(bare).fields?.note).toContain("5 gallons less");
    const closed = await office("post", `/loads/${loadId}/close`, {
      note: "Facility meter rounds down.",
    });
    expect(closed.status).toBe(200);
    expect(closed.body).toMatchObject({
      load: { status: "closed", closeNote: "Facility meter rounds down." },
    });
    const late = await office("put", `/loads/${loadId}/disposal`, {
      disposedOn: today(),
      gallonsReceived: 180,
      ticketNumber: "T-1",
      operatorName: "Dale Moore",
      takenById: luis.id,
      note: null,
    });
    expect(errorOf(late).code).toBe("load_closed");
    await office("post", `/loads/${loadId}/close`, { note: "x" }).expect(409);
  });

  it("lists what is missing, then sends the manifest to the restaurant and the county", async () => {
    const before = await office("post", `/manifests/${manifestId}/send`, {});
    expect(errorOf(before).code).toBe("manifest_incomplete");
    const missing = (errorOf(before).details as { missing: { text: string }[] })
      .missing;
    expect(missing.map((item) => item.text)).toEqual(
      expect.arrayContaining([
        "Company zip",
        "Hauler license number",
        "Manifest email of Lee County",
      ]),
    );
    await owner("patch", "/company", { licenseNumber: "[NUMBER]" }).expect(200);
    const placeholder = await manifestOf(manifestId);
    expect(placeholder.missing).toContainEqual({
      part: "A",
      text: "Hauler license number: still [NUMBER]",
      fix: "company",
    });
    await owner("patch", "/company", {
      address: "1 Main St",
      city: "Fort Myers",
      zip: "33901",
      county: "Lee",
      phone: "239-555-0100",
      licenseNumber: "GH-1",
      contactName: "Mitul",
      contactEmail: "office@gator.test",
    }).expect(200);
    await office("post", "/authorities", {
      kind: "county",
      name: "Lee",
      state: "FL",
      manifestEmail: "fog@leegov.test",
    }).expect(201);
    // Lehigh Acres is not a city: saved without an email, no city copy.
    await office("post", "/authorities", {
      kind: "city",
      name: "Lehigh Acres",
      state: "FL",
      manifestEmail: null,
    }).expect(201);
    const ready = await manifestOf(manifestId);
    expect(ready.missing).toEqual([]);
    expect(ready.recipients).toMatchObject({
      restaurant: ["lin@oceanwok.test"],
      county: { email: "fog@leegov.test" },
      city: { name: "Lehigh Acres", email: null, saved: true },
    });

    const sent = await office("post", `/manifests/${manifestId}/send`, {});
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const answer = sent.body as ManifestAnswer;
    expect(answer.sent).toBe(true);
    expect(answer.deliveries?.map((item) => item.to)).toEqual([
      "lin@oceanwok.test",
      "fog@leegov.test",
    ]);
    expect(answer.manifest).toMatchObject({
      status: "sent",
      sentHow: "email",
      daysLeft: null,
      keepUntil: addDays(today(), 365).slice(0, 4) + today().slice(4),
    });
    await test.deliverMessages();
    const emails = test.outbox.emails.filter((email) =>
      email.subject.includes(answer.manifest.label),
    );
    expect(emails.map((email) => email.to)).toEqual([
      "lin@oceanwok.test",
      "fog@leegov.test",
    ]);
    expect(emails[0]?.attachments?.[0]?.filename).toBe(
      `Manifest ${answer.manifest.label}.pdf`,
    );
    // The sent copy is kept as it was sent.
    const one = await office("get", `/manifests/${manifestId}/pdf`);
    const two = await office("get", `/manifests/${manifestId}/pdf`);
    expect(Buffer.compare(one.body as Buffer, two.body as Buffer)).toBe(0);
    const again = await office("post", `/manifests/${manifestId}/send`, {});
    expect(errorOf(again).code).toBe("already_sent");
    // The job's diary says who it went to.
    const card = (await office("get", `/jobs/${firstJob.job.id}`)).body as {
      diary: { text: string }[];
    };
    expect(card.diary.map((entry) => entry.text)).toEqual(
      expect.arrayContaining([
        `Manifest ${answer.manifest.label} sent by email to fog@leegov.test (Lee County).`,
      ]),
    );
  });

  it("keeps the disposal as sent, and marks a manifest delivered by hand", async () => {
    // The second load: its disposal, then one manifest delivered by hand.
    const open = (await loadsOf()).trucks.find(
      (item) => item.id === truck,
    )?.openLoad;
    const second = await dispose(open?.id ?? "", 30);
    expect(second.gapGallons).toBe(0);
    const paper = second.pickups[0]?.manifest?.id ?? "";
    const byHand = await office("post", `/manifests/${paper}/send`, {
      how: "hand",
    });
    expect(byHand.status, JSON.stringify(byHand.body)).toBe(200);
    expect(byHand.body).toMatchObject({
      sent: true,
      manifest: { status: "sent", sentHow: "hand" },
    });
    const changed = await office("put", `/loads/${second.id}/disposal`, {
      disposedOn: today(),
      gallonsReceived: 31,
      ticketNumber: "T-2",
      operatorName: "Dale Moore",
      takenById: luis.id,
      note: null,
    });
    expect(errorOf(changed).code).toBe("manifest_sent");
    // The volumes match: closing needs no note.
    await office("post", `/loads/${second.id}/close`, {}).expect(200);
  });

  it("says when email is switched off, and sends nothing", async () => {
    await completedJob(45);
    const open = (await loadsOf()).trucks.find(
      (item) => item.id === truck,
    )?.openLoad;
    const load = await dispose(open?.id ?? "", 45);
    const paper = load.pickups[0]?.manifest?.id ?? "";
    // The same company, through a server without email keys.
    const officeUser = await quiet.createUser(companyId, ["admin"], {
      name: "Quiet Office",
    });
    const quietOffice = await quiet.as(officeUser);
    const tried = await quietOffice("post", `/manifests/${paper}/send`, {});
    expect(tried.status).toBe(200);
    expect(tried.body).toMatchObject({
      sent: false,
      manifest: { status: "ready_to_send" },
      deliveries: [
        expect.objectContaining({ status: "not_configured" }),
        expect.objectContaining({ status: "not_configured" }),
      ],
    });
  });

  it("lets the office open a load by hand for gallons already on a truck", async () => {
    // Truck 1 was just emptied: the office opens its next load.
    await office("post", "/loads", { truckId: truck }).expect(201);
    const twice = await office("post", "/loads", { truckId: truck });
    expect(errorOf(twice).code).toBe("load_open");
    const made = await owner("post", "/trucks", {
      name: "Truck 2",
      tankGallons: [300, 300],
      defaultDriverId: null,
    });
    const second = (made.body as Json).id;
    const tooMuch = await office("post", "/loads", {
      truckId: second,
      gallons: 700,
    });
    expect(errorOf(tooMuch).fields).toHaveProperty("gallons");
    const opened = await office("post", "/loads", {
      truckId: second,
      gallons: 120,
    });
    expect(opened.status).toBe(201);
    expect((opened.body as { load: LoadView }).load).toMatchObject({
      status: "open",
      collectedGallons: 120,
      pickups: [
        expect.objectContaining({
          jobId: null,
          note: "On the truck before this system",
        }),
      ],
    });
    await otherOffice("post", "/loads", { truckId: second }).expect(400);
  });

  it("takes the names from who signed when the form does not ask for them", async () => {
    const made = await owner("post", "/forms", { name: "Without names" });
    const form = made.body as Json & {
      questions: (Record<string, unknown> & { key: string })[];
    };
    const names: string[] = [
      SYSTEM_KEYS.driverName,
      SYSTEM_KEYS.haulerName,
      SYSTEM_KEYS.customerName,
    ];
    const saved = await owner("put", `/forms/${form.id}`, {
      name: "Without names",
      badge: "Service report",
      questions: form.questions
        .filter((question) => !names.includes(question.key))
        .map((question) => ({
          key: question.key,
          text: question.text,
          type: question.type,
          required: question.required,
          help: question.help,
          choices: question.choices,
          skipIfKey: question.skipIfKey,
          skipIfValue: question.skipIfValue,
        })),
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    await owner("patch", `/job-templates/${cleaningId}`, {
      formId: form.id,
    }).expect(200);
    try {
      const { job } = await completedJob(20);
      const open = (await loadsOf()).trucks.find(
        (item) => item.id === truck,
      )?.openLoad;
      const pickup = open?.pickups.find((item) => item.jobId === job.id);
      const view = await manifestOf(pickup?.manifest?.id ?? "");
      expect(view.printed).toMatchObject({
        hauler: { driverName: "Luis Ramos" },
        originator: { haulerName: "Luis Ramos", operatorName: "Ken Wu" },
      });
      expect(view.missing.filter((item) => item.fix === "report")).toEqual([]);
    } finally {
      await owner("patch", `/job-templates/${cleaningId}`, {
        formId: null,
      }).expect(200);
    }
  });

  it("follows a rule change on the manifests not sent yet", async () => {
    const list = (await office("get", "/manifests?view=to_send")).body as {
      manifests: (Json & { dueOn: string | null; status: string })[];
    };
    const waiting = list.manifests.find(
      (item) => item.status === "ready_to_send",
    );
    expect(waiting?.dueOn).toBe(addDays(today(), 30));
    const rules = (await owner("get", "/manifest-rules")).body as {
      rules: Json[];
    };
    await owner("patch", `/manifest-rules/${rules.rules[0]?.id}`, {
      days: 20,
    }).expect(200);
    const after = await manifestOf(waiting?.id ?? "");
    expect(after.manifest.dueOn).toBe(addDays(today(), 20));
    const sent = (await office("get", "/manifests?view=sent")).body as {
      manifests: Json[];
    };
    expect(sent.manifests).toHaveLength(2);
    // Nobody else sees them.
    await otherOffice("get", `/manifests/${waiting?.id}`).expect(404);
    await otherOffice("get", `/manifests/${waiting?.id}/pdf`).expect(404);
    await otherOffice("post", `/manifests/${waiting?.id}/send`, {}).expect(404);
    expect(
      (
        (await otherOffice("get", "/manifests?view=all")).body as {
          manifests: Json[];
        }
      ).manifests,
    ).toEqual([]);
  });
});
