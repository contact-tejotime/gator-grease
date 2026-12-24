import { eq } from "drizzle-orm";
import type { Executor } from "../../db/client.ts";
import { files } from "../../db/schema/index.ts";
import type { Storage } from "../../storage/storage.ts";

/** Everything of a stored file, for documents and attachments. */
export async function readStored(
  { db, storage }: { db: Executor; storage: Storage },
  fileId: string,
): Promise<{ name: string; type: string; data: Buffer } | null> {
  const [file] = await db.select().from(files).where(eq(files.id, fileId));
  if (!file) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of await storage.get(file.path)) {
    chunks.push(chunk as Buffer);
  }
  return {
    name: file.originalName,
    type: file.contentType,
    data: Buffer.concat(chunks),
  };
}
