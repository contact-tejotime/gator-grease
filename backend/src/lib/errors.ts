/** An error the caller may see. Anything else becomes a plain "500". */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Field name to message, for forms. */
  readonly fields?: Record<string, string>;
  /** Extra facts the screen needs, for example the address of the other site. */
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    extra: {
      fields?: Record<string, string>;
      details?: Record<string, unknown>;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = extra.fields;
    this.details = extra.details;
  }
}

export const badRequest = (
  message: string,
  fields?: Record<string, string>,
  code = "invalid_input",
) => new ApiError(400, code, message, { fields });

export const unauthorized = (message = "Log in to continue.") =>
  new ApiError(401, "not_logged_in", message);

export const forbidden = (message = "Your login does not allow this.") =>
  new ApiError(403, "not_allowed", message);

export const notFound = (message = "This record does not exist.") =>
  new ApiError(404, "not_found", message);

export const conflict = (
  message: string,
  fields?: Record<string, string>,
  code = "conflict",
) => new ApiError(409, code, message, { fields });
