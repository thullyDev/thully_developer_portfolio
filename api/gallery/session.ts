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

export async function GET(request: Request): Promise<Response> {
  try {
    const missing = getMissingGallerySecrets();
    return json({
      ok: true,
      configured: missing.length === 0,
      authenticated: await isAuthenticatedRequest(request),
      missing,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not check gallery posting status.",
      },
      500,
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: string };
    password = body.password?.trim() ?? "";
  } catch {
    return json({ ok: false, error: "Enter the owner password." }, 400);
  }

  if (!passwordsMatch(password)) {
    return json({ ok: false, error: "That password is not correct." }, 401);
  }

  return json({ ok: true, authenticated: true }, 200, {
    "Set-Cookie": sessionCookieHeader(await createSessionToken(), request.url),
  });
}

export async function DELETE(request: Request): Promise<Response> {
  return json({ ok: true, authenticated: false }, 200, {
    "Set-Cookie": clearSessionCookieHeader(request.url),
  });
}
