/** What MailCRM adds to Express's own types. */
declare global {
  namespace Express {
    interface Request {
      /** The signed-in office admin, or the owner of the API key. Set by mount.ts and api-keys.ts. */
      admin?: { id: string };
      /** Set on the API-key mount only: the key and its scopes. */
      mailcrmApiKey?: { id: string; scopes: string[] };
    }
  }
}

declare module "express-serve-static-core" {
  /** The names MailCRM's routes use in their addresses. Each one is checked by `validate({ params })`. */
  interface ParamsDictionary {
    id: string;
    batchId: string;
    featureId: string;
    jobId: string;
    leadId: string;
    name: string;
    stepId: string;
    token: string;
    variantId: string;
  }
}

export {};
