import { randomUUID } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
import { access, mkdir, open, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { FileMissingError, type Storage } from "./storage.ts";

/** Keeps files in a folder: UPLOAD_DIR, a persistent volume on Coolify. */
export function createLocalStorage(uploadDir: string): Storage {
  const root = path.resolve(uploadDir);

  /** Turns a stored path into a real one and refuses to leave the folder. */
  function locate(storedPath: string): string {
    const full = path.resolve(root, storedPath);
    if (!full.startsWith(root + path.sep)) {
      throw new Error("This path is outside the upload folder.");
    }
    return full;
  }

  return {
    async put(file, { companyId, extension }) {
      if (!/^[a-z0-9]{1,8}$/.test(extension)) {
        throw new Error(`"${extension}" is not a file extension.`);
      }
      const month = new Date().toISOString().slice(0, 7);
      const storedPath = `${companyId}/${month}/${randomUUID()}.${extension}`;
      const target = locate(storedPath);
      const partial = `${target}.partial`;
      await mkdir(path.dirname(target), { recursive: true });

      // Write beside the target, then rename: a crash or a lost connection
      // never leaves half a photo under the final name.
      try {
        const source = Buffer.isBuffer(file) ? Readable.from([file]) : file;
        await pipeline(source, createWriteStream(partial, { flags: "wx" }));
        const { size } = await stat(partial);
        await rename(partial, target);
        return { path: storedPath, sizeBytes: size };
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }
    },

    async get(storedPath) {
      const full = locate(storedPath);
      try {
        const handle = await open(full, "r");
        return handle.createReadStream();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          throw new FileMissingError(storedPath);
        }
        throw error;
      }
    },

    async delete(storedPath) {
      await rm(locate(storedPath), { force: true });
    },

    async check() {
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK);
    },
  };
}
