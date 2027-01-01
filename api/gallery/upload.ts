import { isAuthenticatedRequest } from "../../src/server/galleryAuth";
import {
  ALLOWED_MEDIA,
  MAX_UPLOAD_BYTES,
  getMissingGallerySecrets,
  isGalleryPostingConfigured,
} from "../../src/server/galleryConfig";
import { createGalleryMediaBlob } from "../../src/server/galleryGithub";
import { json, notConfiguredResponse } from "../../src/server/galleryHttp";
import { sendMaybeNode, toWebRequest } from "../_lib/vercelHttp";

export async function POST(request: Request, res?: unknown) {
  const webRequest = await toWebRequest(request);
  if (!isGalleryPostingConfigured()) {
    return sendMaybeNode(
      notConfiguredResponse(getMissingGallerySecrets()),
      res as never,
    );
  }
  if (!(await isAuthenticatedRequest(webRequest))) {
    return sendMaybeNode(
      json({ ok: false, error: "Owner login required." }, 401),
      res as never,
    );
  }

  let form: FormData;
  try {
    form = await webRequest.formData();
  } catch {
    return sendMaybeNode(
      json({ ok: false, error: "Could not read the upload." }, 400),
      res as never,
    );
  }

  const media = form.get("media");
  if (!(media instanceof File) || media.size === 0) {
    return sendMaybeNode(
      json({ ok: false, error: "Choose an image, GIF, or video." }, 400),
      res as never,
    );
  }
  if (media.size > MAX_UPLOAD_BYTES) {
    return sendMaybeNode(
      json(
        {
          ok: false,
          error: "That file is larger than 4 MB. Choose a smaller file.",
        },
        400,
      ),
      res as never,
    );
  }

  const allowed = ALLOWED_MEDIA[media.type];
  if (!allowed) {
    return sendMaybeNode(
      json(
        { ok: false, error: "Use a JPG, PNG, WEBP, GIF, MP4, or WEBM file." },
        400,
      ),
      res as never,
    );
  }

  try {
    const blobSha = await createGalleryMediaBlob(
      new Uint8Array(await media.arrayBuffer()),
    );
    return sendMaybeNode(
      json({
        ok: true,
        blobSha,
        ext: allowed.ext,
        mediaType: allowed.mediaType,
      }),
      res as never,
    );
  } catch (error) {
    return sendMaybeNode(
      json(
        {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Could not upload the gallery file.",
        },
        502,
      ),
      res as never,
    );
  }
}
