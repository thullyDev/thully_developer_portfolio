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
function getGithubRepo() {
  return readEnv("GITHUB_REPO") || "thullyDev/thully_developer_portfolio";
}
function getProductionBranch() {
  return readEnv("GALLERY_GITHUB_BRANCH") || "vercel";
}
function getSyncBranch() {
  return readEnv("GALLERY_SYNC_BRANCH") || "main";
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
var GALLERY_JSON_PATH = "src/data/gallery.json";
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
async function getBranchSha(branch) {
  const ref = await github(repoPath(`/git/ref/heads/${branch}`));
  return ref.object.sha;
}
async function readGalleryJson(branch) {
  try {
    const file = await github(
      repoPath(
        `/contents/${GALLERY_JSON_PATH}?ref=${encodeURIComponent(branch)}`
      )
    );
    const raw = decodeBase64(file.content || "");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && error.message.includes("(404)")) return [];
    throw error;
  }
}
function decodeBase64(value) {
  const binary = atob(value.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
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
async function commitTree(options) {
  const parentSha = await getBranchSha(options.branch);
  const parent = await github(
    repoPath(`/git/commits/${parentSha}`)
  );
  const treeItems = [];
  for (const file of options.files) {
    if (file.deleted) {
      treeItems.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: null
      });
      continue;
    }
    const sha = file.blobSha ?? await createBlob(file.content ?? "");
    treeItems.push({
      path: file.path,
      mode: "100644",
      type: "blob",
      sha
    });
  }
  const tree = await github(repoPath("/git/trees"), {
    method: "POST",
    body: JSON.stringify({
      base_tree: parent.tree.sha,
      tree: treeItems
    })
  });
  const commit = await github(repoPath("/git/commits"), {
    method: "POST",
    body: JSON.stringify({
      message: options.message,
      tree: tree.sha,
      parents: [parentSha]
    })
  });
  await github(repoPath(`/git/refs/heads/${options.branch}`), {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha })
  });
}
function serializeGallery(items) {
  return `${JSON.stringify(items, null, 2)}
`;
}
function mediaRepoPath(mediaUrl) {
  if (!mediaUrl.startsWith("/gallery/")) return null;
  const relative = mediaUrl.slice(1);
  if (relative.includes("..")) return null;
  return `public/${relative}`;
}
async function commitToBranch(branch, mutate) {
  const current = await readGalleryJson(branch);
  const next = mutate(current);
  await commitTree({
    branch,
    message: next.message,
    files: [
      ...next.files,
      { path: GALLERY_JSON_PATH, content: serializeGallery(next.items) }
    ]
  });
  return next.items;
}
async function publishGalleryPosts(posts) {
  const production = getProductionBranch();
  const ids = new Set(posts.map((post) => post.item.id));
  const message = posts.length === 1 ? `Add gallery post: ${posts[0]?.item.title}` : `Add ${posts.length} gallery posts`;
  const items = await commitToBranch(production, (current) => ({
    items: [
      ...posts.map((post) => post.item),
      ...current.filter((entry) => !ids.has(entry.id))
    ],
    files: posts.map((post) => ({
      path: post.mediaPath,
      blobSha: post.blobSha
    })),
    message
  }));
  const syncBranch = getSyncBranch();
  if (!syncBranch || syncBranch === production) {
    return { items, syncedMain: true };
  }
  try {
    await commitToBranch(syncBranch, (current) => ({
      items: [
        ...posts.map((post) => post.item),
        ...current.filter((entry) => !ids.has(entry.id))
      ],
      files: posts.map((post) => ({
        path: post.mediaPath,
        blobSha: post.blobSha
      })),
      message
    }));
    return { items, syncedMain: true };
  } catch (error) {
    return {
      items,
      syncedMain: false,
      warning: error instanceof Error ? `Posted to ${production}, but syncing ${syncBranch} failed: ${error.message}` : `Posted to ${production}, but syncing ${syncBranch} failed.`
    };
  }
}
async function deleteGalleryPost(id) {
  const production = getProductionBranch();
  let removed;
  const items = await commitToBranch(production, (current) => {
    removed = current.find((entry) => entry.id === id);
    if (!removed) {
      throw new Error("That gallery post was not found.");
    }
    const mediaPath = mediaRepoPath(removed.media);
    return {
      items: current.filter((entry) => entry.id !== id),
      files: mediaPath ? [{ path: mediaPath, deleted: true }] : [],
      message: `Delete gallery post: ${removed.title}`
    };
  });
  const syncBranch = getSyncBranch();
  if (!syncBranch || syncBranch === production) {
    return { items, syncedMain: true };
  }
  try {
    await commitToBranch(syncBranch, (current) => {
      const target = current.find((entry) => entry.id === id) ?? removed;
      const mediaPath = target ? mediaRepoPath(target.media) : null;
      return {
        items: current.filter((entry) => entry.id !== id),
        files: mediaPath ? [{ path: mediaPath, deleted: true }] : [],
        message: `Delete gallery post: ${target?.title ?? id}`
      };
    });
    return { items, syncedMain: true };
  } catch (error) {
    return {
      items,
      syncedMain: false,
      warning: error instanceof Error ? `Deleted on ${production}, but syncing ${syncBranch} failed: ${error.message}` : `Deleted on ${production}, but syncing ${syncBranch} failed.`
    };
  }
}
async function listGalleryPostsFromGithub() {
  return readGalleryJson(getProductionBranch());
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

// api/_src/posts.ts
function unauthorized() {
  return json({ ok: false, error: "Owner login required." }, 401);
}
function slugify(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "post"}-${Date.now().toString(36)}`;
}
function isCategory(value) {
  return value === "art" || value === "mechatronics";
}
function optionalHttpUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}
async function listPosts(request) {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!await isAuthenticatedRequest(request)) return unauthorized();
  try {
    const items = await listGalleryPostsFromGithub();
    return json({ ok: true, items });
  } catch (error) {
    return json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Could not load gallery posts from GitHub."
      },
      502
    );
  }
}
function isBlobSha(value) {
  return /^[0-9a-f]{40}$/i.test(value);
}
async function createPost(request) {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!await isAuthenticatedRequest(request)) return unauthorized();
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Could not read the post form." }, 400);
  }
  const drafts = Array.isArray(body.posts) ? body.posts : [];
  if (drafts.length === 0) {
    return json({ ok: false, error: "Add at least one post." }, 400);
  }
  if (drafts.length > 8) {
    return json({ ok: false, error: "Publish up to 8 posts at a time." }, 400);
  }
  const prepared = [];
  for (const [index, draft] of drafts.entries()) {
    const title = draft.title?.trim() ?? "";
    const description = draft.description?.trim() ?? "";
    const category = draft.category?.trim() ?? "";
    const date = draft.date?.trim() ?? "";
    const linkUrl = draft.linkUrl?.trim() ?? "";
    const linkLabel = draft.linkLabel?.trim() ?? "";
    const blobSha = draft.blobSha?.trim() ?? "";
    const ext = draft.ext?.trim().toLowerCase() ?? "";
    const mediaType = draft.mediaType?.trim() ?? "";
    const label = `Post ${index + 1}`;
    if (!title || title.length > 120) {
      return json(
        { ok: false, error: `${label}: add a title up to 120 characters.` },
        400
      );
    }
    if (!description || description.length > 600) {
      return json(
        {
          ok: false,
          error: `${label}: add a short description up to 600 characters.`
        },
        400
      );
    }
    if (!isCategory(category)) {
      return json(
        { ok: false, error: `${label}: choose Art or Mechatronics.` },
        400
      );
    }
    if (!isBlobSha(blobSha)) {
      return json(
        {
          ok: false,
          error: `${label}: upload the image, GIF, or video first.`
        },
        400
      );
    }
    if (!["jpg", "png", "webp", "gif", "mp4", "webm"].includes(ext)) {
      return json(
        { ok: false, error: `${label}: use a supported media file.` },
        400
      );
    }
    if (!["image", "gif", "video"].includes(mediaType)) {
      return json(
        { ok: false, error: `${label}: use a supported media file.` },
        400
      );
    }
    const safeLink = optionalHttpUrl(linkUrl);
    if (linkUrl && !safeLink) {
      return json(
        {
          ok: false,
          error: `${label}: the link must start with http:// or https://.`
        },
        400
      );
    }
    const id = `${slugify(title)}-${index + 1}`;
    const item = {
      id,
      title,
      description,
      category,
      media: `/gallery/${id}.${ext}`,
      mediaType
    };
    if (date) item.date = date;
    if (safeLink) {
      item.link = {
        url: safeLink,
        label: linkLabel || "Open link"
      };
    }
    prepared.push({
      item,
      blobSha,
      mediaPath: `public/gallery/${id}.${ext}`
    });
  }
  try {
    const result = await publishGalleryPosts(prepared);
    return json({
      ok: true,
      items: result.items,
      warning: result.warning,
      message: prepared.length === 1 ? "Post saved. The live gallery updates after Vercel finishes redeploying." : `${prepared.length} posts saved. The live gallery updates after Vercel finishes redeploying.`
    });
  } catch (error) {
    return json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Could not save the gallery posts."
      },
      502
    );
  }
}
async function removePost(request) {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!await isAuthenticatedRequest(request)) return unauthorized();
  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return json({ ok: false, error: "Choose a post to delete." }, 400);
  }
  try {
    const result = await deleteGalleryPost(id);
    return json({
      ok: true,
      items: result.items,
      warning: result.warning,
      message: "Post deleted. The live gallery updates after Vercel finishes redeploying."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the gallery post.";
    const status = message.includes("not found") ? 404 : 502;
    return json({ ok: false, error: message }, status);
  }
}
async function GET(request, res) {
  return sendMaybeNode(await listPosts(await toWebRequest(request)), res);
}
async function POST(request, res) {
  return sendMaybeNode(
    await createPost(await toWebRequest(request)),
    res
  );
}
async function DELETE(request, res) {
  return sendMaybeNode(
    await removePost(await toWebRequest(request)),
    res
  );
}
export {
  DELETE,
  GET,
  POST
};
