import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    AppState,
    Image,
    Modal,
    Pressable,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pickAndUpload } from "../utils/imageUpload";
import { storyEvents } from "../utils/storyEvents";
import Avatar from "./Avatar";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const STORY_MS = 5000;
const MAX_STORIES = 5;

type Story = {
  id: number;
  url: string;
  caption?: string | null;
  created_at: string;
};
type Group = {
  user_id: number;
  name: string;
  avatar_url?: string | null;
  avatar_key?: string | null;
  is_me: boolean;
  stories: Story[];
};

export default function StoriesBar({ isDark }: { isDark: boolean }) {
  const insets = useSafeAreaInsets();
  const [groups, setGroups] = useState<Group[]>([]);
  const [uploading, setUploading] = useState(false);
  const [viewer, setViewer] = useState<{ g: number; i: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/stories`, {
        credentials: "include",
      });
      const d = await res.json();
      if (d.status === "success") setGroups(d.groups);
    } catch {}
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") load();
    });
    return () => sub.remove();
  }, [load]);

  useEffect(() => storyEvents.subscribe(load), [load]);

  /* ---------------- add ---------------- */
  const addStory = async () => {
    if (uploading) return;

    const me = groups.find((g) => g.is_me);
    if ((me?.stories.length ?? 0) >= MAX_STORIES) {
      Alert.alert(
        "Story limit reached",
        `You can have up to ${MAX_STORIES} stories. Please wait for them to expire or delete them before adding new ones.`,
      );
      return;
    }

    setUploading(true);
    const r = await pickAndUpload({ path: "/stories" });
    setUploading(false);

    if (r.canceled) return;
    if (!r.ok) {
      Alert.alert("Couldn't add story", r.error || "Please try again.");
      return;
    }
    await load();
  };

  /* ---------------- viewer ---------------- */
  const open = (gi: number) => {
    if (groups[gi].stories.length === 0) {
      if (groups[gi].is_me) addStory();
      return;
    }
    setImgLoaded(false);
    setViewer({ g: gi, i: 0 });
  };

  const close = () => {
    if (timer.current) clearTimeout(timer.current);
    setPaused(false);
    setViewer(null);
  };

  const next = useCallback(() => {
    setImgLoaded(false);
    setViewer((v) => {
      if (!v) return v;
      const g = groups[v.g];
      if (v.i + 1 < g.stories.length) return { g: v.g, i: v.i + 1 };
      let ng = v.g + 1;
      while (ng < groups.length && groups[ng].stories.length === 0) ng++;
      return ng < groups.length ? { g: ng, i: 0 } : null;
    });
  }, [groups]);

  const prev = () => {
    setImgLoaded(false);
    setViewer((v) => {
      if (!v) return v;
      if (v.i > 0) return { g: v.g, i: v.i - 1 };
      let pg = v.g - 1;
      while (pg >= 0 && groups[pg].stories.length === 0) pg--;
      return pg >= 0 ? { g: pg, i: groups[pg].stories.length - 1 } : v;
    });
  };

  // mark as viewed when a story opens (not for my own)
  useEffect(() => {
    if (!viewer) return;
    const g = groups[viewer.g];
    const s = g?.stories[viewer.i];
    if (!g || !s || g.is_me) return;
    fetch(`${API_BASE}/stories/${s.id}/view`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
  }, [viewer?.g, viewer?.i]); // eslint-disable-line react-hooks/exhaustive-deps

  // auto-advance: starts only after the image has loaded
  useEffect(() => {
    if (!viewer || paused || !imgLoaded) return;
    timer.current = setTimeout(next, STORY_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [viewer, paused, imgLoaded, next]);

  /* ---------------- delete ---------------- */
  const removeCurrent = async () => {
    if (!viewer) return;
    const s = groups[viewer.g]?.stories[viewer.i];
    if (!s) return;
    close();
    try {
      const res = await fetch(`${API_BASE}/stories/${s.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        Alert.alert("Couldn't delete story", d?.error || "Please try again.");
      }
    } catch {
      Alert.alert("Couldn't delete story", "Check your internet connection.");
    }
    load();
  };

  const confirmRemove = () => {
    setPaused(true);
    Alert.alert(
      "Delete story?",
      "This removes it for everyone.",
      [
        { text: "Cancel", style: "cancel", onPress: () => setPaused(false) },
        { text: "Delete", style: "destructive", onPress: removeCurrent },
      ],
      { cancelable: true, onDismiss: () => setPaused(false) },
    );
  };

  if (groups.length === 0) return null;

  const cur = viewer ? groups[viewer.g] : null;
  const story = cur && viewer ? cur.stories[viewer.i] : null;
  const labelColor = isDark ? "#94A3B8" : "#475569";

  return (
    <View style={{ marginTop: 8 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 14, paddingVertical: 6 }}
      >
        {groups.map((g, gi) => {
          const has = g.stories.length > 0;
          const canAdd = g.is_me && g.stories.length < MAX_STORIES;
          return (
            <TouchableOpacity
              key={g.user_id}
              onPress={() => open(gi)}
              activeOpacity={0.8}
              style={{ alignItems: "center", width: 64 }}
            >
              <View
                style={{
                  padding: 2,
                  borderRadius: 34,
                  borderWidth: 2.5,
                  borderColor: has ? "#DB2777" : "transparent",
                }}
              >
                <Avatar
                  uri={g.avatar_url}
                  cacheKey={g.avatar_key}
                  letter={g.name?.charAt(0)?.toUpperCase() || "?"}
                  size={52}
                  bg="#4F46E5"
                  fontSize={20}
                />
                {canAdd && (
                  <TouchableOpacity
                    onPress={addStory}
                    hitSlop={8}
                    disabled={uploading}
                    style={{
                      position: "absolute",
                      right: -2,
                      bottom: -2,
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: "#16A34A",
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 2,
                      borderColor: isDark ? "#0F172A" : "#fff",
                    }}
                  >
                    {uploading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons name="add" size={14} color="#fff" />
                    )}
                  </TouchableOpacity>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 11,
                  marginTop: 4,
                  color: labelColor,
                  fontWeight: "600",
                }}
              >
                {g.is_me ? "Your story" : g.name.split(" ")[0]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal
        visible={!!viewer}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={close}
      >
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          {story && cur && (
            <>
              <Image
                key={story.id}
                source={{ uri: story.url }}
                style={{ flex: 1 }}
                resizeMode="contain"
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgLoaded(true)}
              />
              {!imgLoaded && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: 0,
                    right: 0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActivityIndicator color="#fff" size="large" />
                </View>
              )}

              {/* progress bars */}
              <View
                style={{
                  position: "absolute",
                  top: insets.top + 10,
                  left: 10,
                  right: 10,
                  flexDirection: "row",
                  gap: 4,
                }}
              >
                {cur.stories.map((_, idx) => (
                  <View
                    key={idx}
                    style={{
                      flex: 1,
                      height: 3,
                      borderRadius: 2,
                      backgroundColor:
                        idx <= (viewer?.i ?? 0)
                          ? "#fff"
                          : "rgba(255,255,255,0.35)",
                    }}
                  />
                ))}
              </View>

              {/* header */}
              <View
                style={{
                  position: "absolute",
                  top: insets.top + 24,
                  left: 12,
                  right: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <Avatar
                  uri={cur.avatar_url}
                  cacheKey={cur.avatar_key}
                  letter={cur.name?.charAt(0)?.toUpperCase() || "?"}
                  size={34}
                  bg="#4F46E5"
                  fontSize={14}
                />
                <Text
                  style={{ color: "#fff", fontWeight: "700", flex: 1 }}
                  numberOfLines={1}
                >
                  {cur.is_me ? "Your story" : cur.name}
                </Text>
                {cur.is_me && (
                  <TouchableOpacity onPress={confirmRemove} hitSlop={10}>
                    <Ionicons name="trash-outline" size={22} color="#fff" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={close} hitSlop={10}>
                  <Ionicons name="close" size={26} color="#fff" />
                </TouchableOpacity>
              </View>

              {/* tap zones */}
              <View
                style={{
                  position: "absolute",
                  top: insets.top + 72,
                  bottom: 90,
                  left: 0,
                  right: 0,
                  flexDirection: "row",
                }}
              >
                <Pressable style={{ flex: 1 }} onPress={prev} />
                <Pressable style={{ flex: 2 }} onPress={next} />
              </View>

              {!!story.caption && (
                <Text
                  style={{
                    position: "absolute",
                    bottom: 40,
                    left: 16,
                    right: 16,
                    color: "#fff",
                    fontSize: 15,
                    textAlign: "center",
                  }}
                >
                  {story.caption}
                </Text>
              )}
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}
