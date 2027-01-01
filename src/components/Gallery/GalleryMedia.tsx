import { resolveMediaType, type GalleryItem } from "../../data/gallery";

type GalleryMediaProps = {
  item: GalleryItem;
  className?: string;
  controls?: boolean;
  autoPlay?: boolean;
};

export function GalleryMedia({
  item,
  className = "",
  controls = false,
  autoPlay = false,
}: GalleryMediaProps) {
  const mediaType = resolveMediaType(item);

  if (mediaType === "video") {
    return (
      <video
        className={className}
        src={item.media}
        poster={item.poster}
        controls={controls}
        muted={!controls}
        playsInline
        autoPlay={autoPlay}
        loop={!controls}
        preload="metadata"
      >
        Your browser does not support this video.
      </video>
    );
  }

  return (
    <img
      className={className}
      src={item.media}
      alt={item.title}
      loading="lazy"
      decoding="async"
    />
  );
}
