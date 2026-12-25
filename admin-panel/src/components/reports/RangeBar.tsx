import { Button, Segmented, SegmentedOption } from "@/components/ui";
import {
  PRESETS,
  type Preset,
  type Range,
  type ReportName,
} from "@/lib/reports";
import { routes } from "@/lib/routes";

type RangeBarProps = {
  report: ReportName;
  preset: Preset | null;
  range: Range;
};

/**
 * The days of the report, in one row above it: a preset, or any first and
 * last day. Both are plain links and a plain form, kept in the address.
 */
export function RangeBar({ report, preset, range }: RangeBarProps) {
  return (
    <div className="range-bar">
      <Segmented label="Days">
        {(Object.keys(PRESETS) as Preset[]).map((name) => (
          <SegmentedOption
            key={name}
            href={routes.report(report, { range: name })}
            active={preset === name}
          >
            {PRESETS[name]}
          </SegmentedOption>
        ))}
      </Segmented>
      {/* A new key draws the fields again with the days now shown. */}
      <form
        key={`${range.from}-${range.to}`}
        className="range-bar__form"
        action={routes.reports}
        aria-label="Any days"
      >
        {report !== "revenue" && (
          <input type="hidden" name="report" value={report} />
        )}
        <label>
          First day
          <input
            className="field"
            type="date"
            name="from"
            defaultValue={range.from ?? ""}
            min="2000-01-01"
            max="2099-12-31"
          />
        </label>
        <label>
          Last day
          <input
            className="field"
            type="date"
            name="to"
            defaultValue={range.to ?? ""}
            min="2000-01-01"
            max="2099-12-31"
          />
        </label>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
    </div>
  );
}
