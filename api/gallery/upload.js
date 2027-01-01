// api/_lib/galleryConfig.ts
var GALLERY_COOKIE = "gallery_owner";
var MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
var SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
var ALLOWED_MEDIA = {
  "image/jpeg": { ext: "jpg", mediaType: "image" },
  "image/png": { ext: "png", mediaType: "image" },
  "image/webp": { ext: "webp", mediaType: "image" },
  "image/gif": { ext: "gif", mediaType: "gif" },
  "video/mp4": { ext: "mp4", mediaType: "video" },
  "video/webm": { ext: "webm", mediaType: "video" }
};
function readEnv(name) {
  const runtime = globalThis;
  const fromProcess = runtime.process?.env?.[name];
  const meta = import.meta.env;
  const fromMeta = meta?.[name];
  return (fromProcess || fromMeta || "").trim();
}
function getGalleryAdminPassword() {
  return readEnv("GALLERY_ADMIN_PASSWORD");
}
function getGithubToken() {
  return readEnv("GITHUB_TOKEN") || readEnv("GALLERY_GITHUB_TOKEN");
}
function getGithubRepo() {
  return readEnv("GITHUB_REPO") || "thullyDev/thully_developer_portfolio";
}
function getMissingGallerySecrets() {
  const missing = [];
  if (!getGalleryAdminPassword()) missing.push("GALLERY_ADMIN_PASSWORD");
  if (!getGithubToken()) missing.push("GITHUB_TOKEN");
  return missing;
}
function isGalleryPostingConfigured() {
  return getMissingGallerySecrets().length === 0;
}

// api/_lib/galleryAuth.ts
async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  const length = Math.max(a.length, b.length);
  let mismatch = a.length === b.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}
async function isValidSessionToken(token) {
  if (!token || !isGalleryPostingConfigured()) return false;
  const [expires, signature] = token.split(".");
  if (!expires || !signature) return false;
  if (Number(expires) < Date.now()) return false;
  const expected = await sign(expires, getGalleryAdminPassword());
  return safeEqual(signature, expected);
}
function readSessionCookie(cookieHeader) {
  if (!cookieHeader) return void 0;
  const parts = cookieHeader.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${GALLERY_COOKIE}=`));
  return match ? decodeURIComponent(match.slice(GALLERY_COOKIE.length + 1)) : void 0;
}
async function isAuthenticatedRequest(request) {
  return isValidSessionToken(readSessionCookie(request.headers.get("cookie")));
}

// api/_lib/galleryGithub.ts
var GITHUB_API = "https://api.github.com";
async function github(path, init = {}) {
  const token = getGithubToken();
  const response = await fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "thully-gallery-admin",
      ...init.body ? { "Content-Type": "application/json" } : {},
      ...init.headers
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `GitHub request failed (${response.status}) for ${path}: ${detail.slice(0, 240)}`
    );
  }
  if (response.status === 204) return void 0;
  return await response.json();
}
function repoPath(suffix) {
  return `/repos/${getGithubRepo()}${suffix}`;
}
function encodeBase64(content) {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  let binary = "";
  const chunk = 32768;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
async function createBlob(content) {
  const blob = await github(repoPath("/git/blobs"), {
    method: "POST",
    body: JSON.stringify({
      content: encodeBase64(content),
      encoding: "base64"
    })
  });
  return blob.sha;
}
async function createGalleryMediaBlob(media) {
  return createBlob(media);
}

// api/_lib/galleryHttp.ts
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}
function notConfiguredResponse(missing) {
  return json(
    {
      ok: false,
      configured: false,
      error: `Gallery posting is not set up yet. Add ${missing.join(" and ")} in Vercel, then redeploy.`,
      missing
    },
    503
  );
}

// api/_lib/vercelHttp.ts
function isWebRequest(value) {
  return Boolean(
    value && typeof value === "object" && "headers" in value && typeof value.headers?.get === "function"
  );
}
async function readNodeBody(req) {
  if (!req.on || req.method === "GET" || req.method === "HEAD") return void 0;
  if (typeof req.body === "string") return new TextEncoder().encode(req.body);
  if (req.body && typeof req.body === "object" && !(req.body instanceof Uint8Array)) {
    return new TextEncoder().encode(JSON.stringify(req.body));
  }
  if (req.body instanceof Uint8Array) return req.body;
  const chunks = [];
  await new Promise((resolve, reject) => {
    req.on?.("data", (chunk) => {
      chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
    });
    req.on?.("end", () => resolve());
    req.on?.("error", (error) => reject(error));
  });
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}
async function toWebRequest(input) {
  if (isWebRequest(input)) return input;
  const headers = new Headers();
  for (const [key, value] of Object.entries(input.headers ?? {})) {
    if (Array.isArray(value)) headers.set(key, value.join(", "));
    else if (typeof value === "string") headers.set(key, value);
  }
  const host = headers.get("host") || "localhost";
  const url = input.url?.startsWith("http") ? input.url : `https://${host}${input.url || "/"}`;
  const body = await readNodeBody(input);
  return new Request(url, {
    method: input.method || "GET",
    headers,
    body
  });
}
function isNodeResponse(value) {
  return Boolean(
    value && typeof value === "object" && "setHeader" in value && "end" in value && typeof value.setHeader === "function" && typeof value.end === "function"
  );
}
async function sendMaybeNode(response, res) {
  if (!isNodeResponse(res)) return response;
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(new Uint8Array(await response.arrayBuffer()));
}

// api/_src/upload.ts
async function POST(request, res) {
  const webRequest = await toWebRequest(request);
  if (!isGalleryPostingConfigured()) {
    return sendMaybeNode(
      notConfiguredResponse(getMissingGallerySecrets()),
      res
    );
  }
  if (!await isAuthenticatedRequest(webRequest)) {
    return sendMaybeNode(
      json({ ok: false, error: "Owner login required." }, 401),
      res
    );
  }
  let form;
  try {
    form = await webRequest.formData();
  } catch {
    return sendMaybeNode(
      json({ ok: false, error: "Could not read the upload." }, 400),
      res
    );
  }
  const media = form.get("media");
  if (!(media instanceof File) || media.size === 0) {
    return sendMaybeNode(
      json({ ok: false, error: "Choose an image, GIF, or video." }, 400),
      res
    );
  }
  if (media.size > MAX_UPLOAD_BYTES) {
    return sendMaybeNode(
      json(
        {
          ok: false,
          error: "That file is larger than 4 MB. Choose a smaller file."
        },
        400
      ),
      res
    );
  }
  const allowed = ALLOWED_MEDIA[media.type];
  if (!allowed) {
    return sendMaybeNode(
      json(
        { ok: false, error: "Use a JPG, PNG, WEBP, GIF, MP4, or WEBM file." },
        400
      ),
      res
    );
  }
  try {
    const blobSha = await createGalleryMediaBlob(
      new Uint8Array(await media.arrayBuffer())
    );
    return sendMaybeNode(
      json({
        ok: true,
        blobSha,
        ext: allowed.ext,
        mediaType: allowed.mediaType
      }),
      res
    );
  } catch (error) {
    return sendMaybeNode(
      json(
        {
          ok: false,
          error: error instanceof Error ? error.message : "Could not upload the gallery file."
        },
        502
      ),
      res
    );
  }
}
export {
  POST
};
