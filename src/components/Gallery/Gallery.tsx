import { useEffect, useMemo, useState } from "react";
import {
  formatGalleryDate,
  type GalleryCategory,
  type GalleryItem,
} from "../../data/gallery";
import { trans500 } from "../../utilities/misc";
import { Icon } from "../Icon/Icon";
import { GalleryMedia } from "./GalleryMedia";
import type { GalleryFilter, GalleryProps } from "./types";

const filters: { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "art", label: "Art" },
  { id: "mechatronics", label: "Mechatronics" },
];

const categoryLabel: Record<GalleryCategory, string> = {
  art: "Art",
  mechatronics: "Mechatronics",
};

function isGalleryFilter(value: string | null): value is GalleryFilter {
  return value === "all" || value === "art" || value === "mechatronics";
}

function readFilterFromUrl(): GalleryFilter {
  if (typeof window === "undefined") return "all";
  const value = new URLSearchParams(window.location.search).get("filter");
  return isGalleryFilter(value) ? value : "all";
}

function writeFilterToUrl(filter: GalleryFilter) {
  const url = new URL(window.location.href);
  if (filter === "all") {
    url.searchParams.delete("filter");
  } else {
    url.searchParams.set("filter", filter);
  }
  window.history.replaceState({}, "", url);
}

function emptyMessage(filter: GalleryFilter): string {
  if (filter === "art") {
    return "No art posts yet. New drawings and manga-style pieces will show up here.";
  }
  if (filter === "mechatronics") {
    return "No mechatronics posts yet. Robot builds and electronics projects will show up here.";
  }
  return "No gallery posts yet. Check back soon.";
}

export function Gallery({ items }: GalleryProps) {
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    setFilter(readFilterFromUrl());
  }, []);

  const visibleItems = useMemo(() => {
    if (filter === "all") return items;
    return items.filter((item) => item.category === filter);
  }, [filter, items]);

  const activeIndex = visibleItems.findIndex((item) => item.id === activeId);
  const activeItem = activeIndex >= 0 ? visibleItems[activeIndex] : null;

  useEffect(() => {
    if (!activeItem) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveId(null);
        return;
      }
      if (event.key === "ArrowRight") {
        const next = visibleItems[(activeIndex + 1) % visibleItems.length];
        if (next) setActiveId(next.id);
      }
      if (event.key === "ArrowLeft") {
        const prev =
          visibleItems[
            (activeIndex - 1 + visibleItems.length) % visibleItems.length
          ];
        if (prev) setActiveId(prev.id);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeItem, activeIndex, visibleItems]);

  const applyFilter = (next: GalleryFilter) => {
    setFilter(next);
    setActiveId(null);
    writeFilterToUrl(next);
  };

  const showRelative = (direction: -1 | 1) => {
    if (!visibleItems.length || activeIndex < 0) return;
    const nextIndex =
      (activeIndex + direction + visibleItems.length) % visibleItems.length;
    const next = visibleItems[nextIndex];
    if (next) setActiveId(next.id);
  };

  return (
    <section className="gallery-con">
      <div
        className="gallery-filters glass-panel mb-6 grid grid-cols-3 gap-1 rounded-2xl p-1"
        role="tablist"
        aria-label="Filter gallery"
      >
        {filters.map(({ id, label }) => {
          const selected = filter === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`gallery-filter min-h-11 rounded-xl px-2 py-2 text-sm font-semibold transition sm:px-4 ${trans500} ${
                selected
                  ? "bg-pink-500/15 text-pink-300 shadow-glow"
                  : "text-gray-400 hover:bg-white/5 hover:text-pink-400"
              }`}
              onClick={() => applyFilter(id)}
            >
              {label}
            </button>
          );
        })}
      </div>

      <p className="sr-only" aria-live="polite">
        {visibleItems.length} {visibleItems.length === 1 ? "item" : "items"}{" "}
        shown
      </p>

      {visibleItems.length === 0 ? (
        <div className="gallery-empty glass-panel rounded-2xl px-5 py-12 text-center">
          <p className="text-base font-semibold text-gray-100">
            Nothing here yet
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-gray-400">
            {emptyMessage(filter)}
          </p>
        </div>
      ) : (
        <ul className="gallery-grid grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          {visibleItems.map((item) => (
            <li key={item.id}>
              <GalleryCard item={item} onOpen={() => setActiveId(item.id)} />
            </li>
          ))}
        </ul>
      )}

      {activeItem ? (
        <GalleryLightbox
          item={activeItem}
          hasSiblings={visibleItems.length > 1}
          onClose={() => setActiveId(null)}
          onPrev={() => showRelative(-1)}
          onNext={() => showRelative(1)}
        />
      ) : null}
    </section>
  );
}

function GalleryCard({
  item,
  onOpen,
}: {
  item: GalleryItem;
  onOpen: () => void;
}) {
  const dateLabel = formatGalleryDate(item.date);

  return (
    <article
      className={`gallery-card border-white/8 group flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-surface-card shadow-card transition hover:-translate-y-0.5 hover:border-pink-500/25 hover:shadow-glow ${trans500}`}
      onClick={onOpen}
    >
      <button
        type="button"
        onClick={onOpen}
        className="gallery-card-media relative block aspect-[4/3] w-full overflow-hidden bg-surface-raised text-left"
        aria-label={`Open ${item.title}`}
      >
        <GalleryMedia
          item={item}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
      </button>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-pink-500/10 px-2 py-0.5 text-xs font-semibold text-accent">
            {categoryLabel[item.category]}
          </span>
          {dateLabel ? (
            <span className="text-xs text-gray-500">{dateLabel}</span>
          ) : null}
        </div>
        <h2 className="mb-2 text-lg font-bold tracking-tight text-gray-100 group-hover:text-pink-400">
          {item.title}
        </h2>
        <p className="mb-4 flex-1 text-sm leading-relaxed text-gray-400">
          {item.description}
        </p>
        {item.link ? (
          <a
            href={item.link.url}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="mt-auto inline-flex items-center gap-2 text-sm font-semibold text-pink-400 underline-offset-4 hover:underline"
          >
            {item.link.label}
            <Icon icon="fas fa-arrow-up-right-from-square" />
          </a>
        ) : null}
      </div>
    </article>
  );
}

function GalleryLightbox({
  item,
  hasSiblings,
  onClose,
  onPrev,
  onNext,
}: {
  item: GalleryItem;
  hasSiblings: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const dateLabel = formatGalleryDate(item.date);

  return (
    <div
      className="gallery-lightbox fixed inset-0 z-[60] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-lightbox-title"
      onClick={onClose}
    >
      <div
        className="glass-panel relative flex max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-white/10 shadow-glow sm:max-h-[90vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            {categoryLabel[item.category]}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-300 transition hover:bg-white/5 hover:text-pink-400"
            aria-label="Close gallery item"
          >
            <Icon icon="fa-solid fa-x" />
          </button>
        </div>
        <div className="relative bg-black/40">
          <GalleryMedia
            item={item}
            controls
            className="mx-auto max-h-[50vh] w-full object-contain sm:max-h-[58vh]"
          />
          {hasSiblings ? (
            <>
              <button
                type="button"
                onClick={onPrev}
                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-gray-100 transition hover:bg-black/75 hover:text-pink-300"
                aria-label="Previous gallery item"
              >
                <Icon icon="fas fa-chevron-left" />
              </button>
              <button
                type="button"
                onClick={onNext}
                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-gray-100 transition hover:bg-black/75 hover:text-pink-300"
                aria-label="Next gallery item"
              >
                <Icon icon="fas fa-chevron-right" />
              </button>
            </>
          ) : null}
        </div>
        <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <h2
            id="gallery-lightbox-title"
            className="text-xl font-bold tracking-tight text-gray-100"
          >
            {item.title}
          </h2>
          {dateLabel ? (
            <p className="mt-1 text-xs text-gray-500">{dateLabel}</p>
          ) : null}
          <p className="mt-3 text-sm leading-relaxed text-gray-400">
            {item.description}
          </p>
          {item.link ? (
            <a
              href={item.link.url}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-pink-400 underline-offset-4 hover:underline"
            >
              {item.link.label}
              <Icon icon="fas fa-arrow-up-right-from-square" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
