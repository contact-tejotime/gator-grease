import type {
  jobTemplates,
  jobCategory,
  priceListItems,
} from "../../db/schema/index.ts";

/* Prices, totals and profit, as small functions without a database. */

export type PriceItem = typeof priceListItems.$inferSelect;
export type JobTemplate = typeof jobTemplates.$inferSelect;
export type JobCategory = (typeof jobCategory.enumValues)[number];

export type Line = {
  priceItemId: string | null;
  description: string;
  quantity: number;
  unitPriceCents: number;
};

/**
 * The cleaning price for a location, picked by the size of all its traps.
 * Two 50 gallon traps are 100 gallons: the "51 to 100" price, $220.00.
 */
export const priceForCapacity = <
  T extends Pick<PriceItem, "capacityFrom" | "capacityTo">,
>(
  prices: readonly T[],
  capacity: number,
): T | undefined =>
  prices.find(
    ({ capacityFrom, capacityTo }) =>
      capacityFrom !== null &&
      capacityTo !== null &&
      capacity >= capacityFrom &&
      capacity <= capacityTo,
  );

const toLine = (
  item: PriceItem,
  quantity = 1,
  description = item.description,
): Line => ({
  priceItemId: item.id,
  description,
  quantity,
  unitPriceCents: item.unitPriceCents,
});

/** After hours and emergency jobs add the "Extra" line of the price list. */
export const extraLines = (
  prices: readonly PriceItem[],
  category: JobCategory,
): Line[] =>
  prices
    .filter((item) => item.appliesTo.includes(category))
    .map((item) => toLine(item));

/** Without a price for this size the office types one: the line says $0.00. */
function cleaningLine(prices: readonly PriceItem[], capacity: number): Line {
  const price = priceForCapacity(prices, capacity);
  if (price) return toLine(price, 1, `Trap cleaning, ${price.description}`);
  return {
    priceItemId: null,
    description:
      capacity > 0
        ? `Trap cleaning, ${capacity.toLocaleString("en-US")} gallons`
        : "Trap cleaning",
    quantity: 1,
    unitPriceCents: 0,
  };
}

/** The lines a new job starts with. */
export function startingLines(input: {
  prices: readonly PriceItem[];
  template: Pick<JobTemplate, "addsCleaningPrice">;
  templateLines: readonly { priceItemId: string; quantity: number }[];
  capacity: number;
  category: JobCategory;
}): Line[] {
  const { prices, template, templateLines, capacity, category } = input;
  return [
    ...(template.addsCleaningPrice ? [cleaningLine(prices, capacity)] : []),
    ...templateLines.flatMap(({ priceItemId, quantity }) => {
      const item = prices.find((price) => price.id === priceItemId);
      return item ? [toLine(item, quantity)] : [];
    }),
    ...extraLines(prices, category),
  ];
}

/** Another category: the old extra charge goes, the new one comes. */
export function withCategory(
  lines: readonly Line[],
  prices: readonly PriceItem[],
  category: JobCategory,
): Line[] {
  const extras = new Set(
    prices.filter((item) => item.appliesTo.length > 0).map((item) => item.id),
  );
  return [
    ...lines.filter(
      (line) => !line.priceItemId || !extras.has(line.priceItemId),
    ),
    ...extraLines(prices, category),
  ];
}

export type Totals = {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
};

export function totalsOf(
  lines: readonly Pick<Line, "quantity" | "unitPriceCents">[],
  taxRateBasisPoints: number,
): Totals {
  const subtotalCents = lines.reduce(
    (sum, line) => sum + line.quantity * line.unitPriceCents,
    0,
  );
  const taxCents = Math.max(
    0,
    Math.round((subtotalCents * taxRateBasisPoints) / 10_000),
  );
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export type CostRates = {
  laborCentsPerHour: number;
  fuelCentsPerJob: number;
  /** $0.18 per gallon is 1800. */
  disposalCentsPer100Gallons: number;
};

export type Profit = {
  revenueCents: number;
  laborMinutes: number;
  laborCents: number;
  fuelCents: number;
  gallons: number;
  disposalCents: number;
  profitCents: number;
  marginPercent: number;
};

/**
 * Profit of a job, without the tax, which is not the company's money. Job 17:
 * $170.00, 1 hour at $28.00, $9.00 fuel and 96 gallons at $0.18 leaves
 * $115.72, 68%.
 */
export function estimateProfit(
  job: { revenueCents: number; laborMinutes: number; gallons: number },
  rates: CostRates,
): Profit {
  const laborCents = Math.round(
    (job.laborMinutes / 60) * rates.laborCentsPerHour,
  );
  const fuelCents = rates.fuelCentsPerJob;
  const disposalCents = Math.round(
    (job.gallons * rates.disposalCentsPer100Gallons) / 100,
  );
  const profitCents = job.revenueCents - laborCents - fuelCents - disposalCents;
  return {
    ...job,
    laborCents,
    fuelCents,
    disposalCents,
    profitCents,
    marginPercent:
      job.revenueCents > 0
        ? Math.round((profitCents / job.revenueCents) * 100)
        : 0,
  };
}
