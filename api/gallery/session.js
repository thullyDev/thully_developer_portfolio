// api/_lib/galleryConfig.ts
var GALLERY_COOKIE = "gallery_owner";
var MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
var SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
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
function passwordsMatch(input) {
  const expected = getGalleryAdminPassword();
  if (!expected) return false;
  return safeEqual(input, expected);
}
async function createSessionToken() {
  const secret = getGalleryAdminPassword();
  const expires = String(Date.now() + SESSION_TTL_SECONDS * 1e3);
  return `${expires}.${await sign(expires, secret)}`;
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
function sessionCookieHeader(token, requestUrl) {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${GALLERY_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}
function clearSessionCookieHeader(requestUrl) {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${GALLERY_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}
async function isAuthenticatedRequest(request) {
  return isValidSessionToken(readSessionCookie(request.headers.get("cookie")));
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

// api/_src/session.ts
async function GET(request, res) {
  try {
    const webRequest = await toWebRequest(request);
    const missing = getMissingGallerySecrets();
    return sendMaybeNode(
      json({
        ok: true,
        configured: missing.length === 0,
        authenticated: await isAuthenticatedRequest(webRequest),
        missing
      }),
      res
    );
  } catch (error) {
    return sendMaybeNode(
      json(
        {
          ok: false,
          error: error instanceof Error ? error.message : "Could not check gallery posting status."
        },
        500
      ),
      res
    );
  }
}
async function POST(request, res) {
  const webRequest = await toWebRequest(request);
  if (!isGalleryPostingConfigured()) {
    return sendMaybeNode(
      notConfiguredResponse(getMissingGallerySecrets()),
      res
    );
  }
  let password = "";
  try {
    const body = await webRequest.json();
    password = body.password?.trim() ?? "";
  } catch {
    return sendMaybeNode(
      json({ ok: false, error: "Enter the owner password." }, 400),
      res
    );
  }
  if (!passwordsMatch(password)) {
    return sendMaybeNode(
      json({ ok: false, error: "That password is not correct." }, 401),
      res
    );
  }
  return sendMaybeNode(
    json({ ok: true, authenticated: true }, 200, {
      "Set-Cookie": sessionCookieHeader(
        await createSessionToken(),
        webRequest.url
      )
    }),
    res
  );
}
async function DELETE(request, res) {
  const webRequest = await toWebRequest(request);
  return sendMaybeNode(
    json({ ok: true, authenticated: false }, 200, {
      "Set-Cookie": clearSessionCookieHeader(webRequest.url)
    }),
    res
  );
}
export {
  DELETE,
  GET,
  POST
};
