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
 * Gallery posts. Add a new object here after dropping the media file in
 * `public/gallery/`. Keep placeholder items until real work is ready.
 */
export const galleryItems: GalleryItem[] = [
  {
    id: "placeholder-art-manga-panel",
    title: "Placeholder: manga panel",
    description:
      "Placeholder description — replace this with a short note about the manga-style piece.",
    category: "art",
    media: "/gallery/placeholder-art-manga-panel.svg",
    date: "2026-01-01",
  },
  {
    id: "placeholder-art-character-sketch",
    title: "Placeholder: character sketch",
    description:
      "Placeholder description — replace this with the story, tools, or process behind the sketch.",
    category: "art",
    media: "/gallery/placeholder-art-character-sketch.svg",
    date: "2026-02-14",
    link: {
      url: "https://github.com/thullyDev",
      label: "Placeholder link",
    },
  },
  {
    id: "placeholder-art-ink-study",
    title: "Placeholder: ink study",
    description:
      "Placeholder description — replace this with details about the linework or study.",
    category: "art",
    media: "/gallery/placeholder-art-ink-study.svg",
  },
  {
    id: "placeholder-mech-robot-arm",
    title: "Placeholder: robot arm",
    description:
      "Placeholder description — replace this with a short build summary for the mechanism.",
    category: "mechatronics",
    media: "/gallery/placeholder-mech-robot-arm.svg",
    date: "2026-03-08",
    link: {
      url: "https://github.com/thullyDev",
      label: "Placeholder GitHub",
    },
  },
  {
    id: "placeholder-mech-sensor-rig",
    title: "Placeholder: sensor rig",
    description:
      "Placeholder description — replace this with notes on the electronics, sensors, or firmware.",
    category: "mechatronics",
    media: "/gallery/placeholder-mech-sensor-rig.svg",
    date: "2026-04-20",
    link: {
      url: "https://github.com/thullyDev",
      label: "Placeholder build log",
    },
  },
  {
    id: "placeholder-mech-chassis",
    title: "Placeholder: rover chassis",
    description:
      "Placeholder description — replace this with the chassis, drive, or robotics project write-up.",
    category: "mechatronics",
    media: "/gallery/placeholder-mech-chassis.svg",
  },
];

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
