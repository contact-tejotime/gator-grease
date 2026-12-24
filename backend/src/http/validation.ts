import { z } from "zod";
import { ApiError, badRequest, notFound } from "../lib/errors.ts";

/** Plain messages for the checks that have no message of their own. */
z.config({
  customError: (issue) => {
    if (issue.code === "invalid_type") {
      return issue.input === undefined || issue.input === null
        ? "Fill this in."
        : "This is not the right kind of value.";
    }
    if (issue.code === "unrecognized_keys") {
      return `Unknown field: ${issue.keys.join(", ")}.`;
    }
    return undefined;
  },
});

/** Checks a body or a query. The error lists one message per field. */
export function parseInput<S extends z.ZodType>(
  schema: S,
  value: unknown,
): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join(".") || "form"] ??= issue.message;
  }
  throw badRequest("Check the marked fields.", fields);
}

/** An id in the address that is not an id is simply a page that is not there. */
export function parseParams<S extends z.ZodType>(
  schema: S,
  value: unknown,
): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw notFound();
}

/** True for errors made on purpose, with a message for the person. */
export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/* ---------- Fields used by several forms ---------- */

export const idParams = z.object({ id: z.uuid() });

export const personName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(120, "Use at most 120 characters.");

export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "This email is too long.")
  .pipe(z.email("Enter an email like name@example.com."));

/**
 * A mobile number as people type it, stored with its country code. Ten digits
 * are read as a US number.
 */
export const mobileNumber = z
  .string()
  .trim()
  .transform((value, context) => {
    const digits = value.replace(/[\s().-]/g, "");
    if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
    if (/^1?[2-9]\d{9}$/.test(digits)) return `+1${digits.slice(-10)}`;
    context.addIssue({
      code: "custom",
      message:
        "Enter a 10-digit number, or one that starts with + and the country code.",
    });
    return z.NEVER;
  });

/** A mobile number that may be left empty. An empty box is stored as null. */
export const optionalMobileNumber = z
  .string()
  .nullable()
  .transform((value) => value?.trim() || null)
  .pipe(mobileNumber.nullable());

export const newPassword = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "Use at most 200 characters.");
