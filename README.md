<h1 align="center">Thully Developer Portfolio</h1>

Frontend-only portfolio built with **Astro**, **React**, and **Tailwind**. Profile copy lives in `src/data/siteData.json`; projects are loaded from the public GitHub API at build time.

## Run locally

```bash
cd thully_developer_portfolio
npm install
npm run dev
```

Open the URL shown in the terminal (usually `http://localhost:4321`).

## Build

```bash
npm run build
npm run preview
```

## Configuration

| Variable      | Required | Default     |
| ------------- | -------- | ----------- |
| `GITHUB_USER` | No       | `thullyDev` |

Edit **`src/data/siteData.json`** to change bio, links, and images without a backend.

## Gallery

Art and mechatronics posts live in **`src/data/gallery.ts`**. Media files go in **`public/gallery/`**.

To add a post:

1. Put the image, GIF, or video in `public/gallery/` (for example `public/gallery/my-piece.jpg`).
2. Add an object to the `galleryItems` array in `src/data/gallery.ts`:

```ts
{
  id: "my-piece",
  title: "My piece",
  description: "A short note about the work.",
  category: "art", // or "mechatronics"
  media: "/gallery/my-piece.jpg",
  // optional:
  // mediaType: "image" | "gif" | "video",
  // poster: "/gallery/my-piece-poster.jpg",
  // date: "2026-05-01",
  // link: { url: "https://github.com/thullyDev/...", label: "Build log" },
}
```

3. Save, then rebuild or redeploy. Replace or remove the placeholder items when real posts are ready.

Visitors can filter the gallery with **All**, **Art**, and **Mechatronics**. An empty category shows a short empty-state message.

## Deploy

Static output (`dist/`) works on Vercel, Netlify, GitHub Pages, or any static host. No Redis, MongoDB, or API server required.
