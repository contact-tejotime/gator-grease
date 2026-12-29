import { randomUUID } from "node:crypto";
import { signaturePicture, ticketPhoto } from "../src/db/sample/pictures.ts";
import { SYSTEM_KEYS } from "../src/modules/reports/questions.ts";
import type { TestApp } from "./helpers.ts";

type Call = Awaited<ReturnType<TestApp["as"]>>;
const idOf = (answer: { body: unknown; status: number }) => {
  if (answer.status !== 201) {
    throw new Error(`Not saved: ${JSON.stringify(answer.body)}`);
  }
  return (answer.body as { id: string }).id;
};

/** The price list and two templates of the design, saved by an admin. */
export async function addPrices(admin: Call) {
  const price = async (body: object) =>
    idOf(await admin("post", "/price-list", body));
  await price({
    code: "50",
    description: "25 to 50 gallons",
    unitPriceCents: 17500,
    capacityFrom: 25,
    capacityTo: 50,
  });
  await price({
    code: "100",
    description: "51 to 100 gallons",
    unitPriceCents: 22000,
    capacityFrom: 51,
    capacityTo: 100,
  });
  await price({
    code: "400",
    description: "301 to 400 gallons",
    unitPriceCents: 39500,
    capacityFrom: 301,
    capacityTo: 400,
  });
  await price({
    code: "Extra",
    description: "After hours or emergency, extra charge",
    unitPriceCents: 10000,
    appliesTo: ["after_hours", "emergency"],
  });
  const template = async (name: string, category: string) =>
    idOf(
      await admin("post", "/job-templates", {
        name,
        description: name,
        instructions: "Fill in the report on site.",
        category,
        addsCleaningPrice: true,
        createsManifest: true,
        durationMinutes: 60,
        lines: [],
      }),
    );
  return {
    cleaningId: await template("Grease trap cleaning", "standard"),
    emergencyId: await template("Emergency backup", "emergency"),
  };
}

/** A customer with one restaurant and traps of these sizes. */
export async function addPlace(office: Call, gallons: number[], extra = {}) {
  const name = `Diner ${randomUUID().slice(0, 8)}`;
  const customerId = idOf(
    await office("post", "/customers", {
      name,
      billingName: "Lin Chen",
      billingPhone: "239-555-0164",
      documentsEmail: "lin@oceanwok.test",
    }),
  );
  const locationId = idOf(
    await office("post", `/customers/${customerId}/locations`, {
      name,
      address: "4410 Lee Blvd",
      city: "Lehigh Acres",
      county: "Lee",
      contactName: "Ken Wu",
      contactPhone: "239-555-0188",
      traps: gallons.map((capacityGallons) => ({
        kind: "inside_trap",
        capacityGallons,
        capacityEstimated: false,
      })),
      ...extra,
    }),
  );
  return { customerId, locationId, name };
}

/**
 * The technician fills in the report with these gallons in trap 1, both
 * sign, and the job is completed: the invoice goes out, the gallons go on
 * the truck and the manifest waits for the disposal run.
 */
export async function finishVisit(
  phone: Call,
  jobId: string,
  input: {
    gallons: number;
    today: string;
    customer?: string;
    /** "Take payment" on site: the invoice waits for it. */
    takePayment?: boolean;
  },
) {
  const report = (await phone("get", `/tech/jobs/${jobId}/report`)).body as {
    questions: {
      id: string;
      key: string;
      type: string;
      choices: string[];
    }[];
  };
  for (const question of report.questions) {
    let value: unknown = null;
    if (question.key === SYSTEM_KEYS.trap1Gallons) value = input.gallons;
    else if (question.key === SYSTEM_KEYS.otherTrapsGallons) value = null;
    else if (question.key === SYSTEM_KEYS.trapCondition) value = "Good.";
    else if (question.key === SYSTEM_KEYS.customerName) {
      value = input.customer ?? "Ken Wu";
    } else if (question.key === SYSTEM_KEYS.serviceResult) value = "Completed";
    else if (question.type === "date") value = input.today;
    else if (question.type === "text") value = "Luis Ramos";
    else if (question.type === "long_text") value = "All good.";
    else if (question.type === "number") value = 4;
    else if (question.type === "multiple_choice") value = question.choices;
    else if (question.type === "single_choice") value = question.choices[0];
    else if (question.type === "photo") {
      await phone(
        "post",
        `/tech/jobs/${jobId}/photos?questionId=${question.id}`,
      )
        .set("content-type", "image/png")
        .send(ticketPhoto(2))
        .expect(201);
    }
    if (value === null) continue;
    await phone("put", `/tech/jobs/${jobId}/report/answers/${question.id}`, {
      value,
    }).expect(200);
  }
  for (const stage of ["before", "after"]) {
    await phone("put", `/tech/jobs/${jobId}/damage-notes/${stage}`, {
      damageSeen: false,
    }).expect(200);
  }
  for (const [role, name] of [
    ["hauler", "Luis Ramos"],
    ["customer", input.customer ?? "Ken Wu"],
  ] as const) {
    await phone(
      "put",
      `/tech/jobs/${jobId}/signatures/${role}?name=${encodeURIComponent(name)}`,
    )
      .set("content-type", "image/png")
      .send(signaturePicture(2))
      .expect(200);
  }
  const done = await phone("post", `/tech/jobs/${jobId}/complete`, {
    openForBusiness: true,
    ...(input.takePayment && { takePayment: true }),
  });
  if (done.status !== 200) {
    throw new Error(`Not completed: ${JSON.stringify(done.body)}`);
  }
}
