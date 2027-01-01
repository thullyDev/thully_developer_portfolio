<h1 align="center">Thully Developer Portfolio</h1>

Frontend portfolio built with **Astro**, **React**, and **Tailwind**. Profile copy lives in `src/data/siteData.json`; projects are loaded from the public GitHub API at build time. Gallery posts live in `src/data/gallery.json`.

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

| Variable                 | Required    | Default                                |
| ------------------------ | ----------- | -------------------------------------- |
| `GITHUB_USER`            | No          | `thullyDev`                            |
| `GALLERY_ADMIN_PASSWORD` | For posting | unset                                  |
| `GITHUB_TOKEN`           | For posting | unset                                  |
| `GITHUB_REPO`            | No          | `thullyDev/thully_developer_portfolio` |
| `GALLERY_GITHUB_BRANCH`  | No          | `vercel`                               |
| `GALLERY_SYNC_BRANCH`    | No          | `main`                                 |

Edit **`src/data/siteData.json`** to change bio, links, and images without a backend.

## Gallery

Art and mechatronics posts live in **`src/data/gallery.json`**. Media files go in **`public/gallery/`**.

Visitors can filter the gallery with **All**, **Art**, and **Mechatronics**. An empty category shows a short empty-state message.

### Post from the site

1. Open the live site and tap or click the profile picture.
2. Enter the owner password.
3. Choose one or more images, GIFs, or videos (up to 4 MB each, up to 8 at a time). Each file becomes its own post, with a prefilled title, description, and date. Set one category for all of them, or change a single post. Links are optional.
4. Publish once. The posts are written in one commit to the `vercel` branch, `main` is kept in sync, and the gallery updates after a single Vercel redeploy.

The same owner panel can delete a post.

Until `GALLERY_ADMIN_PASSWORD` and `GITHUB_TOKEN` are set in Vercel, the profile picture still opens the panel, but it shows that posting is not set up yet. Visitors cannot publish.

### Add a post by hand

1. Put the image, GIF, or video in `public/gallery/` (for example `public/gallery/my-piece.jpg`).
2. Add an object to **`src/data/gallery.json`**:

```json
{
  "id": "my-piece",
  "title": "My piece",
  "description": "A short note about the work.",
  "category": "art",
  "media": "/gallery/my-piece.jpg",
  "date": "2026-05-01",
  "link": { "url": "https://github.com/thullyDev/...", "label": "Build log" }
}
```

`category` must be `"art"` or `"mechatronics"`. `date` and `link` are optional.

3. Save, then rebuild or redeploy.

## Vercel environment variables

In the Vercel project: **Settings → Environment Variables**. Add them for Production (and Preview if you want posting there too), then redeploy.

| Name                     | Where to get the value                                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GALLERY_ADMIN_PASSWORD` | Choose a password only the owner knows.                                                                                                                                                                    |
| `GITHUB_TOKEN`           | GitHub → Settings → Developer settings → Fine-grained tokens. Create a token limited to `thullyDev/thully_developer_portfolio` with **Contents: Read and write**. Metadata read is included automatically. |

Optional: `GITHUB_REPO`, `GALLERY_GITHUB_BRANCH` (production branch, default `vercel`), `GALLERY_SYNC_BRANCH` (default `main`).

## Deploy

Production deploys from the `vercel` branch. The GitHub token needs permission to commit gallery media and `src/data/gallery.json` to that branch and to `main`.
