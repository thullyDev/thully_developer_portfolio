import type { GalleryItem } from "./galleryTypes.js";
import {
  getGithubRepo,
  getGithubToken,
  getProductionBranch,
  getSyncBranch,
} from "./galleryConfig.js";

const GITHUB_API = "https://api.github.com";
const GALLERY_JSON_PATH = "src/data/gallery.json";

type GithubRef = { object: { sha: string } };
type GithubCommit = { sha: string; tree: { sha: string } };
type GithubBlob = { sha: string };
type GithubTree = { sha: string };
type GithubContent = { content?: string; encoding?: string; sha: string };

async function github<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getGithubToken();
  const response = await fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "thully-gallery-admin",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `GitHub request failed (${response.status}) for ${path}: ${detail.slice(0, 240)}`,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function repoPath(suffix: string): string {
  return `/repos/${getGithubRepo()}${suffix}`;
}

async function getBranchSha(branch: string): Promise<string> {
  const ref = await github<GithubRef>(repoPath(`/git/ref/heads/${branch}`));
  return ref.object.sha;
}

async function readGalleryJson(branch: string): Promise<GalleryItem[]> {
  try {
    const file = await github<GithubContent>(
      repoPath(
        `/contents/${GALLERY_JSON_PATH}?ref=${encodeURIComponent(branch)}`,
      ),
    );
    const raw = decodeBase64(file.content || "");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GalleryItem[]) : [];
  } catch (error) {
    if (error instanceof Error && error.message.includes("(404)")) return [];
    throw error;
  }
}

function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64(content: Uint8Array | string): string {
  const bytes =
    typeof content === "string" ? new TextEncoder().encode(content) : content;
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

async function createBlob(content: Uint8Array | string): Promise<string> {
  const blob = await github<GithubBlob>(repoPath("/git/blobs"), {
    method: "POST",
    body: JSON.stringify({
      content: encodeBase64(content),
      encoding: "base64",
    }),
  });
  return blob.sha;
}

async function commitTree(options: {
  branch: string;
  message: string;
  files: {
    path: string;
    content?: Uint8Array | string;
    blobSha?: string;
    deleted?: boolean;
  }[];
}): Promise<void> {
  const parentSha = await getBranchSha(options.branch);
  const parent = await github<GithubCommit>(
    repoPath(`/git/commits/${parentSha}`),
  );

  const treeItems = [];
  for (const file of options.files) {
    if (file.deleted) {
      treeItems.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: null,
      });
      continue;
    }
    const sha = file.blobSha ?? (await createBlob(file.content ?? ""));
    treeItems.push({
      path: file.path,
      mode: "100644",
      type: "blob",
      sha,
    });
  }

  const tree = await github<GithubTree>(repoPath("/git/trees"), {
    method: "POST",
    body: JSON.stringify({
      base_tree: parent.tree.sha,
      tree: treeItems,
    }),
  });

  const commit = await github<GithubCommit>(repoPath("/git/commits"), {
    method: "POST",
    body: JSON.stringify({
      message: options.message,
      tree: tree.sha,
      parents: [parentSha],
    }),
  });

  await github(repoPath(`/git/refs/heads/${options.branch}`), {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });
}

function serializeGallery(items: GalleryItem[]): string {
  return `${JSON.stringify(items, null, 2)}\n`;
}

function mediaRepoPath(mediaUrl: string): string | null {
  if (!mediaUrl.startsWith("/gallery/")) return null;
  const relative = mediaUrl.slice(1);
  if (relative.includes("..")) return null;
  return `public/${relative}`;
}

async function commitToBranch(
  branch: string,
  mutate: (items: GalleryItem[]) => {
    items: GalleryItem[];
    files: {
      path: string;
      content?: Uint8Array | string;
      blobSha?: string;
      deleted?: boolean;
    }[];
    message: string;
  },
): Promise<GalleryItem[]> {
  const current = await readGalleryJson(branch);
  const next = mutate(current);
  await commitTree({
    branch,
    message: next.message,
    files: [
      ...next.files,
      { path: GALLERY_JSON_PATH, content: serializeGallery(next.items) },
    ],
  });
  return next.items;
}

export async function createGalleryMediaBlob(
  media: Uint8Array,
): Promise<string> {
  return createBlob(media);
}

export async function publishGalleryPosts(
  posts: { item: GalleryItem; blobSha: string; mediaPath: string }[],
): Promise<{ items: GalleryItem[]; syncedMain: boolean; warning?: string }> {
  const production = getProductionBranch();
  const ids = new Set(posts.map((post) => post.item.id));
  const message =
    posts.length === 1
      ? `Add gallery post: ${posts[0]?.item.title}`
      : `Add ${posts.length} gallery posts`;

  const items = await commitToBranch(production, (current) => ({
    items: [
      ...posts.map((post) => post.item),
      ...current.filter((entry) => !ids.has(entry.id)),
    ],
    files: posts.map((post) => ({
      path: post.mediaPath,
      blobSha: post.blobSha,
    })),
    message,
  }));

  const syncBranch = getSyncBranch();
  if (!syncBranch || syncBranch === production) {
    return { items, syncedMain: true };
  }

  try {
    await commitToBranch(syncBranch, (current) => ({
      items: [
        ...posts.map((post) => post.item),
        ...current.filter((entry) => !ids.has(entry.id)),
      ],
      files: posts.map((post) => ({
        path: post.mediaPath,
        blobSha: post.blobSha,
      })),
      message,
    }));
    return { items, syncedMain: true };
  } catch (error) {
    return {
      items,
      syncedMain: false,
      warning:
        error instanceof Error
          ? `Posted to ${production}, but syncing ${syncBranch} failed: ${error.message}`
          : `Posted to ${production}, but syncing ${syncBranch} failed.`,
    };
  }
}

export async function deleteGalleryPost(id: string): Promise<{
  items: GalleryItem[];
  syncedMain: boolean;
  warning?: string;
}> {
  const production = getProductionBranch();
  let removed: GalleryItem | undefined;

  const items = await commitToBranch(production, (current) => {
    removed = current.find((entry) => entry.id === id);
    if (!removed) {
      throw new Error("That gallery post was not found.");
    }
    const mediaPath = mediaRepoPath(removed.media);
    return {
      items: current.filter((entry) => entry.id !== id),
      files: mediaPath ? [{ path: mediaPath, deleted: true }] : [],
      message: `Delete gallery post: ${removed.title}`,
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
        message: `Delete gallery post: ${target?.title ?? id}`,
      };
    });
    return { items, syncedMain: true };
  } catch (error) {
    return {
      items,
      syncedMain: false,
      warning:
        error instanceof Error
          ? `Deleted on ${production}, but syncing ${syncBranch} failed: ${error.message}`
          : `Deleted on ${production}, but syncing ${syncBranch} failed.`,
    };
  }
}

export async function listGalleryPostsFromGithub(): Promise<GalleryItem[]> {
  return readGalleryJson(getProductionBranch());
}
