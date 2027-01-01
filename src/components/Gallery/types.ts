import type { GalleryItem } from "../../data/gallery";

export type GalleryFilter = "all" | "art" | "mechatronics";

export type GalleryProps = {
  items: GalleryItem[];
};
