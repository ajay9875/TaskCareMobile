import { Ionicons } from "@expo/vector-icons";
import NetInfo from "@react-native-community/netinfo";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import SearchBar from "../../components/SearchBar";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import {
  createPlaylist,
  fetchMusicPlaylists,
  MusicPlaylist,
} from "../../utils/musicApi";
import { filterByQuery } from "../../utils/search";

export default function MusicScreen() {
  const { isLoggedIn } = useAuth();
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [loading, setLoading] = useState(true);
  const [official, setOfficial] = useState<MusicPlaylist[]>([]);
  const [mine, setMine] = useState<MusicPlaylist[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [errorType, setErrorType] = useState<"offline" | "server" | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const visibleOfficial = filterByQuery(official, searchQuery);
  const visibleMine = filterByQuery(mine, searchQuery);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorType(null);
    try {
      const net = await NetInfo.fetch();
      if (net.isConnected === false || net.isInternetReachable === false) {
        setErrorType("offline");
        return;
      }

      const res = await fetchMusicPlaylists();
      const officialIds = new Set(res.official.map((p) => p.id));
      setOfficial(res.official);

      const filteredMine = res.mine.filter((p) => !officialIds.has(p.id));
      const LOVED = "loved tracks";
      filteredMine.sort((a, b) => {
        const aName = (a.name || "").trim().toLowerCase();
        const bName = (b.name || "").trim().toLowerCase();
        const aIsLoved = aName === LOVED;
        const bIsLoved = bName === LOVED;
        if (aIsLoved && !bIsLoved) return -1;
        if (bIsLoved && !aIsLoved) return 1;
        return 0;
      });

      setMine(filteredMine);
      setIsAdmin(res.is_admin);
    } catch (e) {
      setErrorType("server");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!isLoggedIn) {
        // Global access-denied dialog already handles messaging (authAlerts / AuthDialog)
        router.replace("/login?sessionExpired=true");
        return;
      }
      load();
    }, [isLoggedIn, router, load]),
  );

  if (!isLoggedIn) return null;

  const bg = isDark ? "#0F172A" : "#F8FAFC";
  const card = isDark ? "#1E293B" : "#FFFFFF";
  const border = isDark ? "#334155" : "#E2E8F0";
  const text = isDark ? "#F8FAFC" : "#0F172A";
  const muted = isDark ? "#94A3B8" : "#64748B";

  const openCreate = () => {
    setNewName("");
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    const r = await createPlaylist(name);
    setCreating(false);
    if (!r.ok) {
      Alert.alert("Couldn't create playlist", r.error);
      return;
    }
    setNewName("");
    setCreateOpen(false);
    load();
  };

  const handleCreateOfficial = async () => {
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    const r = await createPlaylist(name, true);
    setCreating(false);
    if (!r.ok) {
      Alert.alert("Couldn't create official playlist", r.error);
      return;
    }
    setNewName("");
    setCreateOpen(false);
    load();
  };

  const openPlaylist = (p: MusicPlaylist) => {
    router.push({
      pathname: "/music/playlist/[id]",
      params: {
        id: String(p.id),
        name: p.name,
        official: p.is_official ? "1" : "0",
      },
    });
  };

  const Row = ({ p }: { p: MusicPlaylist }) => (
    <TouchableOpacity
      style={[s.row, { backgroundColor: card, borderColor: border }]}
      activeOpacity={0.8}
      onPress={() => openPlaylist(p)}
    >
      <View
        style={[
          s.cover,
          { backgroundColor: p.is_official ? "#4F46E5" : "#DB2777" },
        ]}
      >
        <Ionicons
          name={p.is_official ? "musical-notes" : "heart"}
          size={22}
          color="#fff"
        />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={[s.title, { color: text }]} numberOfLines={1}>
          {p.name}
        </Text>
        <Text style={[s.sub, { color: muted }]}>
          {p.track_count} song{p.track_count === 1 ? "" : "s"}
          {(p.playlist_count ?? 0) > 0
            ? ` • ${p.playlist_count} playlist${p.playlist_count === 1 ? "" : "s"}`
            : ""}
          {p.is_official ? " • Official" : ""}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={muted} />
    </TouchableOpacity>
  );

  const hasAnyPlaylist = official.length + mine.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: bg, padding: 16 }}>
      {errorType ? (
        <View style={s.emptyWrap}>
          <Ionicons
            name={
              errorType === "offline"
                ? "wifi-off-outline"
                : "cloud-alert-outline"
            }
            size={56}
            color={errorType === "offline" ? "#ff6b35" : "#fbbf24"}
          />
          <Text style={[s.emptyTitle, { color: text }]}>
            {errorType === "offline"
              ? "No Internet Connection"
              : "Service Temporarily Unavailable"}
          </Text>
          <Text style={[s.emptySub, { color: muted }]}>
            {errorType === "offline"
              ? "Your device is offline. Check your connection and try again."
              : "We couldn't reach the server. Please try again later."}
          </Text>
          <TouchableOpacity
            style={[s.newBtn, { paddingHorizontal: 18, paddingVertical: 10 }]}
            onPress={load}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Ionicons name="refresh" size={16} color="#fff" />
                <Text style={s.newBtnText}>Try Again</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color="#4F46E5" />
      ) : !hasAnyPlaylist ? (
        <View style={s.emptyWrap}>
          <View style={s.emptyIcon}>
            <Ionicons name="musical-notes-outline" size={54} color="#4F46E5" />
          </View>
          <Text style={[s.emptyTitle, { color: text }]}>
            Music is coming soon
          </Text>
          <Text style={[s.emptySub, { color: muted }]}>
            We’re curating a handpicked selection of tracks for you. Stay tuned
            — new playlists will drop shortly.
          </Text>
          {isAdmin && (
            <TouchableOpacity style={s.adminHint} onPress={openCreate}>
              <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
              <Text style={s.adminHintText}>Upload music (Admin)</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 120 }}
        >
          <SearchBar
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search playlists…"
            isDark={isDark}
          />

          {/* MY PLAYLISTS first */}
          <View style={s.sectionRow}>
            <Text style={[s.section, { color: muted, marginTop: 0 }]}>
              MY PLAYLISTS
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {isAdmin && (
                <TouchableOpacity
                  style={[s.newBtn, { backgroundColor: "#4F46E5" }]}
                  onPress={openCreate}
                >
                  <Ionicons
                    name="cloud-upload-outline"
                    size={14}
                    color="#fff"
                  />
                  <Text style={s.newBtnText}>Official</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={s.newBtn} onPress={openCreate}>
                <Ionicons name="add" size={16} color="#fff" />
                <Text style={s.newBtnText}>New</Text>
              </TouchableOpacity>
            </View>
          </View>

          {visibleMine.length === 0 ? (
            searchQuery.trim() ? (
              <Text style={[s.sub, { color: muted, marginBottom: 12 }]}>
                No playlists match "{searchQuery.trim()}".
              </Text>
            ) : (
              <View
                style={[
                  s.emptyMineCard,
                  isDark && {
                    backgroundColor: "#1E293B",
                    borderColor: "#334155",
                  },
                ]}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={28}
                  color={isDark ? "#A5B4FC" : "#4F46E5"}
                />
                <Text style={[s.emptyMineTitle, { color: text }]}>
                  Your personal music space
                </Text>
                <Text style={[s.emptyMineText, { color: muted }]}>
                  You haven't created a playlist or liked a song yet. Start by
                  creating a playlist, or tap the heart on any track to add it
                  automatically to your Loved Tracks.
                </Text>
              </View>
            )
          ) : (
            visibleMine.map((p) => <Row key={`m-${p.id}`} p={p} />)
          )}

          {/* FEATURED PLAYLISTS after */}
          {visibleOfficial.length > 0 && (
            <>
              <View style={s.sectionRow}>
                <Text style={[s.section, { color: muted, marginTop: 0 }]}>
                  FEATURED PLAYLISTS
                </Text>
                <TouchableOpacity
                  style={[
                    s.refreshBtn,
                    { borderColor: border, backgroundColor: card },
                  ]}
                  onPress={load}
                  disabled={loading}
                  hitSlop={8}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#4F46E5" />
                  ) : (
                    <Ionicons name="refresh" size={16} color="#4F46E5" />
                  )}
                  <Text style={[s.refreshBtnText, { color: text }]}>
                    Refresh
                  </Text>
                </TouchableOpacity>
              </View>
              {visibleOfficial.map((p) => (
                <Row key={`o-${p.id}`} p={p} />
              ))}
            </>
          )}
        </ScrollView>
      )}

      <Modal
        visible={createOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateOpen(false)}
      >
        <KeyboardAvoidingView
          style={s.overlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={[s.dialog, { backgroundColor: card }]}>
            <Text style={[s.dialogTitle, { color: text }]}>New playlist</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Playlist name"
              placeholderTextColor={muted}
              maxLength={80}
              autoFocus
              style={[
                s.input,
                { color: text, borderColor: border, backgroundColor: bg },
              ]}
              onSubmitEditing={handleCreate}
            />
            <View style={s.actions}>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: border }]}
                onPress={() => {
                  setCreateOpen(false);
                  setNewName("");
                }}
              >
                <Text style={{ color: text, fontWeight: "700" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  s.btn,
                  { backgroundColor: "#DB2777" },
                  (!newName.trim() || creating) && { opacity: 0.5 },
                ]}
                disabled={!newName.trim() || creating}
                onPress={handleCreate}
              >
                {creating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "700" }}>
                    Personal
                  </Text>
                )}
              </TouchableOpacity>
              {isAdmin && (
                <TouchableOpacity
                  style={[
                    s.btn,
                    { backgroundColor: "#4F46E5" },
                    (!newName.trim() || creating) && { opacity: 0.5 },
                  ]}
                  disabled={!newName.trim() || creating}
                  onPress={handleCreateOfficial}
                >
                  {creating ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontWeight: "700" }}>
                      Official
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginTop: 16,
    marginBottom: 10,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  refreshBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  emptyMineCard: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    padding: 20,
    marginBottom: 12,
    gap: 6,
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
  },
  emptyMineTitle: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: 6,
    textAlign: "center",
  },
  emptyMineText: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    paddingHorizontal: 6,
  },
  cover: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 15, fontWeight: "700" },
  sub: { fontSize: 12, marginTop: 2 },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#4F46E5",
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  newBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },

  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(79,70,229,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 16,
  },
  adminHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#4F46E5",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  adminHintText: { color: "#fff", fontWeight: "800" },

  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialog: { width: "100%", maxWidth: 380, borderRadius: 18, padding: 20 },
  dialogTitle: { fontSize: 18, fontWeight: "800", marginBottom: 14 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 16 },
  btn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 12,
  },
});
