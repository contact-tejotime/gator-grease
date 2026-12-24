import type { TestProject } from "vitest/node";
import { resetTestDatabase } from "./reset-database.ts";

/** Starts every test run with an empty, freshly migrated database. */
export default async function setup(project: TestProject): Promise<void> {
  await resetTestDatabase(project.config.env.DATABASE_URL);
}
