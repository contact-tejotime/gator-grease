import PDFDocument from "pdfkit";
import type { AppContext } from "../context.ts";
import { moneyLabel } from "../lib/money.ts";
import type { Company } from "../modules/company/company.ts";
import { readStored } from "../modules/files/stored.ts";
import type { Totals } from "../modules/pricing/rules.ts";
import { printable } from "./text.ts";

/* The branded layout that quotes, invoices and service reports share. */

const COLOR = {
  ink: "#14201b",
  muted: "#56635c",
  brand: "#17694a",
  dark: "#0e2a20",
  line: "#dde3de",
  panel: "#f3f7f4",
};
const MARGIN = 48;

export async function loadLogo(
  context: Pick<AppContext, "db" | "storage">,
  company: Company,
): Promise<Buffer | null> {
  if (!company.logoFileId) return null;
  // A document without its logo is better than no document.
  return readStored(context, company.logoFileId).then(
    (file) => file?.data ?? null,
    () => null,
  );
}

const joined = (parts: (string | null | undefined)[], by = ", ") =>
  parts.filter(Boolean).join(by);

export class Paper {
  readonly doc: PDFKit.PDFDocument;
  readonly width: number;
  readonly company: Company;
  private readonly done: Promise<Buffer>;

  constructor(company: Company, logo: Buffer | null, title: string) {
    this.company = company;
    this.doc = new PDFDocument({
      size: "LETTER",
      margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 64 },
      bufferPages: true,
      info: { Title: printable(title), Author: printable(company.name) },
    });
    this.width = this.doc.page.width - 2 * MARGIN;
    this.done = new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      this.doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      this.doc.on("end", () => resolve(Buffer.concat(chunks)));
      this.doc.on("error", reject);
    });
    this.letterhead(logo);
  }

  private letterhead(logo: Buffer | null) {
    const { doc, company, width } = this;
    let left = MARGIN;
    if (logo) {
      try {
        doc.image(logo, MARGIN, MARGIN, { fit: [64, 48] });
        left += 76;
      } catch {
        // Not a picture the PDF can hold: go on without it.
      }
    }
    doc
      .font("Helvetica-Bold")
      .fontSize(17)
      .fillColor(COLOR.dark)
      .text(printable(company.name), left, MARGIN, { width: width / 2 });
    doc.font("Helvetica").fontSize(8.5).fillColor(COLOR.muted);
    doc.text(
      printable(
        joined(
          [
            company.address,
            joined([company.city, joined([company.state, company.zip], " ")]),
            joined([company.phone, company.email]),
            joined([
              company.website,
              company.licenseNumber &&
                `Hauler license ${company.licenseNumber}`,
            ]),
          ],
          "\n",
        ),
      ),
      MARGIN + width / 2,
      MARGIN,
      { width: width / 2, align: "right" },
    );
    const bottom = Math.max(doc.y, MARGIN + 48) + 12;
    doc
      .moveTo(MARGIN, bottom)
      .lineTo(MARGIN + width, bottom)
      .lineWidth(2)
      .strokeColor(COLOR.brand)
      .stroke();
    doc.x = MARGIN;
    doc.y = bottom + 18;
  }

  /** Starts a new page when less than this is left. */
  room(height: number) {
    const { doc } = this;
    if (doc.y + height > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
    }
  }

  title(text: string, detail?: string) {
    const { doc, width } = this;
    doc
      .font("Helvetica-Bold")
      .fontSize(20)
      .fillColor(COLOR.ink)
      .text(printable(text), MARGIN, doc.y, { width });
    if (detail) this.muted(detail);
    doc.moveDown(0.8);
  }

  heading(text: string) {
    this.room(60);
    this.doc
      .moveDown(0.6)
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor(COLOR.brand)
      .text(printable(text), MARGIN, this.doc.y, { width: this.width })
      .moveDown(0.3);
  }

  text(text: string) {
    this.room(28);
    this.doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(COLOR.ink)
      .text(printable(text), MARGIN, this.doc.y, {
        width: this.width,
        lineGap: 2,
      });
  }

  muted(text: string) {
    this.doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(COLOR.muted)
      .text(printable(text), MARGIN, this.doc.y, {
        width: this.width,
        lineGap: 1.5,
      });
  }

  /** Two or more columns of a label with text under it. */
  facts(
    items: [label: string, value: string | null | undefined][],
    columns = 2,
  ) {
    const { doc, width } = this;
    const filled = items.filter(([, value]) => value);
    const cell = width / columns;
    for (let start = 0; start < filled.length; start += columns) {
      const row = filled.slice(start, start + columns);
      this.room(34);
      const top = doc.y;
      let bottom = top;
      row.forEach(([label, value], index) => {
        const left = MARGIN + index * cell;
        doc
          .font("Helvetica-Bold")
          .fontSize(8)
          .fillColor(COLOR.muted)
          .text(printable(label.toUpperCase()), left, top, {
            width: cell - 12,
          });
        doc
          .font("Helvetica")
          .fontSize(10)
          .fillColor(COLOR.ink)
          .text(printable(value ?? ""), left, doc.y + 1, { width: cell - 12 });
        bottom = Math.max(bottom, doc.y);
      });
      doc.x = MARGIN;
      doc.y = bottom + 8;
    }
  }

  /** Lines with quantity, price and total, and the sums below them. */
  priceTable(
    lines: { description: string; quantity: number; unitPriceCents: number }[],
    totals: Totals,
    totalLabel: string,
    more: [label: string, cents: number][] = [],
  ) {
    const { doc, width } = this;
    const columns = [
      { left: MARGIN, width: width * 0.52, align: "left" },
      { left: MARGIN + width * 0.52, width: width * 0.1, align: "right" },
      { left: MARGIN + width * 0.62, width: width * 0.19, align: "right" },
      { left: MARGIN + width * 0.81, width: width * 0.19, align: "right" },
    ] as const;
    const row = (
      cells: string[],
      font: "Helvetica" | "Helvetica-Bold",
      fill?: string,
    ) => {
      doc.font(font).fontSize(10);
      const height =
        Math.max(
          ...cells.map((text, index) =>
            doc.heightOfString(printable(text), {
              width: (columns[index]?.width ?? 0) - 16,
            }),
          ),
        ) + 12;
      this.room(height);
      const top = doc.y;
      if (fill) doc.rect(MARGIN, top, width, height).fill(fill);
      doc.fillColor(COLOR.ink);
      cells.forEach((text, index) => {
        const column = columns[index];
        if (!column) return;
        doc.text(printable(text), column.left + 8, top + 6, {
          width: column.width - 16,
          align: column.align,
        });
      });
      doc
        .moveTo(MARGIN, top + height)
        .lineTo(MARGIN + width, top + height)
        .lineWidth(0.6)
        .strokeColor(COLOR.line)
        .stroke();
      doc.x = MARGIN;
      doc.y = top + height;
    };
    doc.moveDown(0.4);
    row(["Item", "Qty", "Price", "Total"], "Helvetica-Bold", COLOR.panel);
    for (const line of lines) {
      row(
        [
          line.description,
          String(line.quantity),
          moneyLabel(line.unitPriceCents),
          moneyLabel(line.quantity * line.unitPriceCents),
        ],
        "Helvetica",
      );
    }
    row(["Subtotal", "", "", moneyLabel(totals.subtotalCents)], "Helvetica");
    row(["Tax", "", "", moneyLabel(totals.taxCents)], "Helvetica");
    row(
      [totalLabel, "", "", moneyLabel(totals.totalCents)],
      "Helvetica-Bold",
      COLOR.panel,
    );
    for (const [label, value] of more) {
      row([label, "", "", moneyLabel(value)], "Helvetica-Bold");
    }
    doc.moveDown(0.8);
  }

  /** Pictures side by side, each with a line of text under it. */
  pictures(items: { data: Buffer; caption: string }[], perRow = 3) {
    const { doc, width } = this;
    const gap = 12;
    const cell = (width - gap * (perRow - 1)) / perRow;
    const height = cell * 0.75;
    for (let start = 0; start < items.length; start += perRow) {
      this.room(height + 34);
      const top = doc.y;
      items.slice(start, start + perRow).forEach((item, index) => {
        const left = MARGIN + index * (cell + gap);
        try {
          doc.image(item.data, left, top, {
            fit: [cell, height],
            align: "center",
            valign: "center",
          });
        } catch {
          doc.rect(left, top, cell, height).strokeColor(COLOR.line).stroke();
        }
        doc
          .font("Helvetica")
          .fontSize(8)
          .fillColor(COLOR.muted)
          .text(printable(item.caption), left, top + height + 4, {
            width: cell,
            height: 20,
            ellipsis: true,
          });
      });
      doc.x = MARGIN;
      doc.y = top + height + 30;
    }
  }

  /** Page numbers, then the finished file. */
  finish(footer: string): Promise<Buffer> {
    const { doc, width } = this;
    const { start, count } = doc.bufferedPageRange();
    for (let page = start; page < start + count; page++) {
      doc.switchToPage(page);
      // Below the margin: without this the text would start a new page.
      doc.page.margins.bottom = 0;
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(COLOR.muted)
        .text(
          printable(`${footer}   Page ${page - start + 1} of ${count}`),
          MARGIN,
          doc.page.height - 40,
          { width, align: "center", lineBreak: false },
        );
    }
    doc.end();
    return this.done;
  }
}
