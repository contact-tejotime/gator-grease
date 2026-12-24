import type { Express, NextFunction, Request, Response } from "express";
import type { AppContext } from "../context.ts";
import { forbidden, unauthorized } from "../lib/errors.ts";
import { findSessionUser } from "../modules/auth/sessions.ts";
import { limitHandler } from "./limits.ts";
import type { CurrentUser, Route } from "./route.ts";
import { readSessionToken, siteOf } from "./session-cookie.ts";
import { readUpload } from "./upload.ts";
import { parseInput, parseParams } from "./validation.ts";

/** Stops the server from starting with a route that forgot its access rule. */
function assertAccessDeclared(route: Route): void {
  const rule = route.access as Route["access"] | undefined;
  const ok =
    rule?.kind === "public" ||
    rule?.kind === "link" ||
    (rule?.kind === "roles" && rule.roles.length > 0);
  if (!ok) {
    throw new Error(
      `${route.method.toUpperCase()} ${route.path} does not say who may call it.`,
    );
  }
}

async function requireUser(
  context: AppContext,
  route: Route,
  request: Request,
  response: Response,
): Promise<CurrentUser | null> {
  if (route.access.kind !== "roles") return null;

  const site = siteOf(request);
  const token = site && readSessionToken(request, site);
  if (!site || !token) throw unauthorized();

  const user = await findSessionUser(context, site, token);
  if (!user) throw unauthorized();

  response.locals.userId = user.id;
  if (!route.access.roles.some((role) => user.roles.includes(role))) {
    throw forbidden();
  }
  return user;
}

/**
 * Adds the routes to the app. This is the only place that does, so the order
 * is the same everywhere: limits, login and role, input, then the handler.
 */
export function mountRoutes(
  app: Express,
  context: AppContext,
  prefix: string,
  routes: readonly Route[],
): void {
  const seen = new Set<string>();

  for (const route of routes) {
    assertAccessDeclared(route);
    const name = `${route.method} ${route.path}`;
    if (seen.has(name)) throw new Error(`${name} is defined twice.`);
    seen.add(name);

    app[route.method](
      prefix + route.path,
      (_request: Request, response: Response, next: NextFunction) => {
        // The pattern, never the address: links hold secret tokens.
        response.locals.route = prefix + route.path;
        next();
      },
      ...(route.limits ?? []).map(limitHandler),
      async (request: Request, response: Response) => {
        const user = await requireUser(context, route, request, response);
        const result = await route.handler({
          context,
          user,
          site: siteOf(request),
          params: route.params && parseParams(route.params, request.params),
          query: route.query && parseInput(route.query, request.query),
          body: route.body && parseInput(route.body, request.body ?? {}),
          file:
            route.upload && (await readUpload(request, response, route.upload)),
          request,
          response,
        });
        // A handler that streams a file has already answered.
        if (response.headersSent) return;
        if (result === undefined) response.status(204).end();
        else response.status(route.status ?? 200).json(result);
      },
    );
  }
}
