import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { storyEvents } from "../utils/storyEvents";
import { pickAndUploadStory } from "../utils/storyUpload";
import Avatar from "./Avatar";
import StoryCaptionSheet, { CaptionResult } from "./StoryCaptionSheet";
import StoryViewer, { StoryGroup } from "./StoryViewer";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const MAX_STORIES = 5;

export default function StoriesBar({ isDark }: { isDark: boolean }) {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [uploading, setUploading] = useState(false);
  const [viewerGroup, setViewerGroup] = useState<number | null>(null);
  const [captionOpen, setCaptionOpen] = useState(false);
  const captionResolve = useRef<((r: CaptionResult) => void) | null>(null);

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

  const askCaption = () =>
    new Promise<CaptionResult>((resolve) => {
      captionResolve.current = resolve;
      setCaptionOpen(true);
    });

  const onCaptionDone = (result: CaptionResult) => {
    setCaptionOpen(false);
    captionResolve.current?.(result);
    captionResolve.current = null;
  };

  const addStory = async () => {
    if (uploading) return;
    const me = groups.find((g) => g.is_me);
    if ((me?.stories.length ?? 0) >= MAX_STORIES) {
      Alert.alert(
        "Story limit reached",
        `You can have up to ${MAX_STORIES} stories. Delete one or wait for it to expire.`,
      );
      return;
    }

    setUploading(true);
    const r = await pickAndUploadStory(undefined, askCaption);
    setUploading(false);

    if (r.canceled) return;
    if (!r.ok) {
      Alert.alert("Couldn't add story", r.error || "Please try again.");
      return;
    }
    await load();
  };

  const open = (gi: number) => {
    if (groups[gi].stories.length > 0) setViewerGroup(gi);
    else if (groups[gi].is_me) addStory();
  };

  if (groups.length === 0) return null;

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

      <StoryViewer
        visible={viewerGroup !== null}
        groups={groups}
        startGroup={viewerGroup ?? 0}
        onClose={() => setViewerGroup(null)}
        onChanged={load}
      />

      <StoryCaptionSheet visible={captionOpen} onDone={onCaptionDone} />
    </View>
  );
}
