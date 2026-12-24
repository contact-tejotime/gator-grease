import { money } from "@/lib/format";
import type { Line } from "@/lib/jobs";

type PriceTableProps = {
  lines: Line[];
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  totalLabel?: string;
};

/** Price lines with their sums, to read. */
export function PriceTable({
  lines,
  subtotalCents,
  taxCents,
  totalCents,
  totalLabel = "Total",
}: PriceTableProps) {
  return (
    <table className="table table--cards">
      <thead>
        <tr>
          <th scope="col">Item</th>
          <th scope="col">Qty</th>
          <th className="num" scope="col">
            Price
          </th>
          <th className="num" scope="col">
            Total
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          <tr key={line.id ?? index}>
            <td>{line.description}</td>
            <td data-label="Qty">{line.quantity}</td>
            <td className="num" data-label="Price">
              {money(line.unitPriceCents)}
            </td>
            <td className="num" data-label="Total">
              {money(line.quantity * line.unitPriceCents)}
            </td>
          </tr>
        ))}
      </tbody>
      <SumRows
        subtotalCents={subtotalCents}
        taxCents={taxCents}
        totalCents={totalCents}
        totalLabel={totalLabel}
      />
    </table>
  );
}

export function SumRows({
  subtotalCents,
  taxCents,
  totalCents,
  totalLabel,
  /** Empty cells before the sums. */
  span = 3,
}: Omit<PriceTableProps, "lines"> & { span?: number }) {
  return (
    <tfoot>
      <tr>
        <td colSpan={span}>Subtotal</td>
        <td className="num">{money(subtotalCents)}</td>
      </tr>
      <tr>
        <td colSpan={span}>Tax</td>
        <td className="num">{money(taxCents)}</td>
      </tr>
      <tr>
        <td colSpan={span}>{totalLabel}</td>
        <td className="num">{money(totalCents)}</td>
      </tr>
    </tfoot>
  );
}
