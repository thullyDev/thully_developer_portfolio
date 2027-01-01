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
  media: string;
  mediaType?: GalleryMediaType;
  poster?: string;
  date?: string;
  link?: GalleryLink;
};
