import { desc, eq } from "drizzle-orm";
import type { AppContext } from "../../context.ts";
import type { Executor } from "../../db/client.ts";
import { files, jobDiary, messages } from "../../db/schema/index.ts";
import type { CurrentUser } from "../../http/route.ts";

/** Who did it: a login, a customer by name, or the system itself. */
export type Author = Pick<CurrentUser, "id" | "name"> | { name: string };
export const SYSTEM: Author = { name: "System" };

export type DiaryKind = (typeof jobDiary.$inferInsert)["kind"];

export async function writeDiary(
  { now }: Pick<AppContext, "now">,
  executor: Executor,
  entry: {
    companyId: string;
    jobId: string;
    kind: DiaryKind;
    author: Author;
    text: string;
    messageId?: string;
    fileId?: string;
  },
): Promise<void> {
  const { author, ...rest } = entry;
  await executor.insert(jobDiary).values({
    ...rest,
    author: author.name,
    authorId: "id" in author ? author.id : null,
    createdAt: now(),
  });
}

/** Newest first. Messages say whether they were really sent. */
export async function readDiary(executor: Executor, jobId: string) {
  return executor
    .select({
      id: jobDiary.id,
      at: jobDiary.createdAt,
      kind: jobDiary.kind,
      author: jobDiary.author,
      text: jobDiary.text,
      delivery: messages.status,
      fileId: jobDiary.fileId,
      fileName: files.originalName,
    })
    .from(jobDiary)
    .leftJoin(messages, eq(messages.id, jobDiary.messageId))
    .leftJoin(files, eq(files.id, jobDiary.fileId))
    .where(eq(jobDiary.jobId, jobId))
    .orderBy(desc(jobDiary.createdAt), desc(jobDiary.sequence));
}
