import type { Request, Response } from "express";
import type { z } from "zod";
import type { AppContext } from "../context.ts";
import type { Role, Site } from "../lib/roles.ts";
import type { Limit } from "./limits.ts";
import type { UploadedFile, UploadRule } from "./upload.ts";

/**
 * Who may call a route. Every route must say so: the server does not start
 * when one does not.
 *
 *   public  no login: log in, reset a password
 *   link    no login, but the address holds a secret token
 *   roles   a login with one of these roles
 */
export type Access =
  | { kind: "public" }
  | { kind: "link" }
  | { kind: "roles"; roles: readonly Role[] };

export const access = {
  public: { kind: "public" },
  link: { kind: "link" },
  roles: (...roles: [Role, ...Role[]]) => ({ kind: "roles", roles }) as const,
} as const satisfies Record<
  string,
  Access | ((...roles: [Role, ...Role[]]) => Access)
>;

/** The person behind a request. company_id always comes from here. */
export type CurrentUser = {
  id: string;
  companyId: string;
  name: string;
  /** Only the roles that count on the site they are using. */
  roles: Role[];
  site: Site;
  sessionId: string;
  /** The customer whose records a portal login reads. Null for staff. */
  customerId: string | null;
  /**
   * Office staff looking at a customer's portal: they read what the customer
   * sees, and every change is refused.
   */
  readOnly: boolean;
};

type Schema = z.ZodType;
type Parsed<S> = S extends Schema ? z.output<S> : undefined;

export type RouteInput<A extends Access, P, Q, B> = {
  context: AppContext;
  /** Set when the route asks for a role, null on public and link routes. */
  user: A extends { kind: "roles" } ? CurrentUser : null;
  /** The site the request came through. Null when called without a site. */
  site: Site | null;
  params: Parsed<P>;
  query: Parsed<Q>;
  body: Parsed<B>;
  /** The uploaded file. Only on routes with an upload rule. */
  file: UploadedFile;
  request: Request;
  response: Response;
};

export type Route = {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** Below /api/v1, for example "/staff/:id". */
  path: string;
  access: Access;
  limits?: Limit[];
  params?: Schema;
  query?: Schema;
  body?: Schema;
  /** The body is one file, sent as it is. */
  upload?: UploadRule;
  /** Status of a normal answer. Without a returned value it is always 204. */
  status?: number;
  // Each route() call below checks its own handler against its schemas.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (input: any) => Promise<unknown>;
};

/** Defines one route. The handler gets checked, typed input. */
export function route<
  const A extends Access,
  P extends Schema | undefined = undefined,
  Q extends Schema | undefined = undefined,
  B extends Schema | undefined = undefined,
>(definition: {
  method: Route["method"];
  path: string;
  access: A;
  limits?: Limit[];
  params?: P;
  query?: Q;
  body?: B;
  upload?: UploadRule;
  status?: number;
  handler: (input: RouteInput<A, P, Q, B>) => Promise<unknown>;
}): Route {
  return definition;
}
