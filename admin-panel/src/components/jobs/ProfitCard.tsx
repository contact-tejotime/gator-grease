import { Pill } from "@/components/ui";
import { money, number } from "@/lib/format";
import { durationLabel, type Profit } from "@/lib/jobs";

/** What is left of a job after labor, fuel and disposal. */
export function ProfitCard({ profit }: { profit: Profit }) {
  const good = profit.marginPercent >= 50;
  const rows: [string, number][] = [
    [`Labor, ${durationLabel(profit.laborMinutes)}`, profit.laborCents],
    ["Fuel", profit.fuelCents],
    [`Disposal, ${number(profit.gallons)} gallons`, profit.disposalCents],
  ];
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Job profit, estimate</h2>
        <Pill tone={good ? "green" : "amber"}>{profit.marginPercent}%</Pill>
      </div>
      <div className="spread">
        <span>Price before tax</span>
        <b>{money(profit.revenueCents)}</b>
      </div>
      {rows.map(([label, cents]) => (
        <div className="spread" key={label}>
          <span className="muted">{label}</span>
          <span>{money(-cents)}</span>
        </div>
      ))}
      <div className="spread rule-top">
        <b>Gross profit</b>
        <b>{money(profit.profitCents)}</b>
      </div>
      <p className="muted">Owner and office only.</p>
    </div>
  );
}
