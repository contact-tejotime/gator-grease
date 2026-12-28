import express, { type Express } from "express";

const COMPANY_ID = "00000000-0000-4000-8000-0000000000c1";
export const ADMIN_ID = "00000000-0000-4000-8000-000000000001";

/**
 * MailCRM's panel addresses behind their real gate, with a stand-in for the login: a request with
 * an `authorization` header is signed in, and `isAdmin` says whether that person is an office
 * admin. Everything is imported here, on each call, because the tests reset modules between runs.
 */
export async function panelApp(
  isAdmin: () => boolean = () => true,
): Promise<Express> {
  const { mailcrmRouter } = await import("../../src/modules/mailcrm/index.ts");
  const { requireOfficeAdmin } =
    await import("../../src/modules/mailcrm/mount.ts");
  const { setMailcrmCompany } =
    await import("../../src/modules/mailcrm/platform/company.ts");
  const { errorHandler } =
    await import("../../src/modules/mailcrm/platform/error-handler.ts");
  setMailcrmCompany({ id: COMPANY_ID, timeZone: "America/New_York" });
  const gate = requireOfficeAdmin((request) => {
    if (!request.get("authorization")) return Promise.resolve(null);
    return Promise.resolve(
      isAdmin() ? { id: ADMIN_ID, companyId: COMPANY_ID } : "not-admin",
    );
  });
  const app = express();
  app.use("/api/v1/mailcrm", gate, express.json(), mailcrmRouter, errorHandler);
  return app;
}
