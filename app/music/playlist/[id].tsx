import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useMusic } from "../../../context/MusicContext";
import { useTheme } from "../../../context/ThemeContext";
import {
  addPlaylistChild,
  addTrackToPlaylist,
  deletePlaylist,
  deleteTrackFromLibrary,
  fetchMusicPlaylists,
  fetchPlaylistTracks,
  likeTrack,
  MusicPlaylist,
  MusicTrack,
  removePlaylistChild,
  removeTrackFromPlaylist,
  unlikeTrack,
  uploadMusicTrack,
  renamePlaylist,
} from "../../../utils/musicApi";
import SearchBar from "../../../components/SearchBar";
import { filterByQuery } from "../../../utils/search";

export default function PlaylistScreen() {
  const router = useRouter();
  const { id, name, official } = useLocalSearchParams<{
    id: string;
    name?: string;
    official?: string;
  }>();

  const { theme } = useTheme();
  const isDark = theme === "dark";
  const { current, playQueue } = useMusic();
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0 });


  const [loading, setLoading] = useState(true);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [children, setChildren] = useState<MusicPlaylist[]>([]);
  const [playable, setPlayable] = useState<MusicTrack[]>([]);
  const [playlist, setPlaylist] = useState<MusicPlaylist | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [canUpload, setCanUpload] = useState(false);
  const [canDeleteTrack, setCanDeleteTrack] = useState(false);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addTrack, setAddTrack] = useState<MusicTrack | null>(null);
  const [myLists, setMyLists] = useState<MusicPlaylist[]>([]);

  const [addPlOpen, setAddPlOpen] = useState(false);
  const [officialLists, setOfficialLists] = useState<MusicPlaylist[]>([]);

  const [actionTrack, setActionTrack] = useState<MusicTrack | null>(null);

  const [uploading, setUploading] = useState(false);
  const uploadControllerRef = useRef<AbortController | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

// filtered views — must come after tracks/children/playable are declared
  const visibleChildren = filterByQuery(children, searchQuery);
  const visibleTracks = filterByQuery(tracks, searchQuery);
  const visiblePlayable = filterByQuery(playable, searchQuery);

  const openRename = () => {
    setRenameValue(playlist?.name ?? name ?? "");
    setRenameOpen(true);
  };

const submitRename = async () => {
  const next = renameValue.trim();
  if (!next || renaming) return;
  if (next === (playlist?.name ?? name)) {
    setRenameOpen(false);
    return;
  }
  setRenaming(true);
  const r = await renamePlaylist(Number(id), next);
  setRenaming(false);
  if (!r.ok) {
    Alert.alert("Couldn't rename playlist", r.error);
    return;
  }
  setRenameOpen(false);
  load();
};

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetchPlaylistTracks(Number(id));
      setPlaylist(r.playlist);
      setTracks(r.tracks);
      setChildren(r.children);
      setPlayable(r.playable_tracks);
      setCanEdit(r.can_edit);
      setCanDelete(r.can_delete);
      // in load():
      setCanUpload(r.can_upload);
      setCanDeleteTrack(r.can_delete_track);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const openPicker = async (t: MusicTrack) => {
    setAddTrack(t);
    const r = await fetchMusicPlaylists();
    setMyLists(r.mine);
    setAddOpen(true);
  };

  const addToMyPlaylist = async (playlistId: number) => {
    if (!addTrack) return;
    const r = await addTrackToPlaylist(playlistId, addTrack.id);
    setAddOpen(false);
    setAddTrack(null);
    if (!r.ok) {
      Alert.alert("Couldn't add", r.error);
      return;
    }
    Alert.alert(
      r.already ? "Already there" : "Added",
      r.already
        ? "That song is already in the playlist."
        : "Song added to your playlist.",
    );
  };

  const openAddPlaylist = async () => {
    const r = await fetchMusicPlaylists();
    const existing = new Set(children.map((c) => c.id));
    setOfficialLists(
      r.official.filter((o) => o.id !== Number(id) && !existing.has(o.id)),
    );
    setAddPlOpen(true);
  };

  const addChild = async (childId: number) => {
    const r = await addPlaylistChild(Number(id), childId);
    setAddPlOpen(false);
    if (!r.ok) {
      Alert.alert("Couldn't add playlist", r.error);
      return;
    }
    Alert.alert(
      r.already ? "Already included" : "Added",
      r.already
        ? "That playlist is already inside this one."
        : "Playlist added.",
    );
    load();
  };

  const removeChild = async (childId: number) => {
    const ok = await removePlaylistChild(Number(id), childId);
    if (!ok) {
      Alert.alert("Couldn't remove", "Please try again.");
      return;
    }
    load();
  };

  const confirmDeletePlaylist = () => {
    Alert.alert(
      "Delete playlist",
      "This will delete the playlist. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const ok = await deletePlaylist(Number(id));
            if (!ok) {
              Alert.alert("Couldn't delete", "Please try again.");
              return;
            }
            router.back();
          },
        },
      ],
    );
  };

const pickAndUpload = async () => {
  if (uploading) return;

  const res = await DocumentPicker.getDocumentAsync({
    type: "audio/*",
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (res.canceled || !res.assets?.length) return;

  const assets = res.assets;
  const CONCURRENCY = 2;
  const controller = new AbortController();

  uploadControllerRef.current = controller;

  setUploading(true);
  setUploadProgress({ current: 0, total: assets.length });

  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  let cancelled = false;
  const errors: string[] = [];

  const queue = [...assets];
  let done = 0;
  const ALLOWED_EXT = ["mp3", "m4a", "aac", "wav", "ogg", "flac", "opus", "webm", "au"];

  const uploadOne = async (a: typeof assets[number]) => {
    if (controller.signal.aborted) {
      cancelled = true;
      return;
    }

    // --- NEW: block unsupported extensions before uploading ---
    const ext = (a.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      failed++;
      errors.push(`${a.name}: unsupported format (.${ext})`);
      done++;
      setUploadProgress((p) => ({ ...p, current: done }));
      return;
    }
    try {
      const r = await uploadMusicTrack(
        { uri: a.uri, name: a.name, type: a.mimeType || "audio/mpeg" },
        {
          title: a.name.replace(/\.[^.]+$/, ""),
          playlistId: Number(id),
        },
        controller.signal,
      );
      if (r.ok) {
        if (r.skipped) skipped++;
        else succeeded++;
      } else if (r.error === "Upload cancelled") {
        cancelled = true;
      } else {
        failed++;
        errors.push(`${a.name}: ${r.error || "failed"}`);
      }
    } catch (e: any) {
      if (e?.name === "AbortError") {
        cancelled = true;
      } else {
        failed++;
        errors.push(`${a.name}: ${e?.message || "failed"}`);
      }
    } finally {
      done++;
      // Functional update: avoids coalesced progress jumps with concurrency 2.
      setUploadProgress((p) => ({ ...p, current: done }));
    }
  };

  try {
    const workers = Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length && !controller.signal.aborted) {
        const next = queue.shift();
        if (!next) break;
        await uploadOne(next);
      }
    });
    await Promise.all(workers);

    // Refetch while overlay is still up (A + B fix).
    if (succeeded > 0 || skipped > 0) {
      await load();
    }
  } catch (e: any) {
    // Shouldn't happen — uploadOne catches everything. Guard anyway.
    failed++;
    errors.push(`Batch error: ${e?.message || "unknown"}`);
  } finally {
    uploadControllerRef.current = null;
    setUploading(false);
    setUploadProgress({ current: 0, total: 0 });
  }

  // Summary after overlay is gone (Alert must not be inside the modal).
  const parts: string[] = [];
  if (succeeded > 0) parts.push(`${succeeded} uploaded`);
  if (skipped > 0) parts.push(`${skipped} skipped (already in playlist)`);
  if (failed > 0) parts.push(`${failed} failed`);
  if (cancelled) parts.push("cancelled");

  if (failed === 0 && !cancelled) {
    Alert.alert(
      skipped > 0 ? "Upload finished" : "Uploaded",
      parts.join(", ") + ".",
    );
  } else {
    Alert.alert(
      "Upload finished",
      parts.join(", ") +
        (errors.length
          ? `\n\n${errors.slice(0, 3).join("\n")}${errors.length > 3 ? "\n…" : ""}`
          : ""),
    );
  }
};

  const toggleLike = async (t: MusicTrack) => {
    if (t.is_favorite) {
      await unlikeTrack(t.id);
    } else {
      await likeTrack(t.id);
    }
    load();
  };

  const confirmRemoveFromPlaylist = (t: MusicTrack) => {
    Alert.alert(
      "Remove from playlist",
      `Remove "${t.title}" from this playlist?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            const ok = await removeTrackFromPlaylist(Number(id), t.id);
            if (!ok) {
              Alert.alert("Couldn't remove", "Please try again.");
              return;
            }
            setActionTrack(null);
            load();
          },
        },
      ],
    );
  };

  const confirmDeleteFromLibrary = (t: MusicTrack) => {
    Alert.alert(
      "Delete track",
      `Permanently delete "${t.title}" from the library? This removes it from all playlists.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const ok = await deleteTrackFromLibrary(t.id);
            if (!ok) {
              Alert.alert("Couldn't delete", "Please try again.");
              return;
            }
            setActionTrack(null);
            load();
          },
        },
      ],
    );
  };

  const bg = isDark ? "#0F172A" : "#F8FAFC";
  const card = isDark ? "#1E293B" : "#FFFFFF";
  const border = isDark ? "#334155" : "#E2E8F0";
  const text = isDark ? "#F8FAFC" : "#0F172A";
  const muted = isDark ? "#94A3B8" : "#64748B";

  const isOfficial = playlist?.is_official || official === "1";
  const empty = visibleChildren.length === 0 && visibleTracks.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: bg, padding: 16 }}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={text} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: text }]} numberOfLines={1}>
          {playlist?.name ?? name ?? "Playlist"}
        </Text>
        {canEdit && (
          <TouchableOpacity onPress={openRename} style={{ marginRight: 10 }}>
            <Ionicons name="pencil-outline" size={24} color="#4F46E5" />
          </TouchableOpacity>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          {canEdit && !isOfficial && (
            <TouchableOpacity onPress={openAddPlaylist} disabled={uploading}>
              <Ionicons name="albums-outline" size={24} color="#4F46E5" />
            </TouchableOpacity>
          )}
          {canUpload && (
            <TouchableOpacity onPress={pickAndUpload} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator size="small" color="#4F46E5" />
              ) : (
                <Ionicons name="cloud-upload-outline" size={24} color="#4F46E5" />
              )}
            </TouchableOpacity>
          )}
          {canDelete && (
            <TouchableOpacity onPress={confirmDeletePlaylist}>
              <Ionicons name="trash-outline" size={24} color="#EF4444" />
            </TouchableOpacity>
          )}
          {!canEdit && !canDelete && <View style={{ width: 24 }} />}
        </View>
      </View>

      <Text style={[s.sub, { color: muted, marginBottom: 10 }]}>
        {playable.length} song{playable.length === 1 ? "" : "s"} •{" "}
        {children.length} playlist{children.length === 1 ? "" : "s"}
        {isOfficial ? " • Official" : ""}
      </Text>

      <SearchBar
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search tracks or artists…"
        isDark={isDark}
      />

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : empty ? (
        <View style={s.emptyWrap}>
          <Ionicons name="musical-notes-outline" size={50} color="#4F46E5" />
          <Text style={[s.emptyTitle, { color: text }]}>No tracks yet</Text>
          <Text style={[s.emptySub, { color: muted }]}>
            {isOfficial
              ? "Official playlists will be curated by the team."
              : "Add songs or include official playlists."}
          </Text>
        </View>
      ) : (
        <FlatList
          data={[
            ...visibleChildren.map((c) => ({ kind: "child" as const, c, key: `c-${c.id}` })),
            ...visibleTracks.map((t) => ({ kind: "track" as const, t, key: `t-${t.id}` })),
          ]}
          keyExtractor={(x) => x.key}
          contentContainerStyle={{ paddingBottom: 120 }}
          ListHeaderComponent={
            visibleChildren.length > 0 ? (
              <Text style={[s.section, { color: muted }]}>
                INCLUDED PLAYLISTS
              </Text>
            ) : null
          }
          renderItem={({ item }) => {
            if (item.kind === "child") {
              const c = item.c;
              return (
                <TouchableOpacity
                  style={[
                    s.row,
                    { backgroundColor: card, borderColor: border },
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/music/playlist/[id]",
                      params: { id: String(c.id), name: c.name, official: "1" },
                    })
                  }
                >
                  <Ionicons name="albums-outline" size={22} color="#4F46E5" />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[s.title, { color: text }]} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={[s.sub, { color: muted }]}>
                      {c.track_count} song{c.track_count === 1 ? "" : "s"} •
                      Official
                    </Text>
                  </View>
                  {canEdit && (
                    <TouchableOpacity
                      onPress={() => removeChild(c.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons
                        name="close-circle-outline"
                        size={22}
                        color="#EF4444"
                      />
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            }
            const t = item.t;
            const active = current?.id === t.id;
            const playIdx = Math.max(
              0,
              visiblePlayable.findIndex((p) => p.id === t.id),
            );
            return (
              <TouchableOpacity
                style={[
                  s.row,
                  {
                    backgroundColor: card,
                    borderColor: active ? "#4ecca3" : border,
                  },
                ]}
                onPress={() => playQueue(visiblePlayable, playIdx)}
                onLongPress={() => setActionTrack(t)}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[s.title, { color: active ? "#4ecca3" : text }]}
                    numberOfLines={1}
                  >
                    {t.title}
                  </Text>
                  <Text style={[s.sub, { color: muted }]} numberOfLines={1}>
                    {t.artist || "Unknown artist"}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => toggleLike(t)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ marginRight: 8 }}
                >
                  <Ionicons
                    name={t.is_favorite ? "heart" : "heart-outline"}
                    size={22}
                    color={t.is_favorite ? "#EF4444" : muted}
                  />
                </TouchableOpacity>
                {!isOfficial && (
                  <TouchableOpacity
                    onPress={() => openPicker(t)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name="add-circle-outline"
                      size={22}
                      color="#4F46E5"
                    />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Track action sheet (long-press) */}
      <Modal
        visible={!!actionTrack}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTrack(null)}
      >
        <TouchableOpacity
          style={s.overlay}
          activeOpacity={1}
          onPress={() => setActionTrack(null)}
        >
          <View style={[s.dialog, { backgroundColor: card }]}>
            <Text style={[s.dialogTitle, { color: text }]} numberOfLines={1}>
              {actionTrack?.title}
            </Text>
            <Text style={[s.sub, { color: muted, marginBottom: 10 }]}>
              {actionTrack?.artist || "Unknown artist"}
            </Text>

            {actionTrack && (
              <TouchableOpacity
                style={s.sheetRow}
                onPress={async () => {
                  const t = actionTrack;
                  setActionTrack(null);
                  await toggleLike(t);
                }}
              >
                <Ionicons
                  name={
                    actionTrack.is_favorite
                      ? "heart-dislike-outline"
                      : "heart-outline"
                  }
                  size={20}
                  color="#EF4444"
                />
                <Text style={[s.title, { color: text, marginLeft: 10 }]}>
                  {actionTrack.is_favorite ? "Unlike" : "Like"}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={s.sheetRow}
              onPress={() => {
                const t = actionTrack;
                setActionTrack(null);
                if (t) openPicker(t);
              }}
            >
              <Ionicons name="add-circle-outline" size={20} color="#4F46E5" />
              <Text style={[s.title, { color: text, marginLeft: 10 }]}>
                Add to playlist
              </Text>
            </TouchableOpacity>

            {canEdit && actionTrack && (
              <TouchableOpacity
                style={s.sheetRow}
                onPress={() => {
                  const t = actionTrack;
                  setActionTrack(null);
                  confirmRemoveFromPlaylist(t);
                }}
              >
                <Ionicons
                  name="remove-circle-outline"
                  size={20}
                  color="#F59E0B"
                />
                <Text style={[s.title, { color: text, marginLeft: 10 }]}>
                  Remove from this playlist
                </Text>
              </TouchableOpacity>
            )}

            {canEdit && (
              <TouchableOpacity
                style={s.sheetRow}
                onPress={() => {
                  const t = actionTrack;
                  setActionTrack(null);
                  if (t) confirmDeleteFromLibrary(t);
                }}
              >
                <Ionicons name="trash-outline" size={20} color="#EF4444" />
                <Text style={[s.title, { color: text, marginLeft: 10 }]}>
                  Delete from library
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={{ alignItems: "center", marginTop: 14 }}
              onPress={() => setActionTrack(null)}
            >
              <Text style={{ color: muted, fontWeight: "700" }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
  visible={renameOpen}
  transparent
  animationType="fade"
  onRequestClose={() => setRenameOpen(false)}
>
  <View style={s.overlay}>
    <View style={[s.dialog, { backgroundColor: card }]}>
      <Text style={[s.dialogTitle, { color: text }]}>Rename playlist</Text>
      <TextInput
        value={renameValue}
        onChangeText={setRenameValue}
        placeholder="Playlist name"
        placeholderTextColor={muted}
        maxLength={80}
        autoFocus
        style={[
          s.input,
          { color: text, borderColor: border, backgroundColor: bg },
        ]}
        onSubmitEditing={submitRename}
      />
      <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
        <TouchableOpacity
          style={[s.dialogBtn, { backgroundColor: border }]}
          onPress={() => setRenameOpen(false)}
          disabled={renaming}
        >
          <Text style={{ color: text, fontWeight: "700" }}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            s.dialogBtn,
            { backgroundColor: "#4F46E5" },
            (!renameValue.trim() || renaming) && { opacity: 0.5 },
          ]}
          disabled={!renameValue.trim() || renaming}
          onPress={submitRename}
        >
          {renaming ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "700" }}>Save</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  </View>
</Modal>

      {/* Add track to my playlist modal */}
      <Modal
        visible={addOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddOpen(false)}
      >
        <View style={s.overlay}>
          <View style={[s.dialog, { backgroundColor: card }]}>
            <Text style={[s.dialogTitle, { color: text }]}>
              Add to my playlist
            </Text>
            <Text style={[s.sub, { color: muted, marginBottom: 10 }]}>
              {addTrack?.title}
            </Text>

            {myLists.length === 0 ? (
              <Text style={[s.sub, { color: muted, paddingVertical: 10 }]}>
                You don’t have any playlists yet. Create one from the Music
                screen.
              </Text>
            ) : (
              myLists.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[s.pickRow, { borderColor: border }]}
                  onPress={() => addToMyPlaylist(p.id)}
                >
                  <Ionicons name="list" size={20} color="#4F46E5" />
                  <Text
                    style={[s.title, { color: text, marginLeft: 10 }]}
                    numberOfLines={1}
                  >
                    {p.name}
                  </Text>
                </TouchableOpacity>
              ))
            )}

            <TouchableOpacity
              style={{ alignItems: "center", marginTop: 14 }}
              onPress={() => setAddOpen(false)}
            >
              <Text style={{ color: muted, fontWeight: "700" }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add official playlist to this playlist modal */}
      <Modal
        visible={addPlOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddPlOpen(false)}
      >
        <View style={s.overlay}>
          <View style={[s.dialog, { backgroundColor: card }]}>
            <Text style={[s.dialogTitle, { color: text }]}>
              Include an official playlist
            </Text>

            {officialLists.length === 0 ? (
              <Text style={[s.sub, { color: muted, paddingVertical: 10 }]}>
                No official playlists available to add.
              </Text>
            ) : (
              officialLists.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[s.pickRow, { borderColor: border }]}
                  onPress={() => addChild(p.id)}
                >
                  <Ionicons name="albums-outline" size={20} color="#4F46E5" />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[s.title, { color: text }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={[s.sub, { color: muted }]}>
                      {p.track_count} song{p.track_count === 1 ? "" : "s"}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            )}

            <TouchableOpacity
              style={{ alignItems: "center", marginTop: 14 }}
              onPress={() => setAddPlOpen(false)}
            >
              <Text style={{ color: muted, fontWeight: "700" }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Uploading overlay */}
      <Modal
        visible={uploading}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          // Block Android back while uploading; confirm cancel instead.
          Alert.alert(
            "Cancel upload?",
            "Remaining files will be skipped.",
            [
              { text: "Keep uploading", style: "cancel" },
              {
                text: "Cancel",
                style: "destructive",
                onPress: () => uploadControllerRef.current?.abort(),
              },
            ],
          );
        }}
      >
        <View style={s.uploadOverlay}>
          <View style={[s.uploadCard, { backgroundColor: card }]}>
            <ActivityIndicator size="large" color="#4F46E5" />
            <Text style={[s.uploadTitle, { color: text }]}>
              {uploadProgress.total > 0
                ? `Uploading ${uploadProgress.current} of ${uploadProgress.total}`
                : "Preparing upload…"}
            </Text>
            {uploadProgress.total > 0 && (
              <>
                <Text style={[s.uploadSub, { color: muted }]}>
                  {Math.round((uploadProgress.current / uploadProgress.total) * 100)}% complete
                </Text>
                <View style={[s.progressTrack, { backgroundColor: border }]}>
                  <View
                    style={[
                      s.progressFill,
                      {
                        width: `${(uploadProgress.current / uploadProgress.total) * 100}%`,
                        backgroundColor: "#4F46E5",
                      },
                    ]}
                  />
                </View>
              </>
            )}
            <Text style={[s.uploadSub, { color: muted, marginTop: 4 }]}>
              Don't close the app
            </Text>
            <TouchableOpacity
              onPress={() => {
                Alert.alert(
                  "Cancel upload?",
                  "Remaining files will be skipped.",
                  [
                    { text: "Keep uploading", style: "cancel" },
                    {
                      text: "Cancel",
                      style: "destructive",
                      onPress: () => uploadControllerRef.current?.abort(),
                    },
                  ],
                );
              }}
              style={{ marginTop: 12, paddingVertical: 8, paddingHorizontal: 16 }}
            >
              <Text style={{ color: "#EF4444", fontWeight: "700" }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
    textAlign: "center",
    marginHorizontal: 8,
  },
  progressTrack: {
    width: "100%",
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginTop: 10,
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },
  input: {
  borderWidth: 1,
  borderRadius: 10,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: 15,
},
dialogBtn: {
  flex: 1,
  alignItems: "center",
  justifyContent: "center",
  borderRadius: 10,
  paddingVertical: 12,
},
  section: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginTop: 8,
    marginBottom: 8,
  },
  sub: { fontSize: 12, marginTop: 2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "700", fontSize: 15 },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800" },
  emptySub: { fontSize: 13, textAlign: "center" },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialog: { width: "100%", maxWidth: 380, borderRadius: 18, padding: 20 },
  dialogTitle: { fontSize: 18, fontWeight: "800", marginBottom: 4 },
  pickRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.25)",
  },
  uploadOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
    elevation: 100,
  },
  uploadCard: {
    paddingHorizontal: 28,
    paddingVertical: 22,
    borderRadius: 16,
    alignItems: "center",
    gap: 8,
    elevation: 8,
    minWidth: 220,
  },
  uploadTitle: { fontSize: 15, fontWeight: "800" },
  uploadSub: { fontSize: 12, textAlign: "center" },
});
