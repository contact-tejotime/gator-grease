import { and, eq } from "drizzle-orm";
import type { Readable } from "node:stream";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { files } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";
import { notFound } from "../../lib/errors.ts";
import { FileMissingError } from "../../storage/storage.ts";

export type StoredFile = typeof files.$inferSelect;

/**
 * Kinds of files the product accepts. The type is set by the code that checked
 * the file, never copied from the upload.
 */
export const FILE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const;
export type FileType = keyof typeof FILE_TYPES;

/** Saves the bytes through the storage module and the path in the database. */
export async function saveFile(
  { storage, now }: AppContext,
  executor: Executor,
  input: {
    companyId: string;
    uploadedBy: string | null;
    data: Buffer | Readable;
    type: FileType;
    originalName: string;
  },
): Promise<StoredFile> {
  const { path, sizeBytes } = await storage.put(input.data, {
    companyId: input.companyId,
    extension: FILE_TYPES[input.type],
  });
  try {
    const [file] = await executor
      .insert(files)
      .values({
        companyId: input.companyId,
        path,
        originalName: input.originalName.slice(0, 200),
        contentType: input.type,
        sizeBytes,
        uploadedBy: input.uploadedBy,
        createdAt: now(),
      })
      .returning();
    if (!file) throw new Error("The file was not saved.");
    return file;
  } catch (error) {
    await storage.delete(path);
    throw error;
  }
}

/**
 * Who may open a file. Office staff may open every file of their company.
 * Everyone else needs a rule: the module that owns the record adds one, for
 * example "a technician may open photos of their own jobs".
 */
type FileRule = (
  context: AppContext,
  user: CurrentUser,
  file: StoredFile,
) => Promise<boolean>;

const rules: FileRule[] = [
  (_context, user) =>
    Promise.resolve(
      user.roles.includes("owner") || user.roles.includes("office"),
    ),
];

/** Lets a module say who else may open the files of its records. */
export function addFileRule(rule: FileRule): void {
  rules.push(rule);
}

/** Finds a file the person may see. Hidden files look like missing ones. */
export async function openFile(
  context: AppContext,
  user: CurrentUser,
  id: string,
): Promise<{ file: StoredFile; stream: Readable }> {
  const missing = notFound("This file does not exist.");
  const [file] = await context.db
    .select()
    .from(files)
    .where(and(eq(files.id, id), eq(files.companyId, user.companyId)));
  if (!file) throw missing;

  for (const allows of rules) {
    if (!(await allows(context, user, file))) continue;
    try {
      return { file, stream: await context.storage.get(file.path) };
    } catch (error) {
      if (!(error instanceof FileMissingError)) throw error;
      context.logger.error({ fileId: id }, "stored file is missing");
      throw missing;
    }
  }
  throw missing;
}
