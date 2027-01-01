import {
  GALLERY_COOKIE,
  SESSION_TTL_SECONDS,
  getGalleryAdminPassword,
  isGalleryPostingConfigured,
} from "./galleryConfig.js";

async function sign(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let mismatch = a.length === b.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

export function passwordsMatch(input: string): boolean {
  const expected = getGalleryAdminPassword();
  if (!expected) return false;
  return safeEqual(input, expected);
}

export async function createSessionToken(): Promise<string> {
  const secret = getGalleryAdminPassword();
  const expires = String(Date.now() + SESSION_TTL_SECONDS * 1000);
  return `${expires}.${await sign(expires, secret)}`;
}

export async function isValidSessionToken(
  token: string | undefined,
): Promise<boolean> {
  if (!token || !isGalleryPostingConfigured()) return false;
  const [expires, signature] = token.split(".");
  if (!expires || !signature) return false;
  if (Number(expires) < Date.now()) return false;
  const expected = await sign(expires, getGalleryAdminPassword());
  return safeEqual(signature, expected);
}

export function readSessionCookie(
  cookieHeader: string | null,
): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${GALLERY_COOKIE}=`));
  return match
    ? decodeURIComponent(match.slice(GALLERY_COOKIE.length + 1))
    : undefined;
}

export function sessionCookieHeader(token: string, requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${GALLERY_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearSessionCookieHeader(requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `${GALLERY_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

export async function isAuthenticatedRequest(
  request: Request,
): Promise<boolean> {
  return isValidSessionToken(readSessionCookie(request.headers.get("cookie")));
}
