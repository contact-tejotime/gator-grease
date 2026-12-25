import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { signaturePicture, ticketPhoto } from "../src/db/sample/pictures.ts";
import {
  companies,
  contracts,
  manifests,
  users,
} from "../src/db/schema/index.ts";
import { addDays, localDate } from "../src/lib/dates.ts";
import { saveFile } from "../src/modules/files/service.ts";
import { SYSTEM_KEYS } from "../src/modules/reports/questions.ts";
import {
  cookieOf,
  createTestApp,
  errorOf,
  tokenOf,
  type TestUser,
} from "./helpers.ts";
import { addPlace, addPrices } from "./records.ts";

/*
 * Module 8: the customer portal. A customer login sees only its own
 * restaurants, visits, quotes, invoices and documents; it asks for a visit
 * and picks an offered time. The office makes a job of a request, and may
 * look at a customer's portal without changing anything.
 */

const test = await createTestApp({ messagesOn: true });
type Call = Awaited<ReturnType<typeof test.as>>;
type Json = Record<string, unknown> & { id: string };
type Place = { customerId: string; locationId: string; name: string };
type Overview = {
  today: string;
  readOnly: boolean;
  customer: { id: string; name: string };
  company: { name: string; phone: string | null; email: string | null };
  locations: (Json & {
    name: string;
    status: string;
    dueOn: string | null;
    daysLate: number;
    frequency: string | null;
    next: { startsAt: string; technician: string } | null;
  })[];
  todo: (Record<string, unknown> & { kind: string; key: string })[];
  requests: (Json & {
    status: string;
    location: string;
    urgent: boolean;
    jobNumber: number | null;
    closedReason: string | null;
  })[];
};
type History = {
  visits: {
    jobId: string;
    number: number;
    servedOn: string | null;
    gallons: number | null;
    report: string;
    manifest: string;
    manifestLabel: string | null;
    invoice: { id: string; label: string; state: string } | null;
  }[];
};
type InvoiceList = {
  totals: { openCents: number; openCount: number; overdueCount: number };
  invoices: (Json & {
    label: string;
    state: string;
    balanceCents: number;
    place: string | null;
  })[];
};
type RequestList = {
  requests: (Json & {
    customer: string;
    location: string;
    status: string;
    urgent: boolean;
    requestedBy: string | null;
    jobNumber: number | null;
  })[];
  counts: { new: number; all: number };
};

const TZ = "America/New_York";
const OFFICE_EMAIL = "office@portalgrease.test";
let companyId: string;
let owner: Call;
let office: Call;
let officePerson: TestUser;
let luis: TestUser;
let luisPhone: Call;
let otherOffice: Call;
let otherPortal: Call;
let cleaningId: string;
let truck: string;

/** Ken Wu's company, with his portal login; Lin Chen's is another customer. */
let ken: Place;
let kenPortal: Call;
let lin: Place;
let linPortal: Call;

const photo = ticketPhoto(2);
const ink = signaturePicture(2);
const today = () => localDate(test.context.now(), TZ);
let slot = 0;
const nextSlot = (days = 0) => {
  const index = slot++;
  return {
    date: addDays(today(), days),
    time: `${String(6 + (index % 12)).padStart(2, "0")}:00`,
  };
};
const isPdf = (body: unknown) =>
  Buffer.isBuffer(body) && body.subarray(0, 5).toString() === "%PDF-";
const binary = (call: ReturnType<Call>) =>
  call.buffer(true).parse((response, done) => {
    const chunks: Buffer[] = [];
    response.on("data", (chunk: Buffer) => chunks.push(chunk));
    response.on("end", () => done(null, Buffer.concat(chunks)));
  });

/** Another restaurant of the same customer. */
async function addLocation(customerId: string, name: string): Promise<Place> {
  const made = await office("post", `/customers/${customerId}/locations`, {
    name,
    address: "18 Harbor Way",
    city: "Fort Myers",
    county: "Lee",
    contactName: "Ken Wu",
    contactPhone: "239-555-0188",
    zip: "33901",
    traps: [{ kind: "inside_trap", capacityGallons: 100 }],
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return { customerId, locationId: (made.body as Json).id, name };
}

async function newJob(place: Place) {
  const made = await office("post", "/jobs", {
    locationId: place.locationId,
    templateId: cleaningId,
  });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return (made.body as { job: Json & { number: number } }).job;
}

async function workOrder(place: Place) {
  const job = await newJob(place);
  await office("post", `/jobs/${job.id}/make-work-order`).expect(204);
  return job;
}

async function book(jobId: string, days = 0) {
  const booked = await office("post", "/bookings", {
    jobId,
    technicianId: luis.id,
    truckId: truck,
    ...nextSlot(days),
  });
  expect(booked.status, JSON.stringify(booked.body)).toBe(201);
}

/** Luis fills in the report, both sign, and he completes the job. */
async function finish(jobId: string) {
  const report = (await luisPhone("get", `/tech/jobs/${jobId}/report`))
    .body as {
    questions: (Json & { key: string; type: string; choices: string[] })[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === SYSTEM_KEYS.trap1Gallons) value = 80;
    else if (question.key === SYSTEM_KEYS.otherTrapsGallons) value = null;
    else if (question.key === SYSTEM_KEYS.trapCondition) value = "Good.";
    else if (question.key === SYSTEM_KEYS.customerName) value = "Ken Wu";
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
        `/tech/jobs/${jobId}/photos?questionId=${question.id}`,
      )
        .set("content-type", "image/png")
        .send(photo)
        .expect(201);
    }
    if (value === null) continue;
    await luisPhone(
      "put",
      `/tech/jobs/${jobId}/report/answers/${question.id}`,
      { value },
    ).expect(200);
  }
  for (const stage of ["before", "after"]) {
    await luisPhone("put", `/tech/jobs/${jobId}/damage-notes/${stage}`, {
      damageSeen: false,
    }).expect(200);
  }
  for (const [role, name] of [
    ["hauler", "Luis Ramos"],
    ["customer", "Ken Wu"],
  ] as const) {
    await luisPhone(
      "put",
      `/tech/jobs/${jobId}/signatures/${role}?name=${encodeURIComponent(name)}`,
    )
      .set("content-type", "image/png")
      .send(ink)
      .expect(200);
  }
  const done = await luisPhone("post", `/tech/jobs/${jobId}/complete`, {
    openForBusiness: true,
  });
  expect(done.status, JSON.stringify(done.body)).toBe(200);
}

/** A visit done today: booked, started, the report signed, the invoice sent. */
async function visitDone(place: Place) {
  const job = await workOrder(place);
  await book(job.id);
  await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
  await finish(job.id);
  return job;
}

const overviewOf = async (call: Call) => {
  const answer = await call("get", "/portal/overview");
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as Overview;
};
const historyOf = async (call: Call) => {
  const answer = await call("get", "/portal/history");
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as History;
};
const invoicesOf = async (call: Call) => {
  const answer = await call("get", "/portal/invoices");
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as InvoiceList;
};
const requestsOf = async (view = "new", call = office) => {
  const answer = await call("get", `/service-requests?view=${view}`);
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  return answer.body as RequestList;
};
const jobOf = async (id: string) => {
  const answer = await office("get", `/jobs/${id}`);
  expect(answer.status).toBe(200);
  return answer.body as {
    job: Json & { category: string; preferredTime: string | null };
    invoice: { id: string } | null;
    diary: { text: string }[];
  };
};

/** Delivers what waits, and returns the emails that went out since. */
let seenEmails = 0;
async function emailsNow() {
  await test.deliverMessages();
  const emails = test.outbox.emails.slice(seenEmails);
  seenEmails = test.outbox.emails.length;
  return emails;
}

beforeAll(async () => {
  const company = await test.createCompany("Portal Grease");
  companyId = company.id;
  owner = await test.as(
    await test.createUser(companyId, ["owner"], { name: "Mitul" }),
  );
  officePerson = await test.createUser(companyId, ["office"], {
    name: "Drashya Patel",
  });
  office = await test.as(officePerson);
  luis = await test.createUser(companyId, ["technician"], {
    name: "Luis Ramos",
  });
  luisPhone = await test.as(luis);
  ({ cleaningId } = await addPrices(owner));
  const made = await owner("post", "/trucks", {
    name: "Truck 1",
    tankGallons: [1000],
    defaultDriverId: luis.id,
  });
  truck = (made.body as Json).id;
  await owner("patch", "/company", { email: OFFICE_EMAIL }).expect(200);

  ken = await addPlace(office, [100], {
    zip: "33971",
    contactEmail: "ken@diner.test",
  });
  kenPortal = await test.as(
    await test.createUser(companyId, ["customer"], {
      name: "Ken Wu",
      customerId: ken.customerId,
    }),
  );
  lin = await addPlace(office, [50], { zip: "33971" });
  linPortal = await test.as(
    await test.createUser(companyId, ["customer"], {
      name: "Lin Chen",
      customerId: lin.customerId,
    }),
  );

  const other = await test.createCompany("Other Portal Grease");
  otherOffice = await test.as(
    await test.createUser(other.id, ["office"], { name: "Other Office" }),
  );
  const theirs = await addPlace(otherOffice, [100]);
  otherPortal = await test.as(
    await test.createUser(other.id, ["customer"], {
      name: "Other Customer",
      customerId: theirs.customerId,
    }),
  );
});

describe("the customer's portal", () => {
  it("is only for a login linked to a customer", async () => {
    const loose = await test.as(
      await test.createUser(companyId, ["customer"], { name: "No One" }),
    );
    const answer = await loose("get", "/portal/overview");
    expect(answer.status).toBe(403);
    expect(errorOf(answer).code).toBe("no_customer");
    expect((await office("get", "/portal/overview")).status).toBe(403);
    expect((await luisPhone("get", "/portal/history")).status).toBe(403);
  });

  it("shows each restaurant with its next visit, or how late it is", async () => {
    const first = await overviewOf(kenPortal);
    expect(first.customer).toEqual({ id: ken.customerId, name: ken.name });
    expect(first.company.name).toBe("Portal Grease");
    expect(first.readOnly).toBe(false);
    expect(first.locations.map((place) => place.name)).toEqual([ken.name]);
    expect(first.locations[0]).toMatchObject({ status: "none", next: null });
    expect(first.todo).toEqual([]);

    const booked = await addLocation(ken.customerId, "Ken's Bayside");
    await book((await workOrder(booked)).id, 2);
    const visitToday = await addLocation(ken.customerId, "Ken's Pier");
    await book((await workOrder(visitToday)).id, 0);
    const late = await addLocation(ken.customerId, "Ken's Harbor");
    const contract = await office("post", "/contracts", {
      locationId: late.locationId,
      templateId: cleaningId,
      frequency: "monthly",
      startsOn: today(),
      signedOn: today(),
    });
    expect(contract.status, JSON.stringify(contract.body)).toBe(201);
    await test.db
      .update(contracts)
      .set({ nextVisitOn: addDays(today(), -12) })
      .where(eq(contracts.id, (contract.body as Json).id));

    const { locations, todo } = await overviewOf(kenPortal);
    const card = (name: string) => locations.find((row) => row.name === name);
    expect(card("Ken's Bayside")).toMatchObject({
      status: "booked",
      next: { technician: "Luis" },
    });
    expect(
      localDate(new Date(card("Ken's Bayside")?.next?.startsAt ?? ""), TZ),
    ).toBe(addDays(today(), 2));
    expect(card("Ken's Pier")).toMatchObject({ status: "today" });
    expect(card("Ken's Harbor")).toMatchObject({
      status: "overdue",
      daysLate: 12,
      dueOn: addDays(today(), -12),
      next: null,
    });
    expect(card("Ken's Harbor")?.frequency).toMatch(/month/i);
    expect(todo).toContainEqual(
      expect.objectContaining({
        kind: "overdue",
        locationId: late.locationId,
        daysLate: 12,
      }),
    );

    // Lin sees only Lin's restaurant.
    const theirs = await overviewOf(linPortal);
    expect(theirs.locations.map((place) => place.name)).toEqual([lin.name]);
    expect(theirs.todo).toEqual([]);
  });

  it("never shows a sample placeholder for the company", async () => {
    await test.db
      .update(companies)
      .set({ phone: "[PHONE]", email: "[EMAIL]" })
      .where(eq(companies.id, companyId));
    try {
      const { company } = await overviewOf(kenPortal);
      expect(company).toMatchObject({ phone: null, email: null });
    } finally {
      await test.db
        .update(companies)
        .set({ phone: "239-555-0100", email: OFFICE_EMAIL })
        .where(eq(companies.id, companyId));
    }
    const { company } = await overviewOf(kenPortal);
    expect(company).toMatchObject({
      phone: "239-555-0100",
      email: OFFICE_EMAIL,
    });
  });

  it("lists the times offered, and books the one chosen", async () => {
    const place = await addLocation(ken.customerId, "Ken's Market");
    const job = await workOrder(place);
    const offered = await office("post", `/jobs/${job.id}/time-offers`, {
      options: [
        { technicianId: luis.id, truckId: truck, ...nextSlot(3) },
        { technicianId: luis.id, truckId: truck, ...nextSlot(4) },
      ],
    });
    expect(offered.status, JSON.stringify(offered.body)).toBe(200);

    const { todo } = await overviewOf(kenPortal);
    expect(todo).toContainEqual(
      expect.objectContaining({ kind: "times", jobId: job.id, count: 2 }),
    );
    const read = await kenPortal("get", `/portal/jobs/${job.id}/times`);
    expect(read.status).toBe(200);
    const times = read.body as {
      state: string;
      options: { id: string; label: string }[];
    };
    expect(times.state).toBe("open");
    expect(times.options).toHaveLength(2);

    // Not Lin's, not another company's customer's.
    expect(
      (await linPortal("get", `/portal/jobs/${job.id}/times`)).status,
    ).toBe(404);
    expect(
      (await otherPortal("get", `/portal/jobs/${job.id}/times`)).status,
    ).toBe(404);
    const theirs = await linPortal("post", `/portal/jobs/${job.id}/times`, {
      offerId: times.options[0]?.id,
    });
    expect(theirs.status).toBe(404);

    const wrong = await kenPortal("post", `/portal/jobs/${job.id}/times`, {
      offerId: randomUUID(),
    });
    expect(wrong.status).toBe(400);
    expect(errorOf(wrong).fields).toHaveProperty("offerId");
    const empty = await kenPortal("post", `/portal/jobs/${job.id}/times`, {});
    expect(empty.status).toBe(400);

    const chosen = times.options[1];
    await kenPortal("post", `/portal/jobs/${job.id}/times`, {
      offerId: chosen?.id,
    }).expect(204);
    const after = (await kenPortal("get", `/portal/jobs/${job.id}/times`))
      .body as { state: string; chosen: { label: string } | null };
    expect(after.state).toBe("chosen");
    expect(after.chosen?.label).toBe(chosen?.label);

    const overview = await overviewOf(kenPortal);
    expect(overview.todo.some((item) => item.kind === "times")).toBe(false);
    expect(
      overview.locations.find((row) => row.name === "Ken's Market"),
    ).toMatchObject({ status: "booked" });
    const { diary } = await jobOf(job.id);
    expect(diary.map((entry) => entry.text).join("\n")).toContain(
      "in the portal",
    );
  });

  it("asks for a visit, and tells the office by email", async () => {
    await emailsNow();
    const asked = await kenPortal("post", "/portal/service-requests", {
      locationId: ken.locationId,
      note: "There is a grease smell by the back door.",
      preferredTime: "mornings",
      urgent: true,
    });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body).toMatchObject({
      request: { status: "new", location: ken.name },
    });
    const [mail, ...more] = await emailsNow();
    expect(more).toEqual([]);
    expect(mail).toMatchObject({
      to: OFFICE_EMAIL,
      subject: `Urgent: Service request from ${ken.name}, ${ken.name}`,
    });
    expect(mail?.text).toContain("There is a grease smell by the back door.");
    expect(mail?.text).toContain("http://admin.test/jobs#requests");

    const { id } = (asked.body as { request: Json }).request;
    const { requests } = await overviewOf(kenPortal);
    expect(requests.find((row) => row.id === id)).toMatchObject({
      status: "new",
      location: ken.name,
      urgent: true,
      jobNumber: null,
    });
  });

  it("refuses a request that is not complete or not for one of yours", async () => {
    const send = (body: object) =>
      kenPortal("post", "/portal/service-requests", body);
    const fields = async (body: object) => {
      const answer = await send(body);
      expect(answer.status).toBe(400);
      return Object.keys(errorOf(answer).fields ?? {});
    };
    expect(await fields({ locationId: ken.locationId, note: " " })).toEqual([
      "note",
    ]);
    expect(
      await fields({ locationId: lin.locationId, note: "Please come." }),
    ).toEqual(["locationId"]);
    expect(await fields({ locationId: "nope", note: "Please come." })).toEqual([
      "locationId",
    ]);
    expect(
      await fields({
        locationId: ken.locationId,
        note: "Please come.",
        preferredTime: "evenings",
      }),
    ).toEqual(["preferredTime"]);
    expect(
      await fields({ locationId: ken.locationId, note: "x".repeat(2001) }),
    ).toEqual(["note"]);
    expect(
      (await send({ locationId: ken.locationId, note: "Hi", extra: 1 })).status,
    ).toBe(400);
  });

  it("lets the office make a job of a request, once", async () => {
    const list = await requestsOf();
    const request = list.requests.find((row) => row.customer === ken.name);
    expect(request).toMatchObject({
      location: ken.name,
      status: "new",
      urgent: true,
      requestedBy: "Ken Wu",
    });
    expect(list.counts.new).toBeGreaterThanOrEqual(1);
    if (!request) throw new Error("no request");

    // Another company sees none of it.
    expect((await requestsOf("all", otherOffice)).requests).toEqual([]);
    expect(
      (await otherOffice("post", `/service-requests/${request.id}/convert`))
        .status,
    ).toBe(404);

    const made = await office(
      "post",
      `/service-requests/${request.id}/convert`,
    );
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const { job } = made.body as { job: { id: string; number: number } };
    const record = await jobOf(job.id);
    expect(record.job).toMatchObject({
      status: "draft",
      category: "emergency",
      preferredTime: "mornings",
      locationId: ken.locationId,
    });
    expect(record.diary.map((entry) => entry.text)).toContain(
      "Asked in the portal, marked urgent: There is a grease smell by the back door. Best time: mornings.",
    );

    const again = await office(
      "post",
      `/service-requests/${request.id}/convert`,
    );
    expect(again.status).toBe(409);
    expect(errorOf(again)).toMatchObject({
      code: "request_handled",
      message: "This request is a job already.",
    });
    const close = await office(
      "post",
      `/service-requests/${request.id}/close`,
      {
        reason: "Late.",
      },
    );
    expect(close.status).toBe(409);

    expect((await requestsOf()).requests.map((row) => row.id)).not.toContain(
      request.id,
    );
    expect((await requestsOf("all")).requests).toContainEqual(
      expect.objectContaining({
        id: request.id,
        status: "converted",
        jobNumber: job.number,
      }),
    );
    const { requests } = await overviewOf(kenPortal);
    expect(requests.find((row) => row.id === request.id)).toMatchObject({
      status: "converted",
      jobNumber: job.number,
    });
  });

  it("closes a request with a reason", async () => {
    const asked = await kenPortal("post", "/portal/service-requests", {
      locationId: ken.locationId,
      note: "Can you come before Friday?",
    });
    expect(asked.status).toBe(201);
    const { id } = (asked.body as { request: Json }).request;
    const silent = await office("post", `/service-requests/${id}/close`, {
      reason: "",
    });
    expect(silent.status).toBe(400);
    expect(errorOf(silent).fields).toHaveProperty("reason");
    await office("post", `/service-requests/${id}/close`, {
      reason: "Booked by phone.",
    }).expect(204);
    const again = await office("post", `/service-requests/${id}/close`, {
      reason: "Booked by phone.",
    });
    expect(errorOf(again).message).toBe("This request is closed.");
    const { requests } = await overviewOf(kenPortal);
    expect(requests.find((row) => row.id === id)).toMatchObject({
      status: "closed",
      closedReason: "Booked by phone.",
    });
    expect((await office("get", "/service-requests?view=old")).status).toBe(
      400,
    );
  });

  it("shows quotes, and opens one through a fresh link", async () => {
    const place = await addLocation(ken.customerId, "Ken's Deli");
    const job = await newJob(place);
    const none = await kenPortal("get", `/portal/quotes/${job.id}/open`);
    expect(none.status).toBe(404);

    await office("post", `/jobs/${job.id}/send-quote`, {
      email: "ken@diner.test",
      mobile: null,
    }).expect(200);
    const { todo } = await overviewOf(kenPortal);
    const item = todo.find((row) => row.kind === "quote");
    expect(item).toMatchObject({ jobId: job.id, location: "Ken's Deli" });
    expect(item?.totalCents).toBeGreaterThan(0);

    const list = await kenPortal("get", "/portal/quotes");
    expect(list.status).toBe(200);
    expect((list.body as { quotes: unknown[] }).quotes).toContainEqual(
      expect.objectContaining({
        jobId: job.id,
        state: "open",
        location: "Ken's Deli",
        totalCents: item?.totalCents,
      }),
    );
    expect(
      ((await linPortal("get", "/portal/quotes")).body as { quotes: [] })
        .quotes,
    ).toEqual([]);

    const opened = await kenPortal("get", `/portal/quotes/${job.id}/open`);
    expect(opened.status).toBe(303);
    expect(opened.headers.location).toMatch(/^http:\/\/users\.test\/quote\//);
    const page = await test.guest("user")(
      "get",
      `/public/quotes/${tokenOf(opened.headers.location ?? "")}`,
    );
    expect(page.status).toBe(200);
    expect(
      (await linPortal("get", `/portal/quotes/${job.id}/open`)).status,
    ).toBe(404);
  });

  it("lists sent invoices, not drafts, and opens one to pay", async () => {
    const place = await addLocation(ken.customerId, "Ken's Cafe");
    const job = await workOrder(place);
    await book(job.id);
    await luisPhone("post", `/tech/jobs/${job.id}/start`).expect(204);
    const draftId = (await jobOf(job.id)).invoice?.id ?? "";
    expect(draftId).not.toBe("");
    expect(
      (await invoicesOf(kenPortal)).invoices.map((row) => row.id),
    ).not.toContain(draftId);
    expect(
      (await kenPortal("get", `/portal/invoices/${draftId}/open`)).status,
    ).toBe(404);

    await finish(job.id);
    const { totals, invoices } = await invoicesOf(kenPortal);
    const invoice = invoices.find((row) => row.id === draftId);
    expect(invoice).toMatchObject({ state: "due", place: "Ken's Cafe" });
    expect(totals.openCount).toBe(1);
    expect(totals.openCents).toBe(invoice?.balanceCents);
    const { todo } = await overviewOf(kenPortal);
    expect(todo).toContainEqual(
      expect.objectContaining({
        kind: "invoice",
        invoiceId: draftId,
        balanceCents: invoice?.balanceCents,
      }),
    );

    const opened = await kenPortal("get", `/portal/invoices/${draftId}/open`);
    expect(opened.status).toBe(303);
    expect(opened.headers.location).toMatch(/^http:\/\/users\.test\/pay\//);
    const pdf = await binary(
      kenPortal("get", `/portal/invoices/${draftId}/pdf`),
    );
    expect(pdf.status).toBe(200);
    expect(isPdf(pdf.body)).toBe(true);
    for (const path of ["open", "pdf"]) {
      const answer = await linPortal(
        "get",
        `/portal/invoices/${draftId}/${path}`,
      );
      expect(answer.status).toBe(404);
    }
    expect((await invoicesOf(linPortal)).invoices).toEqual([]);
  });

  it("holds the report until the invoice is paid, and the manifest until it is sent", async () => {
    const place = await addLocation(ken.customerId, "Ken's Grill");
    const job = await visitDone(place);
    const visit = async () =>
      (await historyOf(kenPortal)).visits.find((row) => row.jobId === job.id);
    expect(await visit()).toMatchObject({
      number: job.number,
      servedOn: today(),
      gallons: 80,
      report: "held",
      manifest: "waiting",
      invoice: { state: "due" },
    });
    const held = await kenPortal("get", `/portal/jobs/${job.id}/report`);
    expect(held.status).toBe(404);
    expect(errorOf(held).code).toBe("report_held");
    const waiting = await kenPortal("get", `/portal/jobs/${job.id}/manifest`);
    expect(waiting.status).toBe(404);
    expect(errorOf(waiting).code).toBe("manifest_not_sent");

    // Paid in full: the report is the customer's.
    const invoiceId = (await jobOf(job.id)).invoice?.id ?? "";
    const owed = (await office("get", `/invoices/${invoiceId}`)).body as {
      invoice: { balanceCents: number };
    };
    await office("post", `/invoices/${invoiceId}/payments`, {
      amountCents: owed.invoice.balanceCents,
      method: "check",
      paidOn: today(),
      reference: "1042",
    }).expect(201);
    expect(await visit()).toMatchObject({
      report: "ready",
      invoice: { state: "paid" },
    });
    const report = await binary(
      kenPortal("get", `/portal/jobs/${job.id}/report`),
    );
    expect(report.status).toBe(200);
    expect(isPdf(report.body)).toBe(true);
    expect(report.headers["content-disposition"]).toContain(
      `job ${job.number}`,
    );

    // The manifest, once sent: the copy kept as sent.
    const kept = await saveFile(test.context, test.db, {
      companyId,
      uploadedBy: null,
      data: Buffer.from("%PDF-1.4 sent manifest"),
      type: "application/pdf",
      originalName: "manifest.pdf",
    });
    await test.db
      .update(manifests)
      .set({ status: "sent", printed: {}, pdfFileId: kept.id })
      .where(eq(manifests.jobId, job.id));
    const sent = await visit();
    expect(sent?.manifest).toBe("ready");
    expect(sent?.manifestLabel).toMatch(/^M-\d+$/);
    const manifest = await binary(
      kenPortal("get", `/portal/jobs/${job.id}/manifest`),
    );
    expect(manifest.status).toBe(200);
    expect(manifest.body).toEqual(Buffer.from("%PDF-1.4 sent manifest"));

    // Nobody else's.
    for (const path of ["report", "manifest"]) {
      const answer = await linPortal("get", `/portal/jobs/${job.id}/${path}`);
      expect(answer.status).toBe(404);
      expect(errorOf(answer).message).toBe(
        "This visit is not on your account.",
      );
    }
    expect((await historyOf(linPortal)).visits).toEqual([]);
    expect((await historyOf(otherPortal)).visits).toEqual([]);
  });
});

describe("the office looking at a customer's portal", () => {
  const open = (token: string, cookie?: string) =>
    test.guest("user", cookie)("get", `/auth/view-as/${token}`);
  const start = async (call = office, customerId = ken.customerId) => {
    const answer = await call("post", `/customers/${customerId}/view-as`);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    const { url } = answer.body as { url: string };
    expect(url).toMatch(/^http:\/\/users\.test\/api\/v1\/auth\/view-as\//);
    return tokenOf(url);
  };

  it("opens a read-only portal from a link that works once", async () => {
    const token = await start();
    const opened = await open(token);
    expect(opened.status).toBe(303);
    expect(opened.headers.location).toBe("http://users.test/portal");
    const cookie = cookieOf(opened);
    expect(cookie).toMatch(/^gg_user=/);
    const viewing = test.guest("user", cookie ?? "");

    const me = await viewing("get", "/auth/me");
    expect(me.body).toMatchObject({
      name: "Drashya Patel",
      roles: ["customer"],
      readOnly: true,
      customer: { id: ken.customerId, name: ken.name },
    });
    const overview = await overviewOf(viewing);
    expect(overview).toMatchObject({
      readOnly: true,
      customer: { id: ken.customerId },
    });
    expect((await historyOf(viewing)).visits.length).toBeGreaterThan(0);
    expect((await invoicesOf(viewing)).invoices.length).toBeGreaterThan(0);

    // Reading only.
    const asked = await viewing("post", "/portal/service-requests", {
      locationId: ken.locationId,
      note: "Testing.",
    });
    expect(asked.status).toBe(403);
    expect(errorOf(asked).code).toBe("read_only");
    const anyJob = (await historyOf(viewing)).visits[0]?.jobId ?? "";
    expect(
      (
        await viewing("post", `/portal/jobs/${anyJob}/times`, {
          offerId: randomUUID(),
        })
      ).status,
    ).toBe(403);
    expect((await viewing("get", `/portal/quotes/${anyJob}/open`)).status).toBe(
      403,
    );
    const password = await viewing("post", "/auth/change-password", {
      currentPassword: "correct horse battery",
      newPassword: "a brand new password",
    });
    expect(password.status).toBe(403);
    // A customer login reaches no office work.
    expect((await viewing("get", "/service-requests")).status).toBe(403);
    // The office's own login is untouched.
    expect((await office("get", "/auth/me")).body).toMatchObject({
      readOnly: false,
      customer: null,
    });

    // The link worked once.
    const again = await open(token);
    expect(again.status).toBe(303);
    expect(again.headers.location).toBe("http://users.test/view-as/ended");
    expect(cookieOf(again)).toBeNull();

    await viewing("post", "/auth/logout").expect(204);
    expect((await viewing("get", "/portal/overview")).status).toBe(401);
  });

  it("refuses an old link, a stranger's customer and a former employee", async () => {
    const old = await start();
    test.moveClock(11 * 60_000);
    expect((await open(old)).headers.location).toBe(
      "http://users.test/view-as/ended",
    );

    expect(
      (await otherOffice("post", `/customers/${ken.customerId}/view-as`))
        .status,
    ).toBe(404);
    expect(
      (await luisPhone("post", `/customers/${ken.customerId}/view-as`)).status,
    ).toBe(403);
    expect(
      (await kenPortal("post", `/customers/${ken.customerId}/view-as`)).status,
    ).toBe(403);
    const cut = await open("x".repeat(10));
    expect(cut.status).toBe(303);
    expect(cut.headers.location).toBe("http://users.test/view-as/ended");

    // Someone who left the office after making the link.
    const leaving = await test.createUser(companyId, ["office"], {
      name: "Former Office",
    });
    const theirs = await start(await test.as(leaving));
    await test.db
      .update(users)
      .set({ status: "revoked" })
      .where(eq(users.id, leaving.id));
    const refused = await open(theirs);
    expect(refused.headers.location).toBe("http://users.test/view-as/ended");
    expect(cookieOf(refused)).toBeNull();
  });
});
