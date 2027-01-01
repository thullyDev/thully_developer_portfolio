import galleryData from "./gallery.json";

export type GalleryCategory = "art" | "mechatronics";

export type GalleryMediaType = "image" | "gif" | "video";

export type GalleryLink = {
  url: string;
  label: string;
};

export type GalleryItem = {
  id: string;
  title: string;
  description: string;
  category: GalleryCategory;
  /** Path under `public/`, for example `/gallery/my-piece.jpg`. */
  media: string;
  /** Optional. Inferred from the file extension when omitted. */
  mediaType?: GalleryMediaType;
  /** Optional poster image for videos. */
  poster?: string;
  /** Optional ISO date (`YYYY-MM-DD`) or any display-ready date string. */
  date?: string;
  link?: GalleryLink;
};

/**
 * Gallery posts. The owner posting form updates `gallery.json`.
 * You can also add a post by hand: drop the media file in `public/gallery/`
 * and add an object to that JSON array.
 */
export const galleryItems: GalleryItem[] = galleryData as GalleryItem[];

export function resolveMediaType(item: GalleryItem): GalleryMediaType {
  if (item.mediaType) return item.mediaType;

  const path = item.media.split("?")[0]?.toLowerCase() ?? "";
  if (
    path.endsWith(".mp4") ||
    path.endsWith(".webm") ||
    path.endsWith(".ogg")
  ) {
    return "video";
  }
  if (path.endsWith(".gif")) return "gif";
  return "image";
}

export function formatGalleryDate(date?: string): string | null {
  if (!date?.trim()) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const parsed = isoMatch
    ? new Date(
        Number(isoMatch[1]),
        Number(isoMatch[2]) - 1,
        Number(isoMatch[3]),
      )
    : new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;

  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
