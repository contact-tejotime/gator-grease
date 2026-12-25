import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import { isUniqueViolation, type Executor } from "../../db/client.ts";
import {
  forms,
  jobTemplateLines,
  jobTemplates,
  priceListItems,
} from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { badRequest, conflict, notFound } from "../../lib/errors.ts";
import { loadCompany } from "../company/company.ts";
import {
  requireLocation,
  totalCapacity,
  trapsOf,
} from "../customers/service.ts";
import {
  estimateProfit,
  startingLines,
  totalsOf,
  type JobCategory,
  type JobTemplate,
  type PriceItem,
} from "./rules.ts";

/* ---------- Price list ---------- */

export type PriceInput = Pick<
  PriceItem,
  | "code"
  | "description"
  | "unitPriceCents"
  | "capacityFrom"
  | "capacityTo"
  | "appliesTo"
>;

export function listPrices(
  executor: Executor,
  companyId: string,
): Promise<PriceItem[]> {
  return executor
    .select()
    .from(priceListItems)
    .where(
      and(
        eq(priceListItems.companyId, companyId),
        isNull(priceListItems.archivedAt),
      ),
    )
    .orderBy(asc(priceListItems.position), asc(priceListItems.createdAt));
}

/** Two cleaning prices for one trap size would make the price a guess. */
async function checkPrice(
  executor: Executor,
  companyId: string,
  input: PriceInput,
  exceptId?: string,
): Promise<void> {
  const { capacityFrom, capacityTo } = input;
  if ((capacityFrom === null) !== (capacityTo === null)) {
    throw badRequest("Check the marked fields.", {
      [capacityFrom === null ? "capacityFrom" : "capacityTo"]:
        "Enter both sizes, or neither.",
    });
  }
  if (capacityFrom === null || capacityTo === null) return;
  if (capacityFrom > capacityTo) {
    throw badRequest("Check the marked fields.", {
      capacityTo: "This is below the first size.",
    });
  }
  const other = (await listPrices(executor, companyId)).find(
    (item) =>
      item.id !== exceptId &&
      item.capacityFrom !== null &&
      item.capacityTo !== null &&
      item.capacityFrom <= capacityTo &&
      item.capacityTo >= capacityFrom,
  );
  if (other) {
    throw badRequest("Check the marked fields.", {
      capacityFrom: `Price ${other.code} already covers some of these sizes.`,
    });
  }
}

const codeTaken = (error: unknown) => {
  if (isUniqueViolation(error, "price_list_items_code_key")) {
    const message = "This code is already in the price list.";
    throw conflict(message, { code: message });
  }
  throw error;
};

export async function createPrice(
  { db, now }: AppContext,
  user: CurrentUser,
  input: PriceInput,
): Promise<PriceItem | undefined> {
  await checkPrice(db, user.companyId, input);
  const last = (await listPrices(db, user.companyId)).at(-1);
  const [item] = await db
    .insert(priceListItems)
    .values({
      ...input,
      companyId: user.companyId,
      position: (last?.position ?? 0) + 1,
      createdAt: now(),
    })
    .returning()
    .catch(codeTaken);
  return item;
}

export async function updatePrice(
  { db }: AppContext,
  user: CurrentUser,
  id: string,
  changes: Partial<PriceInput>,
): Promise<PriceItem | undefined> {
  const before = (await listPrices(db, user.companyId)).find(
    (item) => item.id === id,
  );
  if (!before) throw notFound("This price does not exist.");
  await checkPrice(db, user.companyId, { ...before, ...changes }, id);
  const [item] = await db
    .update(priceListItems)
    .set(changes)
    .where(eq(priceListItems.id, id))
    .returning()
    .catch(codeTaken);
  return item;
}

/** Jobs keep their own copy of a price, so an old job does not change. */
export async function removePrice(
  { db, now }: AppContext,
  user: CurrentUser,
  id: string,
): Promise<void> {
  const used = await db
    .select({ name: jobTemplates.name })
    .from(jobTemplateLines)
    .innerJoin(jobTemplates, eq(jobTemplates.id, jobTemplateLines.templateId))
    .where(
      and(
        eq(jobTemplateLines.priceItemId, id),
        eq(jobTemplateLines.companyId, user.companyId),
        isNull(jobTemplates.archivedAt),
      ),
    );
  if (used[0]) {
    throw conflict(
      `The job template "${used[0].name}" uses this price. Change the template first.`,
    );
  }
  const removed = await db
    .update(priceListItems)
    .set({ archivedAt: now() })
    .where(
      and(
        eq(priceListItems.id, id),
        eq(priceListItems.companyId, user.companyId),
        isNull(priceListItems.archivedAt),
      ),
    )
    .returning({ id: priceListItems.id });
  if (removed.length === 0) throw notFound("This price does not exist.");
}

/* ---------- Job templates ---------- */

export type TemplateLine = { priceItemId: string; quantity: number };
export type FullTemplate = JobTemplate & { lines: TemplateLine[] };
export type TemplateInput = Pick<
  JobTemplate,
  | "name"
  | "description"
  | "instructions"
  | "category"
  | "addsCleaningPrice"
  | "createsManifest"
  | "durationMinutes"
> & { formId?: string | null; lines: TemplateLine[] };

export async function listTemplates(
  executor: Executor,
  companyId: string,
  options: { archived?: boolean } = {},
): Promise<FullTemplate[]> {
  const templates = await executor
    .select()
    .from(jobTemplates)
    .where(
      and(
        eq(jobTemplates.companyId, companyId),
        options.archived ? undefined : isNull(jobTemplates.archivedAt),
      ),
    )
    .orderBy(asc(jobTemplates.createdAt));
  if (templates.length === 0) return [];
  const lines = await executor
    .select()
    .from(jobTemplateLines)
    .where(
      inArray(
        jobTemplateLines.templateId,
        templates.map((item) => item.id),
      ),
    )
    .orderBy(asc(jobTemplateLines.position));
  return templates.map((template) => ({
    ...template,
    lines: lines
      .filter((line) => line.templateId === template.id)
      .map(({ priceItemId, quantity }) => ({ priceItemId, quantity })),
  }));
}

export async function requireTemplate(
  executor: Executor,
  companyId: string,
  id: string,
): Promise<FullTemplate> {
  const template = (
    await listTemplates(executor, companyId, { archived: true })
  ).find((item) => item.id === id);
  if (!template) {
    throw badRequest("Check the marked fields.", {
      templateId: "This job template does not exist.",
    });
  }
  return template;
}

export async function saveTemplate(
  { db, now }: AppContext,
  user: CurrentUser,
  id: string | null,
  input: Partial<TemplateInput> & { archived?: boolean },
): Promise<FullTemplate> {
  const { companyId } = user;
  const { lines, archived, ...details } = input;
  return db.transaction(async (tx) => {
    if (details.formId) {
      const [form] = await tx
        .select({ id: forms.id })
        .from(forms)
        .where(
          and(
            eq(forms.companyId, companyId),
            eq(forms.id, details.formId),
            isNull(forms.archivedAt),
          ),
        );
      if (!form) {
        throw badRequest("Check the marked fields.", {
          formId: "This form does not exist.",
        });
      }
    }
    if (lines) {
      const known = new Set(
        (await listPrices(tx, companyId)).map((item) => item.id),
      );
      if (lines.some((line) => !known.has(line.priceItemId))) {
        throw badRequest("Check the marked fields.", {
          lines: "Choose prices from the price list.",
        });
      }
    }
    let templateId = id;
    if (templateId) {
      const before = (
        await listTemplates(tx, companyId, { archived: true })
      ).find((item) => item.id === templateId);
      if (!before) throw notFound("This job template does not exist.");
      if (
        archived &&
        (await listTemplates(tx, companyId)).every(
          (item) => item.id === templateId,
        )
      ) {
        throw conflict("Keep at least one job template.");
      }
      await tx
        .update(jobTemplates)
        .set({
          ...details,
          name: details.name ?? before.name,
          ...(archived === undefined
            ? {}
            : { archivedAt: archived ? now() : null }),
        })
        .where(eq(jobTemplates.id, templateId));
    } else {
      const [created] = await tx
        .insert(jobTemplates)
        .values({
          ...(details as Omit<TemplateInput, "lines">),
          companyId,
          createdAt: now(),
        })
        .returning({ id: jobTemplates.id });
      if (!created) throw new Error("The template was not saved.");
      templateId = created.id;
    }
    if (lines) {
      await tx
        .delete(jobTemplateLines)
        .where(eq(jobTemplateLines.templateId, templateId));
      if (lines.length > 0) {
        await tx.insert(jobTemplateLines).values(
          lines.map((line, position) => ({
            ...line,
            companyId,
            templateId,
            position,
          })),
        );
      }
    }
    return requireTemplate(tx, companyId, templateId);
  });
}

/* ---------- What a visit would cost ---------- */

/** Price lines, total and profit for a location, before there is a job. */
export async function estimateVisit(
  { db }: AppContext,
  companyId: string,
  input: { locationId: string; templateId: string; category: JobCategory },
) {
  const [company, location, template, prices, traps] = await Promise.all([
    loadCompany(db, companyId),
    requireLocation(db, companyId, input.locationId),
    requireTemplate(db, companyId, input.templateId),
    listPrices(db, companyId),
    trapsOf(db, [input.locationId]),
  ]);
  const capacity = totalCapacity(traps);
  const lines = startingLines({
    prices,
    template,
    templateLines: template.lines,
    capacity,
    category: input.category,
  });
  const totals = totalsOf(lines, company.taxRateBasisPoints);
  return {
    locationId: location.id,
    capacityGallons: capacity,
    lines,
    ...totals,
    profit: estimateProfit(
      {
        revenueCents: totals.subtotalCents,
        laborMinutes: template.durationMinutes,
        gallons: capacity,
      },
      company,
    ),
  };
}
