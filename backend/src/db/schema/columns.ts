import { timestamp, uuid } from "drizzle-orm/pg-core";

/** Moments are stored in UTC. Pages show them in the company's time zone. */
export const moment = (name: string) => timestamp(name, { withTimezone: true });

/** Columns every table starts with. company_id is added per table. */
export const identity = () => ({
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: moment("created_at").notNull().defaultNow(),
});
