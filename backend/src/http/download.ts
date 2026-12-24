import { create as contentDisposition } from "content-disposition";
import type { Response } from "express";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";

/** Sends a file made by the API, or read from storage. */
export async function sendDownload(
  response: Response,
  file: {
    name: string;
    type: string;
    data: Buffer | string | Readable;
    /** Saves the file instead of showing it. */
    attachment?: boolean;
  },
): Promise<void> {
  response.setHeader("Content-Type", file.type);
  response.setHeader(
    "Content-Disposition",
    contentDisposition(file.name, {
      type: file.attachment ? "attachment" : "inline",
    }),
  );
  if (typeof file.data === "string" || Buffer.isBuffer(file.data)) {
    response.end(file.data);
    return;
  }
  await pipeline(file.data, response);
}
