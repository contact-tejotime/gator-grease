import { readFile } from "node:fs/promises";
import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { printable } from "./text.ts";

/*
 * Florida's own grease waste service manifest, DEP Form 62-705.300(3),
 * December 2025, filled in field by field. The form is the state's PDF, kept
 * in backend/forms; only the values and the drawn signatures are added.
 */

const FORM = new URL("../../forms/fl-dep-62-705-300-3.pdf", import.meta.url);
let form: Promise<Uint8Array> | null = null;
const formBytes = () => (form ??= readFile(FORM));

/** Parts A to C as printed. Kept with the manifest once it is sent. */
export type PrintedManifest = {
  number: string;
  hauler: {
    company: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    licenseNumber: string;
    contactName: string;
    contactEmail: string;
    driverName: string;
    truckCapacityGallons: number | null;
    /** The sizes of tanks 1 to 4, from the truck. */
    tankGallons: (number | null)[];
    removalDate: string;
  };
  originator: {
    name: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    contactName: string;
    contactEmail: string;
    duringBusinessHours: boolean;
    removalDate: string;
    receptacle: {
      interceptor: boolean;
      trap: boolean;
      outside: boolean;
      inside: boolean;
      other: boolean;
    };
    trapCondition: string;
    /** Trap 1 to 8, as printed. */
    trapGallons: string[];
    haulerName: string;
    signedOn: string;
    /** The person at the restaurant. Empty when it was closed. */
    operatorName: string;
  };
  disposal: {
    facility: string;
    contactName: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    county: string;
    phone: string;
    disposedOn: string;
    gallonsReceived: number;
    certified: boolean;
    ticketNumber: string;
    haulerName: string;
    operatorName: string;
  } | null;
  /** Stored files of the four drawn signatures. */
  signatures: {
    hauler: string | null;
    originator: string | null;
    disposalHauler: string | null;
    operator: string | null;
  };
};

export type SignaturePictures = Partial<
  Record<keyof PrintedManifest["signatures"], Buffer | null>
>;

/** "2026-12-02" becomes "12/02/2026", as on US forms. */
const usDate = (date: string) =>
  date ? `${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(0, 4)}` : "";

/** "+12395550151" becomes "(239) 555-0151". Other numbers stay as typed. */
export const usPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  const local =
    digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : phone;
};

const amount = (gallons: number | null | undefined) =>
  gallons === null || gallons === undefined ? "" : String(gallons);

export async function manifestPdf(
  printed: PrintedManifest,
  pictures: SignaturePictures,
  options: { draft?: string; flatten?: boolean } = {},
): Promise<Buffer> {
  const doc = await PDFDocument.load(await formBytes());
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fields = doc.getForm();
  const page = doc.getPage(0);
  const text = (name: string, value: string, size = 9) => {
    const field = fields.getTextField(name);
    field.setText(printable(value));
    field.setFontSize(size);
  };
  const { hauler, originator, disposal } = printed;

  text("undefined", printed.number);
  // A. Hauler
  text("Hauler Company Name", hauler.company);
  text("Driver Name", hauler.driverName);
  text("Address", hauler.address);
  text("Phone", usPhone(hauler.phone));
  text("Hauler License", hauler.licenseNumber, 8);
  text("City", hauler.city);
  text("State", hauler.state);
  text("Zip", hauler.zip);
  text("County", hauler.county);
  text("Contact Name", hauler.contactName);
  text("Contact Email", hauler.contactEmail);
  text("Truck Load Capacity", amount(hauler.truckCapacityGallons));
  text("Date of Grease Removal", usDate(hauler.removalDate));
  for (const [index, size] of hauler.tankGallons.slice(0, 4).entries()) {
    text(`Tank ${index + 1}`, amount(size));
  }
  // B. Originator
  text("Originator Company Name", originator.name);
  text("Address_2", originator.address);
  text("Phone_2", usPhone(originator.phone));
  text("City_2", originator.city);
  text("State_2", originator.state);
  text("Zip_2", originator.zip);
  text("County_2", originator.county);
  text("Contact Name_2", originator.contactName);
  text("Contact Email_2", originator.contactEmail);
  fields
    .getRadioGroup("During Business Hours")
    .select(originator.duringBusinessHours ? "Yes" : "No");
  text("Removal Date", usDate(originator.removalDate));
  const boxes: [string, boolean][] = [
    ["Grease Interceptor", originator.receptacle.interceptor],
    ["Grease Trap", originator.receptacle.trap],
    ["Outside", originator.receptacle.outside],
    ["Inside", originator.receptacle.inside],
    ["Other", originator.receptacle.other],
  ];
  for (const [name, ticked] of boxes) {
    if (ticked) fields.getCheckBox(name).check();
  }
  const condition = fields.getTextField("Trap Condition");
  condition.enableMultiline();
  condition.setText(printable(originator.trapCondition.slice(0, 400)));
  condition.setFontSize(originator.trapCondition.length > 110 ? 6 : 8);
  for (const [index, value] of originator.trapGallons.slice(0, 8).entries()) {
    text(`Trap ${index + 1}`, value);
  }
  text("Haulers Name Printed", originator.haulerName);
  text("Date", usDate(originator.signedOn), 8);
  text("Originator Operators Name", originator.operatorName);
  text("Date_2", originator.operatorName ? usDate(originator.signedOn) : "", 8);
  // C. Disposal facility
  if (disposal) {
    text("Disposal Facility Name", disposal.facility);
    text("Contact Name_3", disposal.contactName);
    text("Address_3", disposal.address);
    text("Phone_3", usPhone(disposal.phone));
    text("City_3", disposal.city);
    text("State_3", disposal.state);
    text("Zip_3", disposal.zip);
    text("County_3", disposal.county);
    text("Date of Grease Waste Disposal", usDate(disposal.disposedOn));
    text(
      "Total Amount of Grease Waste Received",
      amount(disposal.gallonsReceived),
    );
    fields
      .getRadioGroup("Disposal Facility Certified or Permitted")
      .select(disposal.certified ? "Yes_2" : "No_2");
    text("Billing ReceiptTicket Number", disposal.ticketNumber);
    text("Haulers Name Printed_2", disposal.haulerName);
    text("Date_3", usDate(disposal.disposedOn), 8);
    text("Disposal Facility Operators Name", disposal.operatorName);
    text("Date_4", usDate(disposal.disposedOn), 8);
  }

  // The drawn signatures go on the signature lines.
  const lines: [keyof PrintedManifest["signatures"], string][] = [
    ["hauler", "Signature1_es_:signer:signature"],
    ["originator", "Signature2_es_:signer:signature"],
    ["disposalHauler", "Signature3_es_:signer:signature"],
    ["operator", "Signature4_es_:signer:signature"],
  ];
  for (const [role, name] of lines) {
    const field = fields.getTextField(name);
    const box = field.acroField.getWidgets()[0]?.getRectangle();
    const png = pictures[role];
    if (box && png) await drawSignature(doc, page, png, box);
    // Left empty: the picture is the signature.
    field.setText("");
  }

  fields.updateFieldAppearances(font);
  // Flattened, the values are part of the page and cannot be edited.
  if (options.flatten !== false) fields.flatten();
  if (options.draft) stamp(page, font, options.draft);
  return Buffer.from(await doc.save());
}

/** Fits the picture on the line, allowed to rise above it as a pen would. */
async function drawSignature(
  doc: PDFDocument,
  page: PDFPage,
  png: Buffer,
  box: { x: number; y: number; width: number; height: number },
) {
  const image = await doc.embedPng(png).catch(() => null);
  if (!image) return;
  const room = { width: box.width, height: box.height + 12 };
  const scale = Math.min(room.width / image.width, room.height / image.height);
  page.drawImage(image, {
    x: box.x,
    y: box.y - 1,
    width: image.width * scale,
    height: image.height * scale,
  });
}

/** A note in the margin of a copy that is not final. */
function stamp(page: PDFPage, font: PDFFont, words: string) {
  page.drawText(printable(words), {
    x: 40,
    y: 12,
    size: 8,
    font,
    color: rgb(0.7, 0.1, 0.1),
  });
}
