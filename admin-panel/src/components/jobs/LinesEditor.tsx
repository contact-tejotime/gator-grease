"use client";

import { useState } from "react";
import { Button, Icon, Notice } from "@/components/ui";
import { money } from "@/lib/format";
import type { Line, PriceItem } from "@/lib/jobs";

type Row = {
  key: number;
  /** Kept as it came: the job of an invoice line. */
  jobId?: string | null;
  priceItemId: string | null;
  description: string;
  quantity: string;
  price: string;
};

const toText = (cents: number) =>
  cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2);

/** "1,170.50" or "-50" in cents. Null when it is not an amount. */
function toCents(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

let nextKey = 0;
const toRow = (line: Line): Row => ({
  key: nextKey++,
  ...(line.jobId !== undefined && { jobId: line.jobId }),
  priceItemId: line.priceItemId,
  description: line.description,
  quantity: String(line.quantity),
  price: toText(line.unitPriceCents),
});

/** The line of a row, or null while something in it is not right. */
function toLine(row: Row): Line | null {
  const unitPriceCents = toCents(row.price);
  const quantity = Number(row.quantity);
  if (
    unitPriceCents === null ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    !row.description.trim()
  ) {
    return null;
  }
  const { priceItemId, description } = row;
  return {
    ...(row.jobId !== undefined && { jobId: row.jobId }),
    priceItemId,
    description,
    quantity,
    unitPriceCents,
  };
}

type LinesEditorProps = {
  lines: Line[];
  prices: PriceItem[];
  /** Gets every complete set of lines, after a box is left. */
  onChange: (lines: Line[]) => void;
};

/**
 * Price lines to change: from the price list, a discount, or typed. Give it a
 * new key to start again from other lines.
 */
export function LinesEditor({ lines, prices, onChange }: LinesEditorProps) {
  const [rows, setRows] = useState(() => lines.map(toRow));
  const [touched, setTouched] = useState(false);

  function report(next: Row[]) {
    const done = next.map(toLine);
    if (done.every((line) => line !== null)) onChange(done);
  }
  function edit(key: number, changes: Partial<Row>) {
    setRows(
      rows.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );
  }
  function replace(next: Row[]) {
    setRows(next);
    report(next);
  }
  function add(value: string) {
    const item = prices.find((price) => price.id === value);
    if (item) {
      replace([
        ...rows,
        toRow({
          priceItemId: item.id,
          description:
            item.capacityFrom === null
              ? item.description
              : `Trap cleaning, ${item.description}`,
          quantity: 1,
          unitPriceCents: item.unitPriceCents,
        }),
      ]);
    } else {
      setRows([
        ...rows,
        {
          key: nextKey++,
          priceItemId: null,
          description: "",
          quantity: "1",
          price: "",
        },
      ]);
    }
  }
  const wrong = rows.some((row) => toLine(row) === null);

  return (
    <div className="stack">
      {rows.length > 0 && (
        <table className="table table--cards lines">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" style={{ width: "13%" }}>
                Qty
              </th>
              <th className="num" scope="col" style={{ width: "18%" }}>
                Price
              </th>
              <th className="num" scope="col" style={{ width: "15%" }}>
                Total
              </th>
              <th scope="col" style={{ width: "12%" }}>
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody
            onBlur={() => {
              setTouched(true);
              report(rows);
            }}
          >
            {rows.map((row, index) => {
              const line = toLine(row);
              const where = `line ${index + 1}`;
              return (
                <tr key={row.key}>
                  <td>
                    <input
                      className="field"
                      aria-label={`Item, ${where}`}
                      aria-invalid={touched && !row.description.trim()}
                      value={row.description}
                      placeholder="What the customer reads"
                      onChange={(event) =>
                        edit(row.key, { description: event.target.value })
                      }
                    />
                  </td>
                  <td data-label="Qty">
                    <input
                      className="field lines__qty"
                      aria-label={`Quantity, ${where}`}
                      inputMode="numeric"
                      value={row.quantity}
                      onChange={(event) =>
                        edit(row.key, { quantity: event.target.value })
                      }
                    />
                  </td>
                  <td className="num" data-label="Price">
                    <input
                      className="field"
                      aria-label={`Price in dollars, ${where}`}
                      aria-invalid={touched && toCents(row.price) === null}
                      inputMode="decimal"
                      value={row.price}
                      placeholder="0.00"
                      onChange={(event) =>
                        edit(row.key, { price: event.target.value })
                      }
                    />
                  </td>
                  <td className="num" data-label="Total">
                    {line ? money(line.quantity * line.unitPriceCents) : "?"}
                  </td>
                  <td>
                    <Button
                      variant="quiet"
                      aria-label={`Remove ${where}`}
                      onClick={() =>
                        replace(rows.filter((other) => other.key !== row.key))
                      }
                    >
                      Remove
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {touched && wrong && (
        <Notice tone="error">
          Every line needs a text, a whole quantity and a price like 170 or
          170.50.
        </Notice>
      )}
      <label className="btn btn--secondary select-button">
        <Icon name="plus" /> Add item from price list
        <select
          aria-label="Add item from price list"
          value=""
          onChange={(event) => add(event.target.value)}
        >
          <option value="" disabled>
            Choose an item
          </option>
          {prices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.description}, {money(item.unitPriceCents)}
            </option>
          ))}
          <option value="other">Something else, typed by hand</option>
        </select>
      </label>
    </div>
  );
}
