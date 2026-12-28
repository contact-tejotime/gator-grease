import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { messages } from "../src/db/schema/index.ts";
import { parseCsv } from "../src/modules/customers/import.ts";
import { isReachable } from "../src/messages/transports.ts";
import { createTestApp, errorOf, type TestUser } from "./helpers.ts";

const test = await createTestApp();
type Call = Awaited<ReturnType<typeof test.as>>;
type Row = Record<string, unknown> & { id: string };
let office: Call;
let stranger: Call;
let officeUser: TestUser;

const place = {
  name: "Palm Diner",
  address: "4410 Lee Blvd",
  city: "Lehigh Acres",
  county: "Lee County",
};

async function addCustomer(name: string, call = office): Promise<Row> {
  const answer = await call("post", "/customers", { name });
  expect(answer.status).toBe(201);
  return answer.body as Row;
}

async function addLocation(customerId: string, extra = {}): Promise<Row> {
  const answer = await office("post", `/customers/${customerId}/locations`, {
    ...place,
    ...extra,
  });
  expect(answer.status).toBe(201);
  return answer.body as Row;
}

beforeAll(async () => {
  const company = await test.createCompany();
  officeUser = await test.createUser(company.id, ["admin"]);
  office = await test.as(officeUser);
  const other = await test.createCompany("Other Grease");
  stranger = await test.as(await test.createUser(other.id, ["admin"]));
});

describe("customers", () => {
  it("saves, reads and changes a customer", async () => {
    const customer = await addCustomer("Coastal Kitchens LLC");
    expect(customer).toMatchObject({ termsDays: 7, invoiceMode: "per_visit" });

    const changed = await office("patch", `/customers/${customer.id}`, {
      billingName: "Maria Lopez",
      billingPhone: "239-555-0142",
      documentsEmail: "Billing@Coastal.example",
      termsDays: null,
    });
    expect(changed.body).toMatchObject({
      name: "Coastal Kitchens LLC",
      billingPhone: "+12395550142",
      documentsEmail: "billing@coastal.example",
      termsDays: null,
    });
    const read = await office("get", `/customers/${customer.id}`);
    expect(read.body).toMatchObject({
      customer: { billingName: "Maria Lopez" },
      locations: [],
    });
  });

  it("saves a new customer with a first location, or neither", async () => {
    const name = "Pelican Grill";
    const location = {
      ...place,
      traps: [{ kind: "inside_trap", capacityGallons: 100 }],
    };
    const wrong = await office("post", "/customers", {
      name,
      location: { ...location, address: "", traps: [{ kind: "inside_trap" }] },
    });
    expect(wrong.status).toBe(400);
    expect(Object.keys(errorOf(wrong).fields ?? {})).toEqual(
      expect.arrayContaining([
        "location.address",
        "location.traps.0.capacityGallons",
      ]),
    );
    // The name is still free: nothing was saved.
    const saved = await office("post", "/customers", { name, location });
    expect(saved.status).toBe(201);
    const { locationId } = saved.body as { locationId: string };
    const read = await office("get", `/locations/${locationId}`);
    expect(read.body).toMatchObject({
      address: place.address,
      traps: [{ capacityGallons: 100 }],
    });
  });

  it("refuses bad input and a name that is taken", async () => {
    await addCustomer("Twice Diner");
    const again = await office("post", "/customers", { name: "twice diner" });
    expect(again.status).toBe(409);
    expect(errorOf(again).fields?.name).toMatch(/already have/);

    const bad = await office("post", "/customers", {
      name: " ",
      documentsEmail: "nope",
      termsDays: 900,
      companyId: officeUser.companyId,
    });
    expect(bad.status).toBe(400);
    expect(Object.keys(errorOf(bad).fields ?? {}).sort()).toEqual([
      "documentsEmail",
      "form",
      "name",
      "termsDays",
    ]);
  });

  it("archives, restores and lists by tab, search and county", async () => {
    const customer = await addCustomer("Zebra Cafe");
    await addLocation(customer.id, { county: "Collier", city: "Naples" });
    const list = async (query: string) =>
      (await office("get", `/customers?${query}`)).body as {
        customers: Row[];
        counts: Record<string, number>;
        counties: string[];
      };
    expect((await list("q=zebra")).customers).toMatchObject([
      { name: "Zebra Cafe", locationCount: 1 },
    ]);
    expect((await list("county=Collier")).customers).toHaveLength(1);
    expect((await list("county=Monroe")).customers).toHaveLength(0);

    await office("patch", `/customers/${customer.id}`, { archived: true });
    expect((await list("q=zebra")).counts).toMatchObject({
      all: 0,
      archived: 1,
    });
    await office("patch", `/customers/${customer.id}`, { archived: false });
    expect((await list("q=zebra")).counts).toMatchObject({ all: 1 });
    await office("get", "/customers?page=0").expect(400);
  });

  it("is hidden from other companies, everywhere", async () => {
    const customer = await addCustomer("Private Kitchen");
    const location = await addLocation(customer.id, {
      traps: [
        {
          kind: "inside_trap",
          capacityGallons: 50,
          capacityEstimated: false,
        },
      ],
    });
    const trap = (location.traps as Row[])[0];
    const tries = [
      ["get", `/customers/${customer.id}`],
      ["patch", `/customers/${customer.id}`, { name: "Mine" }],
      ["get", `/customers/${customer.id}/portal-users`],
      ["post", `/customers/${customer.id}/locations`, place],
      ["get", `/locations/${location.id}`],
      ["patch", `/locations/${location.id}`, { name: "Mine" }],
      ["patch", `/traps/${trap?.id}`, { capacityGallons: 1 }],
      ["delete", `/traps/${trap?.id}`],
      [
        "post",
        `/customers/${customer.id}/portal-users`,
        { name: "Spy", email: "spy@example.com" },
      ],
    ] as const;
    for (const [method, url, body] of tries) {
      const answer = await stranger(method, url, body);
      expect([url, answer.status]).toEqual([url, 404]);
    }
    const search = await stranger("get", "/search?q=private");
    expect(search.body).toEqual({ results: [] });
  });
});

describe("customers to choose from for a job", () => {
  it("lists open customers with their open locations, also without any", async () => {
    const customer = await addCustomer("Choice Kitchens");
    const open = await addLocation(customer.id, { name: "Choice Grill" });
    const closed = await addLocation(customer.id, { name: "Choice Closed" });
    await office("patch", `/locations/${closed.id}`, { archived: true });
    await addCustomer("Choice Without Location");
    const gone = await addCustomer("Choice Gone");
    await office("patch", `/customers/${gone.id}`, { archived: true });

    const choices = async (call: Call) => {
      const answer = await call("get", "/customers/choices");
      expect(answer.status).toBe(200);
      return (
        answer.body as { customers: { name: string; locations: Row[] }[] }
      ).customers.filter((item) => item.name.startsWith("Choice "));
    };
    expect(await choices(office)).toMatchObject([
      { name: "Choice Kitchens", locations: [{ id: open.id }] },
      { name: "Choice Without Location", locations: [] },
    ]);
    expect(await choices(stranger)).toEqual([]);
  });
});

describe("locations and traps", () => {
  it("saves a location with its traps, and changes both", async () => {
    const customer = await addCustomer("Trap House");
    const location = await addLocation(customer.id, {
      zip: "33971",
      latitude: 26.6,
      longitude: -81.6,
      traps: [
        { kind: "inside_trap", capacityGallons: 50, capacityEstimated: true },
      ],
    });
    expect(location).toMatchObject({
      county: "Lee",
      state: "FL",
      traps: [{ number: 1, capacityEstimated: true }],
    });

    const second = await office("post", `/locations/${location.id}/traps`, {
      kind: "outside_interceptor",
      capacityGallons: 400,
    });
    expect(second.body).toMatchObject({ number: 2 });
    await office("delete", `/traps/${(second.body as Row).id}`).expect(204);
    const read = await office("get", `/locations/${location.id}`);
    expect((read.body as { traps: Row[] }).traps).toHaveLength(1);

    // Another street: the map position no longer fits.
    const moved = await office("patch", `/locations/${location.id}`, {
      address: "1 New Rd",
    });
    expect(moved.body).toMatchObject({ latitude: null, longitude: null });
  });

  it("allows 8 traps, as many as the state form has", async () => {
    const location = await addLocation((await addCustomer("Eight")).id);
    const add = () =>
      office("post", `/locations/${location.id}/traps`, {
        kind: "inside_trap",
        capacityGallons: 50,
      });
    const numbers = (await Promise.all(Array.from({ length: 8 }, add))).map(
      (answer) => (answer.body as { number: number }).number,
    );
    expect(numbers.sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect((await add()).status).toBe(409);
  });

  it("keeps a photo of a trap, and only real pictures", async () => {
    const location = await addLocation((await addCustomer("Photo")).id, {
      traps: [
        { kind: "inside_trap", capacityGallons: 50, capacityEstimated: false },
      ],
    });
    const trap = (location.traps as Row[])[0];
    const upload = (data: Buffer) =>
      office("put", `/traps/${trap?.id}/photo`)
        .set("content-type", "image/jpeg")
        .set("x-file-name", encodeURIComponent("trap é.jpg"))
        .send(data);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const saved = await upload(jpeg);
    expect(saved.status).toBe(200);
    const file = await office(
      "get",
      `/files/${(saved.body as { photoFileId: string }).photoFileId}`,
    );
    expect(file.body).toEqual(jpeg);

    const script = await upload(Buffer.from("<script>alert(1)</script>"));
    expect(errorOf(script).code).toBe("wrong_file_type");
    expect((await upload(Buffer.alloc(0))).status).toBe(400);
    expect((await upload(Buffer.alloc(13 * 1024 * 1024, 1))).status).toBe(413);
  });
});

describe("portal logins of a customer", () => {
  it("invites, revokes and restores", async () => {
    const customer = await addCustomer("Portal People");
    const invited = await office(
      "post",
      `/customers/${customer.id}/portal-users`,
      { name: "Ana Cruz", email: "ana.cruz@example.com" },
    );
    expect(invited.status).toBe(201);
    const { user, inviteUrl } = invited.body as {
      user: Row;
      inviteUrl: string;
    };
    expect(inviteUrl).toMatch(/^http:\/\/users\.test\/invite\//);
    const [mail] = await test.db
      .select()
      .from(messages)
      .where(eq(messages.recipient, "ana.cruz@example.com"));
    expect(mail?.body).toContain("your visits, quotes, invoices and reports");

    const twice = await office(
      "post",
      `/customers/${customer.id}/portal-users`,
      { name: "Ana", email: "ana.cruz@example.com" },
    );
    expect(errorOf(twice).code).toBe("email_taken");

    const base = `/customers/${customer.id}/portal-users`;
    await office("post", `${base}/${user.id}/revoke`).expect(204);
    expect((await office("get", base)).body).toMatchObject({
      users: [{ name: "Ana Cruz", status: "revoked" }],
    });
    const back = await office("post", `${base}/${user.id}/restore`);
    expect(back.body).toMatchObject({
      inviteUrl: expect.stringContaining("/invite/") as string,
    });
    // Staff routes never touch customer logins.
    const owner = await test.as(
      await test.createUser(officeUser.companyId, ["admin"]),
    );
    await owner("post", `/staff/${user.id}/revoke`).expect(404);
  });
});

describe("import", () => {
  const csv = [
    "Customer,Contact,Phone,Email,Location,Address,City,County,Trap gallons",
    '"Import, Inc.",Jo Bell,239-555-0111,jo@import.example,Store 1,1 First St,Naples,Collier County,"1,000"',
    '"Import, Inc.",,,,Store 2,2 Second St,Naples,Collier,',
    "Broken Row,,,not-an-email,,3 Third St,Naples,Collier,",
    "No Address,,,,,,Naples,Collier,",
  ].join("\r\n");

  it("shows what will happen, then does it, and does not double", async () => {
    const run = async (dryRun: boolean) =>
      (await office("post", "/customers/import", { csv, dryRun }))
        .body as Record<string, unknown>;
    const expected = {
      newCustomers: 1,
      newLocations: 2,
      skipped: 0,
      rows: 4,
      problems: [
        { line: 4, message: "Enter an email like name@example.com." },
        { line: 5, message: "The address is missing." },
      ],
    };
    expect(await run(true)).toEqual(expected);
    expect(await run(false)).toEqual(expected);
    expect(await run(false)).toMatchObject({
      newCustomers: 0,
      newLocations: 0,
      skipped: 2,
    });
    const found = await office("get", "/search?q=second st");
    expect(found.body).toMatchObject({
      results: [{ kind: "location", title: "Store 2" }],
    });
  });

  it("names the columns that are missing", async () => {
    const answer = await office("post", "/customers/import", {
      csv: "name,city\nA,B",
      dryRun: true,
    });
    expect(errorOf(answer).message).toContain(
      "Missing: customer, address, county.",
    );
  });

  it("reads quotes, commas and line breaks inside cells", () => {
    expect(parseCsv('\uFEFFa,"b ""x"", c"\n\n"line\nbreak",d')).toEqual([
      ["a", 'b "x", c'],
      ["line\nbreak", "d"],
    ]);
  });
});

describe("search", () => {
  it("finds names, addresses and phone numbers, and takes % as text", async () => {
    const customer = await addCustomer("Searchable Bistro");
    await office("patch", `/customers/${customer.id}`, {
      billingPhone: "239 555 0199",
    });
    const find = async (q: string) =>
      (
        (await office("get", `/search?q=${encodeURIComponent(q)}`)).body as {
          results: { title: string }[];
        }
      ).results.map((item) => item.title);
    expect(await find("searchable")).toEqual(["Searchable Bistro"]);
    expect(await find("555-0199")).toEqual(["Searchable Bistro"]);
    expect(await find("%%")).toEqual([]);
    expect(await find("s")).toEqual([]);
  });

  it("finds a place from its whole address on one line, words in any order", async () => {
    const customer = await addCustomer("Quayside Holdings");
    await addLocation(customer.id, {
      name: "Quayside Grill",
      address: "8812 Quillfeather Way",
      city: "Fort Myers",
      state: "FL",
      zip: "33916",
    });
    const find = async (q: string) => {
      const answer = await office("get", `/search?q=${encodeURIComponent(q)}`);
      expect(answer.status).toBe(200);
      return (answer.body as { results: { kind: string; title: string }[] })
        .results;
    };
    const grill = [{ kind: "location", title: "Quayside Grill" }];
    expect(await find("8812 Quillfeather Way, Fort Myers, FL 33916")).toEqual(
      grill.map((item) => expect.objectContaining(item) as unknown),
    );
    expect(await find("quillfeather 8812")).toMatchObject(grill);
    expect(await find("Quayside Grill, Fort Myers.")).toMatchObject(grill);
    // A word that is nowhere finds nothing.
    expect(await find("8812 Quillfeather Tampa")).toEqual([]);

    // A long pasted address is taken: only its first eight words count.
    const pasted =
      "Quayside Grill, 8812 Quillfeather Way, Fort Myers, FL 33916, United States, by the old harbor bridge and the fish market";
    expect(pasted.length).toBeGreaterThan(100);
    expect(await find(pasted)).toMatchObject(grill);
    const tooLong = await office(
      "get",
      `/search?q=${encodeURIComponent("x".repeat(201))}`,
    );
    expect(tooLong.status).toBe(400);
    expect(errorOf(tooLong).fields?.q).toBeDefined();
  });
});

describe("counties and cities", () => {
  it("lists the ones customers are in but nobody added", async () => {
    await addLocation((await addCustomer("County Test")).id, {
      county: "Hendry",
      city: "LaBelle",
    });
    const before = await office("get", "/authorities");
    expect((before.body as { missing: unknown[] }).missing).toContainEqual({
      kind: "county",
      name: "Hendry",
      state: "FL",
    });

    const input = {
      kind: "county",
      name: "Hendry",
      manifestEmail: "grease@hendry.example",
    };
    const saved = await office("post", "/authorities", input);
    expect(saved.status).toBe(201);
    expect((await office("post", "/authorities", input)).status).toBe(409);
    const id = (saved.body as Row).id;
    const changed = await office("patch", `/authorities/${id}`, {
      manifestEmail: "",
    });
    expect(changed.body).toMatchObject({ manifestEmail: null });
    await stranger("patch", `/authorities/${id}`, { name: "X" }).expect(404);
  });
});

describe("sample addresses", () => {
  it("are never sent to, real ones are", () => {
    for (const sample of [
      "a@example.com",
      "office@tikihut.example",
      "a@mail.example.org",
      "+12395550142",
    ]) {
      expect([sample, isReachable(sample)]).toEqual([sample, false]);
    }
    for (const real of ["a@gmail.com", "a@myexample.com", "+12395560142"]) {
      expect([real, isReachable(real)]).toEqual([real, true]);
    }
  });
});
