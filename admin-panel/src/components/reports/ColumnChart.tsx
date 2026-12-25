"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";

export type ChartColumn = {
  key: string;
  /** Under the column: "1 Dec". */
  axis: string;
  /** In the tooltip and the table: "Tue 1 Dec 2026". */
  full: string;
  value: number;
  /** The value as it reads: "$1,240". */
  valueText: string;
};

type ColumnChartProps = {
  /** What the columns show: "Revenue before tax, by day". */
  title: string;
  columns: ChartColumn[];
  /** Round values up the side, from 0, with their labels. */
  ticks: { value: number; label: string }[];
  /** Headings of the table view: ["Day", "Revenue"]. */
  heads: [string, string];
};

/**
 * The least room for the columns at each width the chart can have (see
 * the container queries in globals.css): wide, mid and narrow.
 */
const PLOT_WIDTHS = { wide: 640, mid: 360, narrow: 200 } as const;
/** Pixels a label takes for each letter at the axis size, and around it. */
const LETTER = 7;
const AROUND = 12;

/**
 * One series of columns over time, drawn with plain elements so it fits any
 * width. The highest column carries its value; the others show theirs on
 * hover and on keyboard focus, which the arrow keys move along. The same
 * figures are in the table below it.
 */
export function ColumnChart({
  title,
  columns,
  ticks,
  heads,
}: ColumnChartProps) {
  const [focused, setFocused] = useState(0);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const top = ticks.at(-1)?.value ?? 0;
  const count = columns.length;
  const highest = columns.reduce(
    (best, column, index) =>
      column.value > (columns[best]?.value ?? 0) ? index : best,
    0,
  );
  // Every so many columns, as many as fit at each width. The last one is
  // lined up with the end, so the one before it keeps more room.
  const longest = Math.max(0, ...columns.map((column) => column.axis.length));
  const strideAt = (width: number) =>
    Math.ceil(
      count / Math.max(1, Math.floor(width / (longest * LETTER + AROUND))),
    );
  const shown = (stride: number, index: number) =>
    stride <= 1 ||
    index === count - 1 ||
    (index % stride === 0 && count - 1 - index >= Math.ceil(stride * 1.5));
  const hidden = (index: number) =>
    (Object.keys(PLOT_WIDTHS) as (keyof typeof PLOT_WIDTHS)[])
      .filter((size) => !shown(strideAt(PLOT_WIDTHS[size]), index))
      .map((size) => `is-minor-${size}`)
      .join(" ");
  /** A value label near an edge lines up inward, so it is not cut off. */
  const edge = (index: number) => {
    const middle = (index + 0.5) / count;
    return middle < 0.12
      ? "chart__value--start"
      : middle > 0.88
        ? "chart__value--end"
        : null;
  };
  const height = (value: number) => (top > 0 ? (value / top) * 100 : 0);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? count - 1
          : focused + step;
    if (to === focused || to < 0 || to >= count) return;
    event.preventDefault();
    setFocused(to);
    slots.current[to]?.focus();
  }

  return (
    <figure className="chart">
      <div
        className="chart__plot"
        role="group"
        aria-label={`${title}. The arrow keys move between the columns.`}
      >
        {ticks.map((tick) => (
          <span
            key={tick.value}
            className={cx(
              "chart__grid",
              tick.value === 0 && "chart__grid--base",
            )}
            style={{ bottom: `${height(tick.value)}%` }}
            aria-hidden="true"
          >
            <span className="chart__tick">{tick.label}</span>
          </span>
        ))}
        <div className="chart__columns" onKeyDown={move}>
          {columns.map((column, index) => (
            <div
              key={column.key}
              ref={(element) => {
                slots.current[index] = element;
              }}
              className={cx(
                "chart__slot",
                index < count / 3
                  ? "chart__slot--start"
                  : index >= (count * 2) / 3
                    ? "chart__slot--end"
                    : null,
              )}
              tabIndex={index === focused ? 0 : -1}
              role="img"
              aria-label={`${column.full}: ${column.valueText}`}
              onFocus={() => setFocused(index)}
            >
              {column.value > 0 && (
                <span
                  className="chart__bar"
                  style={{ height: `${height(column.value)}%` }}
                />
              )}
              {index === highest && column.value > 0 && (
                <span
                  className={cx("chart__value", edge(index))}
                  style={{ bottom: `${height(column.value)}%` }}
                  aria-hidden="true"
                >
                  {column.valueText}
                </span>
              )}
              <span className="chart__tip" aria-hidden="true">
                <b>{column.valueText}</b>
                <span>{column.full}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="chart__axis" aria-hidden="true">
        {columns.map((column, index) => (
          <span
            key={column.key}
            className={cx(
              hidden(index),
              index === count - 1 && count > 1 && "is-last",
            )}
          >
            <i>{column.axis}</i>
          </span>
        ))}
      </div>
      <details className="chart__table">
        <summary>Show the figures as a table</summary>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{heads[0]}</th>
                <th scope="col" className="num">
                  {heads[1]}
                </th>
              </tr>
            </thead>
            <tbody>
              {columns.map((column) => (
                <tr key={column.key}>
                  <td>{column.full}</td>
                  <td className="num">{column.valueText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
