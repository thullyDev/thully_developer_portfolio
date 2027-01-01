import {
  clearSessionCookieHeader,
  createSessionToken,
  isAuthenticatedRequest,
  passwordsMatch,
  sessionCookieHeader,
} from "../../src/server/galleryAuth";
import {
  getMissingGallerySecrets,
  isGalleryPostingConfigured,
} from "../../src/server/galleryConfig";
import { json, notConfiguredResponse } from "../../src/server/galleryHttp";
import { sendMaybeNode, toWebRequest } from "../_lib/vercelHttp";

export async function GET(request: Request, res?: unknown) {
  try {
    const webRequest = await toWebRequest(request);
    const missing = getMissingGallerySecrets();
    return sendMaybeNode(
      json({
        ok: true,
        configured: missing.length === 0,
        authenticated: await isAuthenticatedRequest(webRequest),
        missing,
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
              : "Could not check gallery posting status.",
        },
        500,
      ),
      res as never,
    );
  }
}

export async function POST(request: Request, res?: unknown) {
  const webRequest = await toWebRequest(request);
  if (!isGalleryPostingConfigured()) {
    return sendMaybeNode(
      notConfiguredResponse(getMissingGallerySecrets()),
      res as never,
    );
  }

  let password = "";
  try {
    const body = (await webRequest.json()) as { password?: string };
    password = body.password?.trim() ?? "";
  } catch {
    return sendMaybeNode(
      json({ ok: false, error: "Enter the owner password." }, 400),
      res as never,
    );
  }

  if (!passwordsMatch(password)) {
    return sendMaybeNode(
      json({ ok: false, error: "That password is not correct." }, 401),
      res as never,
    );
  }

  return sendMaybeNode(
    json({ ok: true, authenticated: true }, 200, {
      "Set-Cookie": sessionCookieHeader(
        await createSessionToken(),
        webRequest.url,
      ),
    }),
    res as never,
  );
}

export async function DELETE(request: Request, res?: unknown) {
  const webRequest = await toWebRequest(request);
  return sendMaybeNode(
    json({ ok: true, authenticated: false }, 200, {
      "Set-Cookie": clearSessionCookieHeader(webRequest.url),
    }),
    res as never,
  );
}
