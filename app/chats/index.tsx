// app/chats/index.tsx
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { prefetchGroups } from "../../utils/storyCache";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Avatar from "../../components/Avatar";
import StoryViewer from "../../components/StoryViewer";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const POLL_MS = 5000;
const ACCENT = "#4ecca3";

type Chat = {
  team_id: number;
  other: {
    id: number;
    name: string;
    avatar_url?: string;
    avatar_key?: string;
  };
  avatar_url?: string;
  avatar_key?: string;
  last_message: string;
  last_from_me: boolean;
  last_at: string | null;
  last_id: number;
  unread: number;
  last_read_by_other?: boolean;
};
type Person = {
  user_id: number;
  name: string;
  avatar_url?: string;
  avatar_key?: string;
};

const AVATAR_COLORS = [
  "#4F46E5",
  "#0891B2",
  "#16A34A",
  "#D97706",
  "#DB2777",
  "#7C3AED",
  "#0D9488",
  "#EA580C",
  "#2563EB",
  "#9333EA",
];
const avatarColor = (id: number) =>
  AVATAR_COLORS[Math.abs(Number(id) || 0) % AVATAR_COLORS.length];

function formatWhen(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (same(d, now)) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const y = new Date();
  y.setDate(now.getDate() - 1);
  if (same(d, y)) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function ChatsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const c = useMemo(
    () => ({
      bg: isDark ? "#0F172A" : "#F8FAFC",
      surface: isDark ? "#1E293B" : "#FFFFFF",
      border: isDark ? "#334155" : "#E2E8F0",
      text: isDark ? "#F8FAFC" : "#0F172A",
      muted: isDark ? "#94A3B8" : "#64748B",
      faint: isDark ? "#64748B" : "#94A3B8",
      input: isDark ? "#0F172A" : "#F1F5F9",
    }),
    [isDark],
  );

  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  // New-chat picker
  const [pickerOpen, setPickerOpen] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [search, setSearch] = useState("");

  // Stories
  const [storyGroups, setStoryGroups] = useState<any[]>([]);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerStart, setViewerStart] = useState(0);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchChats = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/dm/list`, {
        credentials: "include",
      });
      if (res.status === 401) {
        router.replace("/login?sessionExpired=true");
        return;
      }
      const data = await res.json();
      if (data.status === "success") {
        setChats(data.chats || []);
        setError(false);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  const loadStories = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/stories`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === "success") {
        const groups = (data.groups ?? []).filter(
          (g: any) => g.stories?.length,
        );
        setStoryGroups(groups);
        prefetchGroups(groups);
      }
    } catch {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const tick = async () => {
        if (cancelled) return;
        await fetchChats();
        await loadStories();
        if (cancelled) return;
        timerRef.current = setTimeout(tick, POLL_MS);
      };
      tick();
      return () => {
        cancelled = true;
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }, [fetchChats, loadStories]),
  );

  const storyIndexByUser = useMemo(() => {
    const m = new Map<number, number>();
    storyGroups.forEach((g, i) => m.set(Number(g.user_id), i));
    return m;
  }, [storyGroups]);

  const openChat = (
    teamId: number,
    name: string,
    avatarUrl?: string,
    avatarKey?: string,
  ) =>
    router.push({
      pathname: "/teams/chat/[id]",
      params: {
        idx: String(teamId),
        id: String(teamId),
        name,
        dm: "1",
        avatar_url: avatarUrl || "",
        avatar_key: avatarKey || "",
      },
    });

  const openPicker = async () => {
    setPickerOpen(true);
    setSearch("");
    setPickerLoading(true);
    try {
      const res = await fetch(`${API_BASE}/users/active`, {
        credentials: "include",
      });
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        Alert.alert("Server Error", "The server returned an invalid response.");
        setPeople([]);
        return;
      }
      if (!res.ok || data.status !== "success") {
        Alert.alert("Error", data.message || "Failed to load users.");
        setPeople([]);
        return;
      }
      const activeUsers = data.users || [];
      const others = activeUsers
        .filter((u: any) => Number(u.user_id) !== Number(user?.id))
        .map((u: any) => ({
          user_id: u.user_id,
          name: u.name,
          avatar_url: u.avatar_url,
          avatar_key: u.avatar_key,
        }));
      setPeople(others.sort((a: any, b: any) => a.name.localeCompare(b.name)));
    } catch (err) {
      Alert.alert("Network Error", "Could not connect to the server.");
      setPeople([]);
    } finally {
      setPickerLoading(false);
    }
  };

  const startDM = async (p: Person) => {
    try {
      const res = await fetch(`${API_BASE}/dm/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ user_id: p.user_id }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert("Couldn't start chat", data.error || "Try again.");
        return;
      }
      setPickerOpen(false);
      // Pass avatar when starting new DM too
      openChat(data.team_id, p.name, p.avatar_url, p.avatar_key);
    } catch {
      Alert.alert("Network error", "Please try again.");
    }
  };

  const filteredPeople = people.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const renderChat = ({ item }: { item: Chat }) => {
    const unread = item.unread > 0;
    const gIdx = storyIndexByUser.get(Number(item.other.id));
    const hasStory = gIdx !== undefined;
    const unseen =
      hasStory &&
      !storyGroups[gIdx!].is_me &&
      storyGroups[gIdx!].stories.some((x: any) => !x.seen);
    const ringColor = !hasStory
      ? "transparent"
      : unseen
        ? "#10B981"
        : "#94A3B8";

    return (
      <TouchableOpacity
        style={[styles.row, { borderBottomColor: c.border }]}
        activeOpacity={0.7}
        onPress={() =>
          openChat(
            item.team_id,
            item.other.name,
            item.other.avatar_url,
            item.other.avatar_key,
          )
        }
      >
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={!hasStory}
          onPress={() => {
            setViewerStart(gIdx!);
            setViewerOpen(true);
          }}
          style={{ marginRight: 12 }}
        >
          <View
            style={{
              padding: 1.5,
              borderRadius: 40,
              borderWidth: 2.5,
              borderColor: ringColor,
            }}
          >
            <Avatar
              uri={item.other.avatar_url || item.avatar_url}
              cacheKey={item.other.avatar_key || item.avatar_key}
              letter={item.other.name?.charAt(0)?.toUpperCase() || "?"}
              size={50}
              bg={avatarColor(item.other.id)}
              fontSize={20}
            />
          </View>
        </TouchableOpacity>

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.topLine}>
            <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
              {item.other.name}
            </Text>
            <Text style={[styles.time, { color: unread ? ACCENT : c.faint }]}>
              {formatWhen(item.last_at)}
            </Text>
          </View>

          <View style={styles.bottomLine}>
            {item.last_from_me && (
              <Ionicons
                name={item.last_read_by_other ? "checkmark-done" : "checkmark"}
                size={16}
                color={item.last_read_by_other ? "#38BDF8" : c.faint}
                style={{ marginRight: 4 }}
              />
            )}
            <Text
              style={[
                styles.preview,
                { color: unread ? c.text : c.muted },
                unread && { fontWeight: "700" },
              ]}
              numberOfLines={1}
            >
              {item.last_from_me ? "You: " : ""}
              {item.last_message}
            </Text>
            {unread && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {item.unread > 99 ? "99+" : item.unread}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: c.bg }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: c.surface, borderBottomColor: c.border },
        ]}
      >
        <Text style={[styles.title, { color: c.text }]}>Chats</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={ACCENT} />
        </View>
      ) : error && chats.length === 0 ? (
        <View style={styles.center}>
          <MaterialCommunityIcons
            name="cloud-off-outline"
            size={56}
            color={c.faint}
          />
          <Text style={[styles.emptyText, { color: c.muted }]}>
            Couldn't load chats
          </Text>
          <TouchableOpacity style={styles.retryBtn} onPress={fetchChats}>
            <Text style={{ color: "#0f0f0f", fontWeight: "700" }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={chats}
          keyExtractor={(i) => String(i.team_id)}
          renderItem={renderChat}
          contentContainerStyle={chats.length === 0 && { flex: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchChats();
                loadStories();
              }}
              tintColor={ACCENT}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <MaterialCommunityIcons
                name="chat-outline"
                size={64}
                color={c.faint}
              />
              <Text style={[styles.emptyTitle, { color: c.text }]}>
                No chats yet
              </Text>
              <Text style={[styles.emptyText, { color: c.muted }]}>
                Tap the button below to message a teammate.
              </Text>
            </View>
          }
        />
      )}

      <TouchableOpacity
        style={styles.fab}
        onPress={openPicker}
        activeOpacity={0.85}
      >
        <MaterialCommunityIcons
          name="message-plus-outline"
          size={26}
          color="#0f0f0f"
        />
      </TouchableOpacity>

      <Modal
        visible={pickerOpen}
        animationType="slide"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={[styles.container, { backgroundColor: c.bg }]}>
          <View
            style={[
              styles.header,
              { backgroundColor: c.surface, borderBottomColor: c.border },
            ]}
          >
            <TouchableOpacity onPress={() => setPickerOpen(false)} hitSlop={10}>
              <Ionicons name="chevron-back" size={24} color={c.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: c.text, marginLeft: 10 }]}>
              New chat
            </Text>
          </View>

          <TextInput
            style={[
              styles.search,
              {
                backgroundColor: c.input,
                color: c.text,
                borderColor: c.border,
              },
            ]}
            placeholder="Search teammates"
            placeholderTextColor={c.faint}
            value={search}
            onChangeText={setSearch}
            keyboardAppearance={isDark ? "dark" : "light"}
          />

          {pickerLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={ACCENT} />
            </View>
          ) : (
            <FlatList
              data={filteredPeople}
              keyExtractor={(p) => String(p.user_id)}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text
                  style={[
                    styles.emptyText,
                    { color: c.muted, textAlign: "center", marginTop: 40 },
                  ]}
                >
                  {people.length === 0
                    ? "Join a team to message its members."
                    : "No matches"}
                </Text>
              }
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.row, { borderBottomColor: c.border }]}
                  onPress={() => startDM(item)}
                >
                  <Avatar
                    uri={item.avatar_url}
                    cacheKey={item.avatar_key}
                    letter={item.name.charAt(0).toUpperCase()}
                    size={50}
                    bg={avatarColor(item.user_id)}
                    fontSize={20}
                  />
                  <Text
                    style={[styles.name, { color: c.text, marginLeft: 12 }]}
                  >
                    {item.name}
                  </Text>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </Modal>

      <StoryViewer
        visible={viewerOpen}
        groups={storyGroups}
        startGroup={viewerStart}
        onClose={() => setViewerOpen(false)}
        onChanged={loadStories}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 20,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  title: { fontSize: 20, fontWeight: "800" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", marginTop: 12 },
  emptyText: { fontSize: 14, marginTop: 6 },
  retryBtn: {
    marginTop: 16,
    backgroundColor: ACCENT,
    paddingHorizontal: 28,
    paddingVertical: 10,
    borderRadius: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  name: { fontSize: 16, fontWeight: "700", flexShrink: 1 },
  time: { fontSize: 12, fontWeight: "600" },
  bottomLine: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  preview: { flex: 1, fontSize: 14 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: ACCENT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    marginLeft: 8,
  },
  badgeText: { color: "#0f0f0f", fontSize: 12, fontWeight: "800" },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: ACCENT,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  search: {
    margin: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
});
