import type { Readable } from "node:stream";

/**
 * The one door to uploaded and generated files. The database keeps the path
 * that put() returns, never the bytes. To move to S3, write another object
 * with these three functions and use it in server.ts.
 */
export type Storage = {
  /** Saves a file and returns its path. */
  put(
    file: Readable | Buffer,
    options: { companyId: string; extension: string },
  ): Promise<{ path: string; sizeBytes: number }>;
  /** Opens a file for reading. Throws FileMissingError when it is gone. */
  get(path: string): Promise<Readable>;
  /** Removes a file. Does nothing when it is already gone. */
  delete(path: string): Promise<void>;
  /** Throws when files cannot be saved. Used by the health check. */
  check(): Promise<void>;
};

export class FileMissingError extends Error {
  constructor(path: string) {
    super(`No stored file at ${path}`);
    this.name = "FileMissingError";
  }
}
