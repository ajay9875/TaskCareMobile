const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

export type MusicTrack = {
  id: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  duration_seconds?: number | null;
  url: string;
  is_favorite?: boolean;
};

export type MusicPlaylist = {
  id: number;
  name: string;
  description: string;
  is_official: boolean;
  owner_id: number;
  track_count: number;
  playlist_count?: number;
};

export async function fetchMusicTracks(q = ""): Promise<MusicTrack[]> {
  const url = q
    ? `${API_BASE}/music/tracks?q=${encodeURIComponent(q)}`
    : `${API_BASE}/music/tracks`;
  const res = await fetch(url, { credentials: "include" });
  const data = await res.json().catch(() => ({}));
  return data.tracks ?? [];
}

export async function fetchMusicPlaylists(): Promise<{
  official: MusicPlaylist[];
  mine: MusicPlaylist[];
  is_admin: boolean;
}> {
  const res = await fetch(`${API_BASE}/music/playlists`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Server returned ${res.status}`);
  const data = await res.json().catch(() => ({}));
  return {
    official: data.official ?? [],
    mine: data.mine ?? [],
    is_admin: !!data.is_admin,
  };
}

export async function renamePlaylist(
  playlistId: number,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${API_BASE}/music/playlists/${playlistId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data.error || "Failed to rename" };
  return { ok: true };
}

export async function fetchPlaylistTracks(playlistId: number): Promise<{
  playlist: MusicPlaylist | null;
  can_edit: boolean;
  can_delete: boolean;
  can_upload: boolean;
  can_delete_track: boolean;
  tracks: MusicTrack[];
  children: MusicPlaylist[];
  playable_tracks: MusicTrack[];
}> {
  const res = await fetch(`${API_BASE}/music/playlists/${playlistId}`, {
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  return {
    playlist: data.playlist ?? null,
    can_edit: !!data.can_edit,
    can_delete: !!data.can_delete,
    can_upload: !!data.can_upload,
    can_delete_track: !!data.can_delete_track,
    tracks: data.tracks ?? [],
    children: data.children ?? [],
    playable_tracks: data.playable_tracks ?? data.tracks ?? [],
  };
}

export async function addPlaylistChild(
  parentId: number,
  childId: number,
): Promise<{ ok: boolean; already?: boolean; error?: string }> {
  const res = await fetch(`${API_BASE}/music/playlists/${parentId}/children`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ child_id: childId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    return { ok: false, error: data.error || "Failed to add playlist" };
  return { ok: true, already: !!data.already };
}

export async function removePlaylistChild(
  parentId: number,
  childId: number,
): Promise<boolean> {
  const res = await fetch(
    `${API_BASE}/music/playlists/${parentId}/children/${childId}`,
    { method: "DELETE", credentials: "include" },
  );
  return res.ok;
}

export async function createPlaylist(
  name: string,
  official = false,
): Promise<{ ok: boolean; playlist?: MusicPlaylist; error?: string }> {
  const res = await fetch(`${API_BASE}/music/playlists`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, official }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    return { ok: false, error: data.error || "Failed to create playlist" };
  return { ok: true, playlist: data.playlist };
}

export async function addTrackToPlaylist(
  playlistId: number,
  trackId: number,
): Promise<{ ok: boolean; already?: boolean; error?: string }> {
  const res = await fetch(`${API_BASE}/music/playlists/${playlistId}/tracks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ track_id: trackId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: data.error || "Failed to add track" };
  return { ok: true, already: !!data.already };
}

export async function deletePlaylist(playlistId: number): Promise<boolean> {
  const res = await fetch(`${API_BASE}/music/playlists/${playlistId}`, {
    method: "DELETE",
    credentials: "include",
  });
  return res.ok;
}

import { File } from "expo-file-system";

// ---- FIXED: meta type widened to match every field the body reads ----
export type UploadMusicMeta = {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  duration?: number;
  playlistId?: number;
};

export async function uploadMusicTrack(
  file: { uri: string; name: string; type: string },
  meta: UploadMusicMeta,
  signal?: AbortSignal,
): Promise<{
  ok: boolean;
  error?: string;
  track?: MusicTrack;
  addedToPlaylist?: boolean;
  skipped?: boolean;
  reason?: string;
}> {
  const form = new FormData();

  // Expo's fetch requires a File/Blob-like object, not { uri, name, type }.
  // `File` from expo-file-system implements bytes() and passes FormData validation.
  const expoFile = new File(file.uri);
  form.append("file", expoFile, file.name);

  if (meta.title) form.append("title", meta.title);
  if (meta.artist) form.append("artist", meta.artist);
  if (meta.album) form.append("album", meta.album);
  if (meta.genre) form.append("genre", meta.genre);
  if (meta.duration != null)
    form.append("duration", String(Math.round(meta.duration)));
  if (meta.playlistId != null)
    form.append("playlist_id", String(meta.playlistId));

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/music/tracks/upload`, {
      method: "POST",
      credentials: "include",
      body: form,
      signal,
    });
  } catch (e: any) {
    if (e?.name === "AbortError") {
      return { ok: false, error: "Upload cancelled" };
    }
    return { ok: false, error: e?.message || "Network error during upload" };
  }

  // Parse body defensively: some proxies return HTML on 413/502.
  const text = await res.text().catch(() => "");
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    return {
      ok: false,
      error: data.error || `Upload failed (HTTP ${res.status})`,
    };
  }

  return {
    ok: true,
    track: data.track,
    addedToPlaylist: !!data.added_to_playlist,
    skipped: !!data.skipped,
    reason: data.reason,
  };
}

export async function likeTrack(trackId: number): Promise<boolean> {
  const res = await fetch(`${API_BASE}/music/tracks/${trackId}/like`, {
    method: "POST",
    credentials: "include",
  });
  return res.ok;
}

export async function unlikeTrack(trackId: number): Promise<boolean> {
  const res = await fetch(`${API_BASE}/music/tracks/${trackId}/like`, {
    method: "DELETE",
    credentials: "include",
  });
  return res.ok;
}

export async function markTrackCompleted(trackId: number): Promise<boolean> {
  const res = await fetch(`${API_BASE}/music/tracks/${trackId}/completed`, {
    method: "POST",
    credentials: "include",
  });
  return res.ok;
}

export async function removeTrackFromPlaylist(
  playlistId: number,
  trackId: number,
): Promise<boolean> {
  const res = await fetch(
    `${API_BASE}/music/playlists/${playlistId}/tracks/${trackId}`,
    { method: "DELETE", credentials: "include" },
  );
  return res.ok;
}

export async function deleteTrackFromLibrary(
  trackId: number,
): Promise<boolean> {
  const res = await fetch(`${API_BASE}/music/tracks/${trackId}`, {
    method: "DELETE",
    credentials: "include",
  });
  return res.ok;
}

export function absoluteStreamUrl(track: MusicTrack): string {
  if (/^https?:\/\//i.test(track.url)) return track.url;
  // API_BASE ends with "/api", and track.url starts with "/api/...".
  // Strip the leading "/api" so we don't produce "/api/api/...".
  const path = track.url.replace(/^\/api(?=\/)/, "");
  return `${API_BASE}${path}`;
}
