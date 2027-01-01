export const GALLERY_COOKIE = "gallery_owner";
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const ALLOWED_MEDIA: Record<
  string,
  { ext: string; mediaType: "image" | "gif" | "video" }
> = {
  "image/jpeg": { ext: "jpg", mediaType: "image" },
  "image/png": { ext: "png", mediaType: "image" },
  "image/webp": { ext: "webp", mediaType: "image" },
  "image/gif": { ext: "gif", mediaType: "gif" },
  "video/mp4": { ext: "mp4", mediaType: "video" },
  "video/webm": { ext: "webm", mediaType: "video" },
};

function readEnv(name: string): string {
  const runtime = globalThis as {
    process?: { env?: Record<string, string | undefined> };
  };
  const fromProcess = runtime.process?.env?.[name];
  const meta = (import.meta as { env?: Record<string, string | undefined> }).env;
  const fromMeta = meta?.[name];
  return (fromProcess || fromMeta || "").trim();
}

export function getGalleryAdminPassword(): string {
  return readEnv("GALLERY_ADMIN_PASSWORD");
}

export function getGithubToken(): string {
  return readEnv("GITHUB_TOKEN") || readEnv("GALLERY_GITHUB_TOKEN");
}

export function getGithubRepo(): string {
  return readEnv("GITHUB_REPO") || "thullyDev/thully_developer_portfolio";
}

export function getProductionBranch(): string {
  return readEnv("GALLERY_GITHUB_BRANCH") || "vercel";
}

export function getSyncBranch(): string {
  return readEnv("GALLERY_SYNC_BRANCH") || "main";
}

export function getMissingGallerySecrets(): string[] {
  const missing: string[] = [];
  if (!getGalleryAdminPassword()) missing.push("GALLERY_ADMIN_PASSWORD");
  if (!getGithubToken()) missing.push("GITHUB_TOKEN");
  return missing;
}

export function isGalleryPostingConfigured(): boolean {
  return getMissingGallerySecrets().length === 0;
}
