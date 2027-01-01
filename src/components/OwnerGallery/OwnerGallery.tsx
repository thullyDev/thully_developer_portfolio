import { useEffect, useState } from "react";
import type { GalleryCategory, GalleryItem } from "../../data/gallery";
import { trans500 } from "../../utilities/misc";
import { Icon } from "../Icon/Icon";

type SessionState = {
  configured: boolean;
  authenticated: boolean;
  missing: string[];
};

type DraftPost = {
  key: string;
  file: File;
  previewUrl: string;
  title: string;
  description: string;
  category: GalleryCategory;
  date: string;
  linkUrl: string;
  linkLabel: string;
};

const emptySession: SessionState = {
  configured: false,
  authenticated: false,
  missing: [],
};

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function defaultDescription(category: GalleryCategory): string {
  return category === "mechatronics" ? "Mechatronics build." : "Art piece.";
}

function makeDraft(file: File, category: GalleryCategory): DraftPost {
  const title = titleFromFilename(file.name) || "Untitled post";
  return {
    key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    previewUrl: URL.createObjectURL(file),
    title,
    description: defaultDescription(category),
    category,
    date: todayStamp(),
    linkUrl: "",
    linkLabel: "",
  };
}

export function OwnerGallery() {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [sharedCategory, setSharedCategory] = useState<GalleryCategory>("art");
  const [drafts, setDrafts] = useState<DraftPost[]>([]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("open-owner-gallery", onOpen);
    return () => window.removeEventListener("open-owner-gallery", onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    void refreshSession();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    return () => {
      drafts.forEach((draft) => URL.revokeObjectURL(draft.previewUrl));
    };
    // Revoke leftover previews only when the panel unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function refreshSession() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/gallery/session", {
        credentials: "same-origin",
      });
      const data = (await response.json()) as SessionState & { ok?: boolean };
      setSession({
        configured: Boolean(data.configured),
        authenticated: Boolean(data.authenticated),
        missing: data.missing ?? [],
      });
      if (data.authenticated) await loadPosts();
    } catch {
      setSession(null);
      setError("Could not reach the gallery posting service.");
    } finally {
      setLoading(false);
    }
  }

  async function loadPosts() {
    const response = await fetch("/api/gallery/posts", {
      credentials: "same-origin",
    });
    const data = (await response.json()) as {
      ok: boolean;
      items?: GalleryItem[];
      error?: string;
    };
    if (!response.ok || !data.ok) {
      setError(data.error || "Could not load your gallery posts.");
      return;
    }
    setItems(data.items ?? []);
  }

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/gallery/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not log in.");
        return;
      }
      setPassword("");
      setSession((current) =>
        current
          ? { ...current, authenticated: true }
          : { configured: true, authenticated: true, missing: [] },
      );
      await loadPosts();
    } catch {
      setError("Could not log in.");
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    await fetch("/api/gallery/session", {
      method: "DELETE",
      credentials: "same-origin",
    });
    setSession((current) =>
      current ? { ...current, authenticated: false } : current,
    );
    setItems([]);
  }

  function addFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const next = Array.from(fileList).map((file) =>
      makeDraft(file, sharedCategory),
    );
    setDrafts((current) => [...current, ...next].slice(0, 8));
  }

  function updateDraft(key: string, patch: Partial<DraftPost>) {
    setDrafts((current) =>
      current.map((draft) =>
        draft.key === key ? { ...draft, ...patch } : draft,
      ),
    );
  }

  function applySharedCategory(category: GalleryCategory) {
    setSharedCategory(category);
    setDrafts((current) =>
      current.map((draft) => ({
        ...draft,
        category,
        description:
          draft.description === defaultDescription(draft.category)
            ? defaultDescription(category)
            : draft.description,
      })),
    );
  }

  function removeDraft(key: string) {
    setDrafts((current) => {
      const target = current.find((draft) => draft.key === key);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((draft) => draft.key !== key);
    });
  }

  async function submitPosts(event: React.FormEvent) {
    event.preventDefault();
    if (drafts.length === 0) {
      setError("Choose one or more images, GIFs, or videos.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const posts = [];
      for (const draft of drafts) {
        const form = new FormData();
        form.set("media", draft.file);
        const uploadResponse = await fetch("/api/gallery/upload", {
          method: "POST",
          credentials: "same-origin",
          body: form,
        });
        const upload = (await uploadResponse.json()) as {
          ok: boolean;
          error?: string;
          blobSha?: string;
          ext?: string;
          mediaType?: string;
        };
        if (!uploadResponse.ok || !upload.ok || !upload.blobSha) {
          setError(upload.error || `Could not upload ${draft.file.name}.`);
          return;
        }
        posts.push({
          title: draft.title,
          description: draft.description,
          category: draft.category,
          date: draft.date,
          linkUrl: draft.linkUrl,
          linkLabel: draft.linkLabel,
          blobSha: upload.blobSha,
          ext: upload.ext,
          mediaType: upload.mediaType,
        });
      }

      const response = await fetch("/api/gallery/posts", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ posts }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        message?: string;
        warning?: string;
        items?: GalleryItem[];
      };
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not save the posts.");
        return;
      }
      drafts.forEach((draft) => URL.revokeObjectURL(draft.previewUrl));
      setDrafts([]);
      setItems(data.items ?? []);
      setNotice([data.message, data.warning].filter(Boolean).join(" "));
    } catch {
      setError("Could not save the posts.");
    } finally {
      setLoading(false);
    }
  }

  async function removePost(id: string) {
    if (!window.confirm("Delete this gallery post?")) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/gallery/posts?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          credentials: "same-origin",
        },
      );
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        message?: string;
        warning?: string;
        items?: GalleryItem[];
      };
      if (!response.ok || !data.ok) {
        setError(data.error || "Could not delete the post.");
        return;
      }
      setItems(data.items ?? []);
      setNotice([data.message, data.warning].filter(Boolean).join(" "));
    } catch {
      setError("Could not delete the post.");
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="glass-panel flex max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/10 shadow-glow sm:max-h-[90vh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              Gallery
            </p>
            <h2 className="text-lg font-bold text-gray-100">New posts</h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-300 transition hover:bg-white/5 hover:text-pink-400"
            aria-label="Close gallery posting"
          >
            <Icon icon="fa-solid fa-x" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-4 sm:px-5">
          {loading ? (
            <p className="mb-3 text-sm text-gray-400">Working…</p>
          ) : null}
          {error ? (
            <p className="mb-3 rounded-xl border border-pink-500/30 bg-pink-500/10 px-3 py-2 text-sm text-pink-200">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="mb-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-gray-200">
              {notice}
            </p>
          ) : null}

          {session && !session.configured ? (
            <div className="rounded-xl border border-white/10 bg-surface-card px-4 py-4 text-sm leading-relaxed text-gray-300">
              <p className="font-semibold text-gray-100">
                Posting is not set up yet.
              </p>
              <p className="mt-2">
                Add{" "}
                <span className="font-medium text-gray-100">
                  {session.missing.join(" and ") ||
                    "GALLERY_ADMIN_PASSWORD and GITHUB_TOKEN"}
                </span>{" "}
                in Vercel, then redeploy. Visitors can still browse the gallery.
              </p>
            </div>
          ) : session && !session.authenticated ? (
            <form className="flex flex-col gap-3" onSubmit={login}>
              <p className="text-sm text-gray-400">
                Owner login. Visitors can close this and keep browsing.
              </p>
              <label className="text-sm font-medium text-gray-200">
                Password
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-surface-card px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button
                type="submit"
                className={`min-h-11 rounded-xl bg-pink-500/20 px-4 py-3 text-sm font-semibold text-pink-200 ${trans500}`}
              >
                Unlock posting
              </button>
            </form>
          ) : session?.authenticated ? (
            <div className="flex flex-col gap-6">
              <form className="flex flex-col gap-3" onSubmit={submitPosts}>
                <label className="text-sm font-medium text-gray-200">
                  Images, GIFs, or videos
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                    onChange={(event) => {
                      addFiles(event.target.files);
                      event.target.value = "";
                    }}
                    className="mt-1 block w-full text-sm text-gray-300 file:mr-3 file:rounded-lg file:border-0 file:bg-pink-500/20 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-pink-200"
                  />
                </label>
                <p className="text-xs text-gray-500">
                  Select several files at once. Each file becomes its own post.
                  Maximum 4 MB per file, up to 8 posts.
                </p>

                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-gray-200">
                    Category for all
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(["art", "mechatronics"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => applySharedCategory(value)}
                        className={`min-h-11 rounded-xl px-3 py-2 text-sm font-semibold capitalize ${
                          sharedCategory === value
                            ? "bg-pink-500/15 text-pink-300"
                            : "bg-white/5 text-gray-400"
                        }`}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {drafts.map((draft, index) => (
                  <div
                    key={draft.key}
                    className="rounded-xl border border-white/10 bg-surface-card p-3"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-gray-100">
                        Post {index + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeDraft(draft.key)}
                        className="text-sm font-semibold text-pink-400"
                      >
                        Remove
                      </button>
                    </div>
                    {draft.file.type.startsWith("video/") ? (
                      <video
                        src={draft.previewUrl}
                        className="mb-3 max-h-40 w-full rounded-xl object-contain"
                        controls
                        playsInline
                      />
                    ) : (
                      <img
                        src={draft.previewUrl}
                        alt=""
                        className="mb-3 max-h-40 w-full rounded-xl object-contain"
                      />
                    )}
                    <label className="mb-3 block text-sm font-medium text-gray-200">
                      Title
                      <input
                        value={draft.title}
                        onChange={(event) =>
                          updateDraft(draft.key, { title: event.target.value })
                        }
                        className="mt-1 w-full rounded-xl border border-white/10 bg-surface px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                        maxLength={120}
                        required
                      />
                    </label>
                    <label className="mb-3 block text-sm font-medium text-gray-200">
                      Description
                      <textarea
                        value={draft.description}
                        onChange={(event) =>
                          updateDraft(draft.key, {
                            description: event.target.value,
                          })
                        }
                        className="mt-1 min-h-20 w-full rounded-xl border border-white/10 bg-surface px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                        maxLength={600}
                        required
                      />
                    </label>
                    <div className="mb-3 grid grid-cols-2 gap-2">
                      {(["art", "mechatronics"] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            updateDraft(draft.key, { category: value })
                          }
                          className={`min-h-11 rounded-xl px-3 py-2 text-sm font-semibold capitalize ${
                            draft.category === value
                              ? "bg-pink-500/15 text-pink-300"
                              : "bg-white/5 text-gray-400"
                          }`}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                    <label className="mb-3 block text-sm font-medium text-gray-200">
                      Date{" "}
                      <span className="font-normal text-gray-500">
                        (optional)
                      </span>
                      <input
                        type="date"
                        value={draft.date}
                        onChange={(event) =>
                          updateDraft(draft.key, { date: event.target.value })
                        }
                        className="mt-1 w-full rounded-xl border border-white/10 bg-surface px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                      />
                    </label>
                    <label className="mb-3 block text-sm font-medium text-gray-200">
                      Link{" "}
                      <span className="font-normal text-gray-500">
                        (optional)
                      </span>
                      <input
                        type="url"
                        value={draft.linkUrl}
                        onChange={(event) =>
                          updateDraft(draft.key, {
                            linkUrl: event.target.value,
                          })
                        }
                        placeholder="https://"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-surface px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                      />
                    </label>
                    <label className="block text-sm font-medium text-gray-200">
                      Link label{" "}
                      <span className="font-normal text-gray-500">
                        (optional)
                      </span>
                      <input
                        value={draft.linkLabel}
                        onChange={(event) =>
                          updateDraft(draft.key, {
                            linkLabel: event.target.value,
                          })
                        }
                        placeholder="Build log"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-surface px-3 py-3 text-base text-gray-100 outline-none focus:border-pink-500/50"
                      />
                    </label>
                  </div>
                ))}

                <button
                  type="submit"
                  disabled={drafts.length === 0}
                  className="min-h-11 rounded-xl bg-pink-500/20 px-4 py-3 text-sm font-semibold text-pink-200 disabled:opacity-50"
                >
                  {drafts.length > 1
                    ? `Publish ${drafts.length} posts`
                    : "Publish to gallery"}
                </button>
              </form>

              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-gray-100">
                    Your posts
                  </h3>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="text-sm font-semibold text-pink-400"
                  >
                    Log out
                  </button>
                </div>
                {items.length === 0 ? (
                  <p className="text-sm text-gray-400">No gallery posts yet.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface-card px-3 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-gray-100">
                            {item.title}
                          </p>
                          <p className="text-xs capitalize text-gray-500">
                            {item.category}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removePost(item.id)}
                          className="shrink-0 text-sm font-semibold text-pink-400"
                        >
                          Delete
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
