import { readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { users } from "../src/db/schema/index.ts";
import { describeError } from "../src/http/errors.ts";
import { saveFile, type StoredFile } from "../src/modules/files/service.ts";
import { createLocalStorage } from "../src/storage/local.ts";
import { FileMissingError } from "../src/storage/storage.ts";
import { createTestApp, type TestUser } from "./helpers.ts";

const test = await createTestApp();
let owner: TestUser;
let file: StoredFile;
const bytes = Buffer.from("not really a photo");

beforeAll(async () => {
  const company = await test.createCompany();
  owner = await test.createUser(company.id, ["owner"]);
  file = await saveFile(test.context, test.db, {
    companyId: company.id,
    uploadedBy: owner.id,
    data: bytes,
    type: "image/jpeg",
    originalName: 'trap "1" é.jpg',
  });
});

describe("GET /files/:id", () => {
  it("sends the file to office staff of the company", async () => {
    const answer = await (await test.as(owner))("get", `/files/${file.id}`);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual(bytes);
    expect(answer.get("content-type")).toBe("image/jpeg");
    expect(answer.get("content-disposition")).toMatch(/^inline;/);
    expect(answer.get("cache-control")).toBe("private, max-age=300");
    expect(answer.get("x-content-type-options")).toBe("nosniff");
  });

  it("hides it from other companies", async () => {
    const other = await test.createCompany();
    const stranger = await test.createUser(other.id, ["owner"]);
    await (await test.as(stranger))("get", `/files/${file.id}`).expect(404);
  });

  it.each(["technician", "customer"] as const)(
    "hides it from a %s without a rule for it",
    async (role) => {
      const user = await test.createUser(owner.companyId, [role]);
      await (await test.as(user))("get", `/files/${file.id}`).expect(404);
    },
  );

  it("is not found when the stored bytes are gone", async () => {
    const lost = await saveFile(test.context, test.db, {
      companyId: owner.companyId,
      uploadedBy: null,
      data: bytes,
      type: "application/pdf",
      originalName: "lost.pdf",
    });
    await test.context.storage.delete(lost.path);
    await (await test.as(owner))("get", `/files/${lost.id}`).expect(404);
  });
});

describe("local storage", () => {
  let folder: string;
  beforeAll(async () => {
    folder = await mkdtemp(path.join(os.tmpdir(), "gator-grease-storage-"));
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  const options = { companyId: "company", extension: "jpg" };

  it("puts, gets and deletes", async () => {
    const storage = createLocalStorage(folder);
    const saved = await storage.put(Readable.from(["ab", "cd"]), options);
    expect(saved.path).toMatch(/^company\/\d{4}-\d{2}\/[\w-]{36}\.jpg$/);
    expect(saved.sizeBytes).toBe(4);
    expect(await text(await storage.get(saved.path))).toBe("abcd");

    await storage.delete(saved.path);
    await storage.delete(saved.path);
    await expect(storage.get(saved.path)).rejects.toThrow(FileMissingError);
  });

  it("leaves nothing behind when an upload breaks off", async () => {
    const storage = createLocalStorage(folder);
    const broken = Readable.from(
      (function* () {
        yield "half";
        throw new Error("connection lost");
      })(),
    );
    await expect(storage.put(broken, options)).rejects.toThrow(
      "connection lost",
    );
    const left = await readdir(folder, { recursive: true });
    expect(left.filter((name) => name.includes("."))).toEqual([]);
  });

  it.each([
    "../secret.txt",
    "/etc/passwd",
    "",
    // A Windows drive. On other systems it is only an odd file name.
    ...(process.platform === "win32" ? ["C:\\Windows\\win.ini"] : []),
  ])("refuses the path %j", async (bad) => {
    const storage = createLocalStorage(folder);
    await expect(storage.get(bad)).rejects.toThrow("outside the upload folder");
  });

  it("refuses an extension that is a path", async () => {
    const storage = createLocalStorage(folder);
    await expect(
      storage.put(Buffer.from("x"), { ...options, extension: "../x" }),
    ).rejects.toThrow("not a file extension");
  });
});

describe("the server itself", () => {
  it("reports its health without a login", async () => {
    const answer = await request(test.app).get("/healthz").expect(200);
    expect(answer.body).toEqual({ status: "ok" });
  });

  it("reports when the files cannot be reached", async () => {
    const sick = await createTestApp();
    sick.context.storage.check = () => Promise.reject(new Error("no disk"));
    await request(sick.app).get("/healthz").expect(503);
  });

  it("answers unknown addresses and broken JSON in the same shape", async () => {
    const unknown = await request(test.app).get("/api/v1/nothing").expect(404);
    expect(unknown.body).toMatchObject({ error: { code: "not_found" } });
    const broken = await request(test.app)
      .post("/api/v1/auth/login")
      .set("content-type", "application/json")
      .send("{broken")
      .expect(400);
    expect(broken.body).toMatchObject({ error: { code: "invalid_json" } });
  });

  it("logs a failed query without its values", async () => {
    const error: unknown = await test.db
      .insert(users)
      .values({
        companyId: owner.companyId,
        name: "Private Name",
        initials: "PN",
        email: owner.email,
        passwordHash: "private hash",
      })
      .catch((reason: unknown) => reason);
    // Drizzle itself puts the values in the message.
    expect(String(error)).toContain("private hash");
    const logged = JSON.stringify(describeError(error));
    expect(logged).toContain("users_email_key");
    expect(logged).not.toMatch(/private|@example\.com/i);
  });

  it("does not leak what went wrong inside", async () => {
    const sick = await createTestApp();
    const user = await sick.createUser((await sick.createCompany()).id, [
      "owner",
    ]);
    const call = await sick.as(user);
    sick.context.db = {
      select: () => {
        throw new Error("secret detail");
      },
    } as unknown as typeof sick.context.db;
    const answer = await call("get", "/auth/me").expect(500);
    expect(answer.text).not.toContain("secret detail");
  });
});
