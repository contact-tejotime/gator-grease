/**
 * MailCRM's activity chart: one color per measure, always in this order. Unique opens and clicks
 * share their measure's color with a dashed line. The four pass the checks for color blindness and
 * contrast on white, so do not swap one by eye. Text uses the site's text colors, never these.
 */
export const MC_SERIES = {
  sent: "#1f8a62",
  opens: "#e8590c",
  clicks: "#3b82f6",
  replies: "#b4238a",
} as const;
export const GRID_INK = "#e7ece8"; // --color-divider
export const AXIS_INK = "#56635c"; // --color-ink-muted
export const CHART_HEIGHT = 260;

export const TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 12,
  border: "1px solid #dde3de", // --color-border
  boxShadow: "0 8px 24px rgb(14 42 32 / 14%)",
  padding: "8px 10px",
} as const;
