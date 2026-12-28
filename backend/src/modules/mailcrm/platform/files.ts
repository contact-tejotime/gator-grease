import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { env } from "./env.ts";

/**
 * Where MailCRM keeps its backup copies: UPLOAD_DIR/mailcrm, on the same volume as the uploads.
 * Never served by the files route. Keys look like "mailcrm/backups/name.mcbk".
 */
export interface StoredObject {
  key: string;
  size: number;
  lastModified: Date | null;
}

const PARTIAL = ".partial";
const isMissing = (error: unknown) =>
  (error as NodeJS.ErrnoException).code === "ENOENT";

/** The file behind a key. Refuses anything outside MailCRM's own folder. */
function locate(key: string): string {
  const own = path.join(path.resolve(env.UPLOAD_DIR), "mailcrm") + path.sep;
  const file = path.resolve(env.UPLOAD_DIR, key);
  if (!file.startsWith(own))
    throw new Error("This path is outside MailCRM's folder.");
  return file;
}

/** Every file whose key starts with `prefix`: a folder ("mailcrm/backups/") or one whole key. */
export async function listObjects(
  prefix: string,
  max = 1000,
): Promise<StoredObject[]> {
  const folder = prefix.slice(0, prefix.lastIndexOf("/") + 1);
  let names: string[];
  try {
    names = await readdir(path.dirname(locate(`${folder}x`)));
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const found: StoredObject[] = [];
  for (const name of names.sort()) {
    const key = folder + name;
    if (!key.startsWith(prefix) || name.endsWith(PARTIAL)) continue;
    const info = await stat(locate(key));
    if (info.isFile())
      found.push({ key, size: info.size, lastModified: info.mtime });
    if (found.length >= max) break;
  }
  return found;
}

export async function deleteObject(key: string): Promise<void> {
  await rm(locate(key), { force: true });
}

/** Copies under another name first, so a half-written copy is never listed. */
export async function putObjectFile(
  key: string,
  _contentType: string,
  from: string,
): Promise<void> {
  const file = locate(key);
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await copyFile(from, file + PARTIAL);
    await rename(file + PARTIAL, file);
  } catch (error) {
    await rm(file + PARTIAL, { force: true });
    throw error;
  }
}

export async function getObjectStream(key: string): Promise<{
  stream: Readable;
  size: number | null;
  contentType: string;
} | null> {
  const file = locate(key);
  try {
    const { size } = await stat(file);
    return {
      stream: createReadStream(file),
      size,
      contentType: "application/octet-stream",
    };
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
