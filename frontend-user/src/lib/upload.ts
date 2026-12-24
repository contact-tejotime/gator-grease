import type { ApiFailure, ApiResult } from "./send";

const failure = (code: string, message: string): ApiFailure => ({
  code,
  message,
  fields: {},
  details: {},
});

/** Sends one file to the API as it is. It never throws: check "ok". */
export async function upload<T>(
  method: "POST" | "PUT",
  path: string,
  file: Blob,
  name = file instanceof File ? file.name : "photo.jpg",
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`/api/v1${path}`, {
      method,
      headers: {
        "content-type": file.type || "application/octet-stream",
        "x-file-name": encodeURIComponent(name),
      },
      body: file,
    });
    const answer = (await response.json().catch(() => null)) as {
      error?: Partial<ApiFailure>;
    } | null;
    if (response.ok) return { ok: true, data: answer as T };
    return {
      ok: false,
      error: {
        ...failure("server_error", "The file was not saved. Try again."),
        ...answer?.error,
      },
    };
  } catch {
    return {
      ok: false,
      error: failure(
        "offline",
        "No connection. Check your signal and try again.",
      ),
    };
  }
}

/** Photos are made smaller before they are sent: the longest edge. */
const MAX_EDGE = 1600;

/**
 * Turns any picture the browser can show into a JPEG of at most 1600 pixels.
 * A picture it cannot show is sent as it is, and the API decides.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_EDGE / Math.max(picture.width, picture.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    return small ?? file;
  } catch {
    return file;
  }
}
