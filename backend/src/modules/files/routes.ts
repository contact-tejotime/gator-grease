import { create as contentDisposition } from "content-disposition";
import { pipeline } from "node:stream/promises";
import { access, route } from "../../http/route.ts";
import { idParams } from "../../http/validation.ts";
import { openFile } from "./service.ts";

export const fileRoutes = [
  route({
    method: "get",
    path: "/files/:id",
    access: access.roles("owner", "office", "technician", "customer"),
    params: idParams,
    handler: async ({ context, user, params, response }) => {
      const { file, stream } = await openFile(context, user, params.id);
      response.setHeader("Content-Type", file.contentType);
      response.setHeader("Content-Length", file.sizeBytes);
      response.setHeader(
        "Content-Disposition",
        contentDisposition(file.originalName, { type: "inline" }),
      );
      // Kitchens are private: the browser may keep it, shared caches may not.
      response.setHeader("Cache-Control", "private, max-age=300");
      await pipeline(stream, response);
    },
  }),
];
