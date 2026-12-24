import express, { type Request, type Response } from "express";
import { ApiError, badRequest } from "../lib/errors.ts";
import type { FileType } from "../modules/files/service.ts";

export type UploadRule = { types: readonly FileType[]; maxMegabytes: number };
export type UploadedFile = {
  data: Buffer;
  type: FileType;
  originalName: string;
};

export const PHOTO: UploadRule = {
  types: ["image/jpeg", "image/png", "image/webp"],
  maxMegabytes: 12,
};
export const DOCUMENT: UploadRule = {
  types: ["application/pdf", "image/jpeg", "image/png"],
  maxMegabytes: 20,
};

const NAMES: Record<FileType, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
  "application/pdf": "PDF",
};

/** Looks at the first bytes. What the browser says about a file proves nothing. */
export function detectType(data: Buffer): FileType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (data.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n") {
    return "image/png";
  }
  if (
    data.toString("latin1", 0, 4) === "RIFF" &&
    data.toString("latin1", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return data.toString("latin1", 0, 5) === "%PDF-" ? "application/pdf" : null;
}

/** The name arrives encoded, because a header cannot hold every letter. */
function nameOf(request: Request): string {
  try {
    return decodeURIComponent(request.get("x-file-name") ?? "") || "file";
  } catch {
    return "file";
  }
}

/** Reads one file from the body, after the login and role were checked. */
export async function readUpload(
  request: Request,
  response: Response,
  rule: UploadRule,
): Promise<UploadedFile> {
  const read = express.raw({
    type: () => true,
    limit: rule.maxMegabytes * 1024 * 1024,
  });
  await new Promise<void>((resolve, reject) => {
    read(request, response, (error?: unknown) => {
      if (!error) resolve();
      else if ((error as { type?: string }).type === "entity.too.large") {
        reject(
          new ApiError(
            413,
            "file_too_large",
            `This file is too big. The limit is ${rule.maxMegabytes} MB.`,
          ),
        );
      } else {
        reject(error instanceof Error ? error : new Error("Upload failed."));
      }
    });
  });

  const data = request.body as unknown;
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw badRequest("Choose a file.");
  }
  const type = detectType(data);
  if (!type || !rule.types.includes(type)) {
    const allowed = rule.types.map((item) => NAMES[item]);
    throw badRequest(
      `This kind of file does not work here. Use ${allowed.slice(0, -1).join(", ")} or ${allowed.at(-1)}.`,
      undefined,
      "wrong_file_type",
    );
  }
  return { data, type, originalName: nameOf(request) };
}
