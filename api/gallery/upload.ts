import { isAuthenticatedRequest } from "../../src/server/galleryAuth";
import {
  ALLOWED_MEDIA,
  MAX_UPLOAD_BYTES,
  getMissingGallerySecrets,
  isGalleryPostingConfigured,
} from "../../src/server/galleryConfig";
import { createGalleryMediaBlob } from "../../src/server/galleryGithub";
import { json, notConfiguredResponse } from "../../src/server/galleryHttp";

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, 405);
  }
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!(await isAuthenticatedRequest(request))) {
    return json({ ok: false, error: "Owner login required." }, 401);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "Could not read the upload." }, 400);
  }

  const media = form.get("media");
  if (!(media instanceof File) || media.size === 0) {
    return json({ ok: false, error: "Choose an image, GIF, or video." }, 400);
  }
  if (media.size > MAX_UPLOAD_BYTES) {
    return json(
      {
        ok: false,
        error: "That file is larger than 4 MB. Choose a smaller file.",
      },
      400,
    );
  }

  const allowed = ALLOWED_MEDIA[media.type];
  if (!allowed) {
    return json(
      { ok: false, error: "Use a JPG, PNG, WEBP, GIF, MP4, or WEBM file." },
      400,
    );
  }

  try {
    const blobSha = await createGalleryMediaBlob(
      new Uint8Array(await media.arrayBuffer()),
    );
    return json({
      ok: true,
      blobSha,
      ext: allowed.ext,
      mediaType: allowed.mediaType,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not upload the gallery file.",
      },
      502,
    );
  }
}
