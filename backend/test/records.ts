import { randomUUID } from "node:crypto";
import type { TestApp } from "./helpers.ts";

type Call = Awaited<ReturnType<TestApp["as"]>>;
const idOf = (answer: { body: unknown; status: number }) => {
  if (answer.status !== 201) {
    throw new Error(`Not saved: ${JSON.stringify(answer.body)}`);
  }
  return (answer.body as { id: string }).id;
};

/** The price list and two templates of the design, saved by the owner. */
export async function addPrices(owner: Call) {
  const price = async (body: object) =>
    idOf(await owner("post", "/price-list", body));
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
      await owner("post", "/job-templates", {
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
