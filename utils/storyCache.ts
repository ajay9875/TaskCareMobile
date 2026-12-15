import { Directory, File, Paths } from "expo-file-system";

const dir = new Directory(Paths.cache, "stories");
const inflight = new Map<string, Promise<string | null>>();
let running = false;

function ensureDir() {
  try {
    if (!dir.exists) dir.create();
  } catch {}
}

/** Local file URI if this story is already downloaded, else null (sync). */
export function cachedUri(key?: string | null): string | null {
  if (!key) return null;
  try {
    const f = new File(dir, key);
    return f.exists && f.size > 0 ? f.uri : null;
  } catch {
    return null;
  }
}

/** Download one story to disk (no-op if cached or already downloading). */
export function prefetchStory(story: {
  key?: string;
  url?: string | null;
}): Promise<string | null> {
  const { key, url } = story ?? {};
  if (!key || !url) return Promise.resolve(null);

  const hit = cachedUri(key);
  if (hit) return Promise.resolve(hit);

  const existing = inflight.get(key);
  if (existing) return existing;

  ensureDir();
  const p = (async () => {
    const dest = new File(dir, key);
    try {
      const out = await File.downloadFileAsync(url, dest);
      return out.uri;
    } catch {
      try {
        if (dest.exists) dest.delete(); // remove partial file
      } catch {}
      return null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, p);
  return p;
}

/** Download every story in the background, then delete expired ones. */
export async function prefetchGroups(groups: any[]) {
  if (running) return; // avoid overlapping runs (chats screen polls)
  running = true;
  try {
    for (const g of groups ?? []) {
      for (const s of g.stories ?? []) {
        await prefetchStory(s);
      }
    }
    pruneStoryCache(groups);
  } finally {
    running = false;
  }
}

function pruneStoryCache(groups: any[]) {
  try {
    if (!dir.exists) return;
    const keep = new Set<string>();
    (groups ?? []).forEach((g) =>
      g.stories?.forEach((s: any) => keep.add(s.key)),
    );
    dir.list().forEach((item) => {
      if (item instanceof File && !keep.has(item.name)) {
        try {
          item.delete();
        } catch {}
      }
    });
  } catch {}
}
