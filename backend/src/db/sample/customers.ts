import type { Transaction } from "../client.ts";
import {
  authorities,
  customers,
  locations,
  traps,
  users,
} from "../schema/index.ts";
import { and, eq } from "drizzle-orm";

type SampleTrap = {
  kind?: "outside_interceptor";
  gallons: number;
  position?: string;
};
type SampleLocation = {
  name: string;
  address: string;
  city: string;
  zip: string;
  county: string;
  at: [latitude: number, longitude: number];
  contact?: { name: string; role?: string; phone: string };
  access?: string;
  hours?: string;
  traps: SampleTrap[];
};
type SampleCustomer = {
  name: string;
  contact: string;
  phone: string;
  /** Mail to .example goes nowhere. */
  email: string;
  termsDays?: number | null;
  locations: SampleLocation[];
};

const one = (
  name: string,
  contact: string,
  phone: string,
  place: Omit<SampleLocation, "name">,
  termsDays: number | null = 7,
): SampleCustomer => ({
  name,
  contact,
  phone,
  email: `office@${name.toLowerCase().replace(/[^a-z]/g, "")}.example`,
  termsDays,
  locations: [{ name, contact: { name: contact, phone }, ...place }],
});

export const SAMPLE_CUSTOMERS: SampleCustomer[] = [
  {
    name: "Coastal Kitchens LLC",
    contact: "Maria Lopez",
    phone: "+12395550142",
    email: "billing@coastalkitchens.example",
    locations: [
      {
        name: "Bayside Grill",
        address: "812 Bay St",
        city: "Naples",
        zip: "34102",
        county: "Collier",
        at: [26.1423, -81.7948],
        contact: { name: "Eva Stone", role: "manager", phone: "+12395550186" },
        access: "Interceptor behind the building, beside the loading dock.",
        hours: "11 AM to 10 PM",
        traps: [
          {
            kind: "outside_interceptor",
            gallons: 400,
            position: "Behind the building, by the loading dock",
          },
        ],
      },
      {
        name: "Palm Diner",
        address: "4410 Lee Blvd",
        city: "Lehigh Acres",
        zip: "33971",
        county: "Lee",
        at: [26.6135, -81.6503],
        contact: {
          name: "Ken Wu",
          role: "kitchen manager",
          phone: "+12395550188",
        },
        access:
          "Back door on the alley. Gate code 4471. Service before 11 AM only.",
        hours: "7 AM to 9 PM",
        traps: [
          { gallons: 50, position: "Under the dish sink" },
          { gallons: 50, position: "Beside the mop sink" },
        ],
      },
      {
        name: "Harbor Tacos",
        address: "95 Dock Rd",
        city: "Fort Myers",
        zip: "33908",
        county: "Lee",
        at: [26.5021, -81.9496],
        contact: { name: "Luz Vega", role: "owner", phone: "+12395550177" },
        traps: [{ gallons: 100, position: "Next to the prep sink" }],
      },
    ],
  },
  one("Tiki Hut", "Sam Ortiz", "+12395550119", {
    address: "1200 Estero Blvd",
    city: "Fort Myers Beach",
    zip: "33931",
    county: "Lee",
    at: [26.4526, -81.9483],
    traps: [{ gallons: 100, position: "Under the bar sink" }],
  }),
  one("Ocean Wok", "Lin Chen", "+12395550164", {
    address: "3388 Cleveland Ave",
    city: "Fort Myers",
    zip: "33901",
    county: "Lee",
    at: [26.6087, -81.8723],
    traps: [{ gallons: 100, position: "Under the dish sink" }],
  }),
  // Cash on delivery: the invoice is due the day of the visit.
  one(
    "Sunrise Cafe",
    "Dana Reed",
    "+12395550107",
    {
      address: "77 Pine Island Rd",
      city: "Cape Coral",
      zip: "33909",
      county: "Lee",
      at: [26.6831, -81.9612],
      traps: [{ kind: "outside_interceptor", gallons: 300 }],
    },
    null,
  ),
  one("Reef Sushi", "Aki Tanaka", "+12395550173", {
    address: "501 5th Ave S",
    city: "Naples",
    zip: "34102",
    county: "Collier",
    at: [26.1418, -81.7989],
    traps: [{ gallons: 50, position: "Under the prep sink" }],
  }),
  one("Lakeside Deli", "Tom Becker", "+12395550151", {
    address: "2140 Colonial Blvd",
    city: "Fort Myers",
    zip: "33907",
    county: "Lee",
    at: [26.5968, -81.8685],
    traps: [{ gallons: 180, position: "Kitchen floor, by the back door" }],
  }),
  one("Mango Bar", "Rosa Diaz", "+12395550128", {
    address: "640 Vanderbilt Beach Rd",
    city: "Naples",
    zip: "34108",
    county: "Collier",
    at: [26.2541, -81.8093],
    traps: [{ gallons: 100 }],
  }),
  {
    name: "Gulf Pizza",
    contact: "Nick Russo",
    phone: "+12395550190",
    email: "office@gulfpizza.example",
    locations: [
      {
        name: "Gulf Pizza",
        address: "27 Shell Ave",
        city: "Fort Myers",
        zip: "33901",
        county: "Lee",
        at: [26.6402, -81.8652],
        contact: { name: "Nick Russo", phone: "+12395550190" },
        traps: [{ gallons: 90, position: "Under the dish sink" }],
      },
      {
        name: "Gulf Pizza Cape Coral",
        address: "1812 Del Prado Blvd",
        city: "Cape Coral",
        zip: "33990",
        county: "Lee",
        at: [26.6385, -81.9407],
        contact: { name: "Pia Russo", phone: "+12395550191" },
        traps: [{ gallons: 50 }],
      },
    ],
  },
  one("Coral Cafe", "June Park", "+12395550135", {
    address: "910 Cape Coral Pkwy",
    city: "Cape Coral",
    zip: "33904",
    county: "Lee",
    at: [26.5628, -81.9495],
    traps: [{ gallons: 180 }],
  }),
  one("Marina Cafe", "Paul Hess", "+12395550158", {
    address: "18 Harbor Dr",
    city: "Fort Myers",
    zip: "33919",
    county: "Lee",
    at: [26.5531, -81.9021],
    traps: [{ kind: "outside_interceptor", gallons: 350 }],
  }),
  one(
    "Sunset Bakery",
    "Ines Moya",
    "+12395550169",
    {
      address: "415 Palm Beach Blvd",
      city: "Fort Myers",
      zip: "33916",
      county: "Lee",
      at: [26.6581, -81.8465],
      traps: [{ gallons: 95 }],
    },
    null,
  ),
];

/** Customers, their restaurants and the counties and cities they are in. */
export async function addSampleCustomers(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  // One second apart, so lists show them in this order.
  const start = Date.now() - 60_000;
  // The customer login gets the paperwork, to try out emails with SEED_EMAILS.
  const [portalUser] = await tx
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(
      and(
        eq(users.companyId, companyId),
        eq(users.name, "Maria Lopez"),
        eq(users.status, "active"),
      ),
    );

  for (const [index, sample] of SAMPLE_CUSTOMERS.entries()) {
    const createdAt = new Date(start + index * 1000);
    const [customer] = await tx
      .insert(customers)
      .values({
        companyId,
        createdAt,
        name: sample.name,
        billingName: sample.contact,
        billingPhone: sample.phone,
        documentsEmail:
          index === 0 && portalUser && !portalUser.email.endsWith("example.com")
            ? portalUser.email
            : sample.email,
        termsDays: sample.termsDays,
      })
      .returning();
    if (!customer) throw new Error(`${sample.name} was not saved.`);
    if (index === 0 && portalUser) {
      await tx
        .update(users)
        .set({ customerId: customer.id })
        .where(eq(users.id, portalUser.id));
    }

    for (const [order, place] of sample.locations.entries()) {
      const [location] = await tx
        .insert(locations)
        .values({
          companyId,
          customerId: customer.id,
          createdAt: new Date(createdAt.getTime() + order * 100),
          name: place.name,
          address: place.address,
          city: place.city,
          zip: place.zip,
          county: place.county,
          latitude: place.at[0],
          longitude: place.at[1],
          contactName: place.contact?.name,
          contactRole: place.contact?.role,
          contactPhone: place.contact?.phone,
          contactEmail: sample.email,
          accessNotes: place.access,
          businessHours: place.hours,
        })
        .returning();
      if (!location) throw new Error(`${place.name} was not saved.`);
      await tx.insert(traps).values(
        place.traps.map((trap, number) => ({
          companyId,
          locationId: location.id,
          number: number + 1,
          kind: trap.kind ?? ("inside_trap" as const),
          capacityGallons: trap.gallons,
          position: trap.position,
        })),
      );
    }
  }

  // Placeholders: the client still has to give the real addresses.
  const place = (kind: "county" | "city", name: string) => ({
    companyId,
    kind,
    name,
    manifestEmail: `manifests@${name.toLowerCase().replace(/[^a-z]/g, "")}-${kind}.example`,
  });
  await tx
    .insert(authorities)
    .values([
      place("county", "Lee"),
      place("county", "Collier"),
      place("city", "Fort Myers"),
      place("city", "Naples"),
      place("city", "Cape Coral"),
    ]);
}
