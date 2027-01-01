import type { GalleryCategory, GalleryItem } from "../../src/data/gallery";
import { isAuthenticatedRequest } from "../../src/server/galleryAuth";
import {
  getMissingGallerySecrets,
  isGalleryPostingConfigured,
} from "../../src/server/galleryConfig";
import {
  deleteGalleryPost,
  listGalleryPostsFromGithub,
  publishGalleryPosts,
} from "../../src/server/galleryGithub";
import { json, notConfiguredResponse } from "../../src/server/galleryHttp";
import { sendMaybeNode, toWebRequest } from "../_lib/vercelHttp";

function unauthorized(): Response {
  return json({ ok: false, error: "Owner login required." }, 401);
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "post"}-${Date.now().toString(36)}`;
}

function isCategory(value: string): value is GalleryCategory {
  return value === "art" || value === "mechatronics";
}

function optionalHttpUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function listPosts(request: Request): Promise<Response> {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!(await isAuthenticatedRequest(request))) return unauthorized();

  try {
    const items = await listGalleryPostsFromGithub();
    return json({ ok: true, items });
  } catch (error) {
    return json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not load gallery posts from GitHub.",
      },
      502,
    );
  }
}

type DraftPost = {
  title?: string;
  description?: string;
  category?: string;
  date?: string;
  linkUrl?: string;
  linkLabel?: string;
  blobSha?: string;
  ext?: string;
  mediaType?: string;
};

function isBlobSha(value: string): boolean {
  return /^[0-9a-f]{40}$/i.test(value);
}

async function createPost(request: Request): Promise<Response> {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!(await isAuthenticatedRequest(request))) return unauthorized();

  let body: { posts?: DraftPost[] };
  try {
    body = (await request.json()) as { posts?: DraftPost[] };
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

  const prepared: { item: GalleryItem; blobSha: string; mediaPath: string }[] =
    [];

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
        400,
      );
    }
    if (!description || description.length > 600) {
      return json(
        {
          ok: false,
          error: `${label}: add a short description up to 600 characters.`,
        },
        400,
      );
    }
    if (!isCategory(category)) {
      return json(
        { ok: false, error: `${label}: choose Art or Mechatronics.` },
        400,
      );
    }
    if (!isBlobSha(blobSha)) {
      return json(
        {
          ok: false,
          error: `${label}: upload the image, GIF, or video first.`,
        },
        400,
      );
    }
    if (!["jpg", "png", "webp", "gif", "mp4", "webm"].includes(ext)) {
      return json(
        { ok: false, error: `${label}: use a supported media file.` },
        400,
      );
    }
    if (!["image", "gif", "video"].includes(mediaType)) {
      return json(
        { ok: false, error: `${label}: use a supported media file.` },
        400,
      );
    }

    const safeLink = optionalHttpUrl(linkUrl);
    if (linkUrl && !safeLink) {
      return json(
        {
          ok: false,
          error: `${label}: the link must start with http:// or https://.`,
        },
        400,
      );
    }

    const id = `${slugify(title)}-${index + 1}`;
    const item: GalleryItem = {
      id,
      title,
      description,
      category,
      media: `/gallery/${id}.${ext}`,
      mediaType: mediaType as GalleryItem["mediaType"],
    };
    if (date) item.date = date;
    if (safeLink) {
      item.link = {
        url: safeLink,
        label: linkLabel || "Open link",
      };
    }
    prepared.push({
      item,
      blobSha,
      mediaPath: `public/gallery/${id}.${ext}`,
    });
  }

  try {
    const result = await publishGalleryPosts(prepared);
    return json({
      ok: true,
      items: result.items,
      warning: result.warning,
      message:
        prepared.length === 1
          ? "Post saved. The live gallery updates after Vercel finishes redeploying."
          : `${prepared.length} posts saved. The live gallery updates after Vercel finishes redeploying.`,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not save the gallery posts.",
      },
      502,
    );
  }
}

async function removePost(request: Request): Promise<Response> {
  if (!isGalleryPostingConfigured()) {
    return notConfiguredResponse(getMissingGallerySecrets());
  }
  if (!(await isAuthenticatedRequest(request))) return unauthorized();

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
      message:
        "Post deleted. The live gallery updates after Vercel finishes redeploying.",
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not delete the gallery post.";
    const status = message.includes("not found") ? 404 : 502;
    return json({ ok: false, error: message }, status);
  }
}

export async function GET(request: Request, res?: unknown) {
  return sendMaybeNode(await listPosts(await toWebRequest(request)), res as never);
}

export async function POST(request: Request, res?: unknown) {
  return sendMaybeNode(
    await createPost(await toWebRequest(request)),
    res as never,
  );
}

export async function DELETE(request: Request, res?: unknown) {
  return sendMaybeNode(
    await removePost(await toWebRequest(request)),
    res as never,
  );
}
