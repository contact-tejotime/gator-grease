/** Checks that the rules reproduce the numbers shown in the design. */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canReleaseReport,
  categoryExtra,
  damageNoteComplete,
  daysLeftToSendManifest,
  disposalDifference,
  documentRecipients,
  estimateJobProfit,
  invoiceBalance,
  isVisitDue,
  loadGallons,
  nextDueDate,
  paymentStepOnCompletion,
  photoUploadSize,
  plannedLoad,
  priceForCapacity,
  trackingIsLive,
} from "./rules.ts";
import type { PriceListItem } from "./types.ts";

const priceList: PriceListItem[] = [
  {
    code: "50",
    description: "25 to 50 gallons",
    unitPrice: 17500,
    capacityFrom: 25,
    capacityTo: 50,
  },
  {
    code: "100",
    description: "51 to 100 gallons",
    unitPrice: 22000,
    capacityFrom: 51,
    capacityTo: 100,
  },
  {
    code: "200",
    description: "101 to 200 gallons",
    unitPrice: 27000,
    capacityFrom: 101,
    capacityTo: 200,
  },
  {
    code: "300",
    description: "201 to 300 gallons",
    unitPrice: 32000,
    capacityFrom: 201,
    capacityTo: 300,
  },
  {
    code: "400",
    description: "301 to 400 gallons",
    unitPrice: 39500,
    capacityFrom: 301,
    capacityTo: 400,
  },
  {
    code: "1000",
    description: "801 to 1,000 gallons",
    unitPrice: 55000,
    capacityFrom: 801,
    capacityTo: 1000,
  },
  { code: "$50 Off", description: "Loyalty discount", unitPrice: -5000 },
  {
    code: "Extra",
    description: "After hours or emergency, extra charge",
    unitPrice: 10000,
    appliesTo: ["after_hours", "emergency"],
  },
];

test("report is held until the invoice is paid in full", () => {
  const unpaid = { total: 39500, payments: [] };
  const paid = {
    total: 39500,
    payments: [
      {
        at: "2026-12-23T12:00:00-05:00",
        amount: 39500,
        method: "card" as const,
        channel: "link" as const,
      },
    ],
  };
  assert.equal(invoiceBalance(unpaid), 39500);
  assert.equal(canReleaseReport(unpaid, { holdReportUntilPaid: true }), false);
  assert.equal(canReleaseReport(paid, { holdReportUntilPaid: true }), true);
  assert.equal(canReleaseReport(unpaid, { holdReportUntilPaid: false }), true);
});

test("manifest deadlines on 23 December 2026", () => {
  assert.equal(daysLeftToSendManifest("2026-12-02", "2026-12-23"), 9); // M-1024
  assert.equal(daysLeftToSendManifest("2026-12-11", "2026-12-23"), 18); // M-1028
  assert.equal(daysLeftToSendManifest("2026-12-23", "2026-12-23"), 30); // M-1033
});

test("truck load L-0042 and the plan for Truck 1", () => {
  const load = {
    pickups: [
      { jobId: "14", gallons: 210 },
      { jobId: "15", gallons: 95 },
      { jobId: "16", gallons: 335 },
      { jobId: "17", gallons: 0 },
    ],
  };
  assert.equal(loadGallons(load), 640);
  assert.deepEqual(plannedLoad(1000, 640, [96, 90]), {
    planned: 826,
    fits: true,
    roomLeft: 174,
  });
});

test("load L-0041 is 40 gallons short at the facility", () => {
  const load = {
    pickups: [{ jobId: "x", gallons: 980 }],
    disposal: {
      facilityName: "[FACILITY NAME]",
      takenBy: "Luis Ramos",
      facilityOperator: "[OPERATOR NAME]",
      disposedOn: "2026-12-18",
      gallonsReceived: 940,
      ticketNumber: "T-55871",
      facilityPermitted: true,
    },
  };
  assert.equal(disposalDifference(load), 40);
});

test("cleaning price follows trap size", () => {
  assert.equal(priceForCapacity(priceList, 100)?.unitPrice, 22000); // Palm Diner
  assert.equal(priceForCapacity(priceList, 180)?.unitPrice, 27000); // Lakeside Deli
  assert.equal(priceForCapacity(priceList, 400)?.unitPrice, 39500); // Bayside Grill
  assert.equal(priceForCapacity(priceList, 600), undefined); // no price set
});

test("profit estimate for job 17", () => {
  const rates = { laborPerHour: 2800, fuelPerJob: 900, disposalPerGallon: 18 };
  assert.deepEqual(
    estimateJobProfit(
      { invoiceTotal: 17000, laborHours: 1, gallons: 96 },
      rates,
    ),
    {
      labor: 2800,
      fuel: 900,
      disposal: 1728,
      profit: 11572,
      marginPercent: 68,
    },
  );
  // New job 18: $220.00 and about 100 gallons leave $165.00, 75%.
  const estimate = estimateJobProfit(
    { invoiceTotal: 22000, laborHours: 1, gallons: 100 },
    rates,
  );
  assert.equal(estimate.profit, 16500);
  assert.equal(estimate.marginPercent, 75);
});

test("after hours and emergency jobs add $100.00", () => {
  assert.equal(categoryExtra(priceList, "standard"), 0);
  assert.equal(categoryExtra(priceList, "after_hours"), 10000);
  assert.equal(categoryExtra(priceList, "emergency"), 10000);
});

test("one address receives the documents of every location", () => {
  const customer = { documentsEmail: "billing@coastalkitchens.example" };
  assert.deepEqual(documentRecipients(customer, {}), [
    "billing@coastalkitchens.example",
  ]);
  assert.deepEqual(
    documentRecipients(customer, {
      documentsCopyEmail: "palmdiner@coastalkitchens.example",
    }),
    ["billing@coastalkitchens.example", "palmdiner@coastalkitchens.example"],
  );
  // The same address typed again is not sent twice.
  assert.deepEqual(
    documentRecipients(customer, {
      documentsCopyEmail: "Billing@CoastalKitchens.example",
    }),
    ["billing@coastalkitchens.example"],
  );
});

test("payment step when job 17 is completed", () => {
  // Both rules are on in the design (Office 13).
  const rules = {
    chargeSavedCardOnCompletion: true,
    sendInvoiceOnCompletion: true,
  };
  const savedCard = {
    provider: "stripe" as const,
    token: "pm_sample",
    kind: "card" as const,
    brand: "Visa",
    last4: "4242",
    savedOn: "2026-12-23",
    autoPayAgreed: true,
  };
  // Coastal Kitchens has no saved card: INV-0117 goes out by itself.
  assert.equal(paymentStepOnCompletion(17000, {}, rules), "send_invoice");
  // With that rule off, the invoice waits for the office.
  assert.equal(
    paymentStepOnCompletion(
      17000,
      {},
      { ...rules, sendInvoiceOnCompletion: false },
    ),
    "office_sends_invoice",
  );
  assert.equal(
    paymentStepOnCompletion(17000, { savedPaymentMethod: savedCard }, rules),
    "charge_saved_card",
  );
  // A card saved without the agreement to charge it is left alone.
  assert.equal(
    paymentStepOnCompletion(
      17000,
      { savedPaymentMethod: { ...savedCard, autoPayAgreed: false } },
      rules,
    ),
    "send_invoice",
  );
  // Luis took the $170.00 on site.
  assert.equal(paymentStepOnCompletion(0, {}, rules), "nothing_due");
});

test("flexible contract visits: due about every 3 months", () => {
  const first = nextDueDate("2026-12-23", "every_3_months");
  const second = nextDueDate(first, "every_3_months");
  const third = nextDueDate(second, "every_3_months");
  assert.deepEqual(
    [first, second, third],
    ["2027-03-23", "2027-06-23", "2027-09-23"],
  );
  assert.equal(nextDueDate("2026-11-30", "every_3_months"), "2027-02-28");
  assert.equal(nextDueDate("2026-12-23", "every_2_weeks"), "2027-01-06");
  // On 23 Dec 2026 a visit due 6 Jan is on the due list, one due 7 Jan is not.
  assert.equal(isVisitDue("2027-01-06", "2026-12-23"), true);
  assert.equal(isVisitDue("2027-01-07", "2026-12-23"), false);
  assert.equal(isVisitDue("2026-12-20", "2026-12-23"), true); // overdue
});

test("photos are made smaller before they upload", () => {
  assert.deepEqual(photoUploadSize(4032, 3024), { width: 1600, height: 1200 });
  assert.deepEqual(photoUploadSize(3024, 4032), { width: 1200, height: 1600 });
  assert.deepEqual(photoUploadSize(1200, 900), { width: 1200, height: 900 });
});

test("damage seen before work needs a description", () => {
  assert.equal(damageNoteComplete({ damageSeen: false }), true);
  assert.equal(
    damageNoteComplete({ damageSeen: true, description: " " }),
    false,
  );
  assert.equal(
    damageNoteComplete({
      damageSeen: true,
      description: "Cracked floor tile left of trap 1. See photo 3.",
    }),
    true,
  );
});

test("the tracking page follows the truck only while it is on the way", () => {
  assert.equal(trackingIsLive("scheduled"), false);
  assert.equal(trackingIsLive("on_my_way"), true);
  assert.equal(trackingIsLive("on_site"), false);
});
