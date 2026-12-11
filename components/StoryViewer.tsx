import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Avatar from "./Avatar";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const STORY_MS = 5000;
const REACTIONS = ["❤️", "😂", "😮", "😢", "👏", "🔥"];

type Story = {
  id: number;
  key: string;
  url: string | null;
  caption?: string | null;
  created_at?: string | null;
  seen?: boolean;
  views?: number | null;
  media_type?: string;
  duration_seconds?: number | null;
};
export type StoryGroup = {
  user_id: number;
  name: string;
  avatar_url?: string | null;
  avatar_key?: string | null;
  is_me?: boolean;
  stories: Story[];
};

const ago = (iso?: string | null) => {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (isNaN(t)) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};
const clock = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};
const firstUnseen = (g?: StoryGroup) => {
  if (!g || g.is_me) return 0;
  const i = g.stories.findIndex((s) => !s.seen);
  return i < 0 ? 0 : i;
};

type Props = {
  visible: boolean;
  groups: StoryGroup[];
  startGroup: number;
  onClose: () => void;
  onChanged?: () => void;
};

export default function StoryViewer({
  visible,
  groups,
  startGroup,
  onClose,
  onChanged,
}: Props) {
  const [gi, setGi] = useState(0);
  const [si, setSi] = useState(0);
  const [imgReady, setImgReady] = useState(false);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewers, setViewers] = useState<any[]>([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState(false);

  // reply / reaction state
  const [replyText, setReplyText] = useState("");
  const [replyFocused, setReplyFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentFlash, setSentFlash] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const progress = useRef(new Animated.Value(0)).current;
  const cur = useRef(0);
  const viewedRef = useRef<Set<number>>(new Set());
  const nextRef = useRef<() => void>(() => {});

  const group = groups[gi];
  const story = group?.stories[si];
  const paused = holding || sheetOpen || busy || replyFocused || sending;

  // VIDEO SETUP
  const isVideo = story?.media_type === "video";
  const [videoMs, setVideoMs] = useState(0);

  const player = useVideoPlayer(isVideo ? (story?.url ?? null) : null, (p) => {
    p.loop = false;
  });

  const durMs = isVideo
    ? videoMs || (story?.duration_seconds ?? 15) * 1000
    : STORY_MS;

  useEffect(() => {
    if (!isVideo) return;
    const apply = () => {
      const d = player.duration;
      setVideoMs(d > 0 ? Math.round(d * 1000) : 0);
      setImgReady(true);
    };
    if (player.status === "readyToPlay") apply();
    const sub = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay") apply();
      else if (status === "error") setImgReady(true);
    });
    return () => sub.remove();
  }, [player, isVideo]);

  useEffect(() => {
    if (!isVideo) return;
    if (visible && imgReady && !paused) player.play();
    else player.pause();
  }, [isVideo, visible, imgReady, paused, player]);
  // END VIDEO SETUP

  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      cur.current = value;
    });
    return () => progress.removeListener(id);
  }, [progress]);

  // Android back-button / swipe can hide the keyboard without a blur event,
  // which would leave the story paused forever. Listen for it explicitly.
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidHide", () => {
      setReplyFocused(false);
    });
    return () => sub.remove();
  }, []);

  // clear any pending "sent" flash timer on unmount
  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, []);

  // open at the requested group
  useEffect(() => {
    if (!visible) return;
    setGi(startGroup);
    setSi(firstUnseen(groups[startGroup]));
    setSheetOpen(false);
    setReplyText("");
    setReplyFocused(false);
    setSending(false);
    setSentFlash(null);
    viewedRef.current = new Set();
  }, [visible, startGroup]);

  // new story shown: reset bar + report the view
  useEffect(() => {
    if (!visible || !story) return;
    progress.stopAnimation();
    progress.setValue(0);
    cur.current = 0;
    setVideoMs(0);
    setImgReady(!story.url);
    setSheetOpen(false);
    setReplyText("");
    setReplyFocused(false);
    setSentFlash(null);
    Keyboard.dismiss();
    if (!group?.is_me && !viewedRef.current.has(story.id)) {
      viewedRef.current.add(story.id);
      fetch(`${API_BASE}/stories/${story.id}/view`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
    }
  }, [visible, gi, si, story?.id]);

  const close = useCallback(() => {
    Keyboard.dismiss();
    setReplyFocused(false);
    onClose();
    onChanged?.();
  }, [onClose, onChanged]);

  const goNext = useCallback(() => {
    if (!group) return;
    if (si < group.stories.length - 1) setSi(si + 1);
    else if (gi < groups.length - 1) {
      setGi(gi + 1);
      setSi(firstUnseen(groups[gi + 1]));
    } else close();
  }, [group, si, gi, groups, close]);
  nextRef.current = goNext;

  const goPrev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi > 0) {
      setGi(gi - 1);
      setSi(0);
    }
  };

  // run the timer once the media is ready; pause-aware
  useEffect(() => {
    if (!visible || !story || !imgReady || paused) return;
    const remaining = durMs * (1 - cur.current);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(remaining, 50),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) nextRef.current();
    });
    return () => anim.stop();
  }, [visible, gi, si, imgReady, paused, durMs]);

  const openViewers = async () => {
    if (!story) return;
    setSheetOpen(true);
    setViewersLoading(true);
    setViewersError(false);
    try {
      const res = await fetch(`${API_BASE}/stories/${story.id}/viewers`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error();
      setViewers(data.viewers ?? []);
    } catch {
      setViewersError(true);
    } finally {
      setViewersLoading(false);
    }
  };

  const deleteStory = () => {
    if (!story) return;
    setBusy(true);
    Alert.alert("Delete story?", "This can't be undone.", [
      { text: "Cancel", style: "cancel", onPress: () => setBusy(false) },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await fetch(`${API_BASE}/stories/${story.id}`, {
              method: "DELETE",
              credentials: "include",
            });
            if (!res.ok) {
              Alert.alert("Couldn't delete", "Please try again.");
              return;
            }
            Alert.alert("Success", "Story deleted successfully");
            close();
          } catch {
            Alert.alert("Couldn't delete", "Check your internet connection.");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const sendReply = async (payload: { text?: string; reaction?: string }) => {
    if (!story || sending) return;
    const storyId = story.id;
    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/stories/${storyId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Couldn't send", data?.error || "Please try again.");
        return;
      }
      setReplyText("");
      Keyboard.dismiss();
      setReplyFocused(false);
      setSentFlash(
        payload.reaction ? `${payload.reaction}  Sent` : "Reply sent",
      );
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setSentFlash(null), 1500);
    } catch {
      Alert.alert("Couldn't send", "Check your internet connection.");
    } finally {
      setSending(false);
    }
  };

  // tapping the media while the keyboard is open should only dismiss it
  const onTapPrev = () => {
    if (replyFocused) {
      Keyboard.dismiss();
      setReplyFocused(false);
      return;
    }
    goPrev();
  };
  const onTapNext = () => {
    if (replyFocused) {
      Keyboard.dismiss();
      setReplyFocused(false);
      return;
    }
    goNext();
  };

  if (!visible || !group || !story) return null;

  const canSend = !!replyText.trim() && !sending;

  return (
    <Modal
      visible
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <SafeAreaView style={s.root}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* progress bars */}
          <View style={s.bars}>
            {group.stories.map((st, i) => (
              <View key={st.id} style={s.barTrack}>
                {i < si ? (
                  <View style={[s.barFill, { width: "100%" }]} />
                ) : i === si ? (
                  <Animated.View
                    style={[
                      s.barFill,
                      {
                        width: progress.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* header */}
          <View style={s.header}>
            <Avatar
              uri={group.avatar_url}
              cacheKey={group.avatar_key}
              letter={group.name?.charAt(0)?.toUpperCase() || "?"}
              size={36}
              bg="#4F46E5"
              fontSize={16}
            />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.name} numberOfLines={1}>
                {group.is_me ? "My story" : group.name}
              </Text>
              <Text style={s.time}>
                {ago(story.created_at)} · {clock(story.created_at)}
              </Text>
            </View>
            {group.is_me && (
              <TouchableOpacity onPress={deleteStory} style={s.iconBtn}>
                <Ionicons name="trash-outline" size={22} color="#fff" />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={close} style={s.iconBtn}>
              <Ionicons name="close" size={26} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* media + tap zones */}
          <View style={s.body}>
            {story.url ? (
              isVideo ? (
                <VideoView
                  player={player}
                  style={StyleSheet.absoluteFill}
                  contentFit="contain"
                  nativeControls={false}
                />
              ) : (
                <Image
                  source={{ uri: story.url, cacheKey: story.key }}
                  style={StyleSheet.absoluteFill}
                  contentFit="contain"
                  onLoad={() => setImgReady(true)}
                  onError={() => setImgReady(true)}
                />
              )
            ) : (
              <Text style={s.unavailable}>Story unavailable</Text>
            )}
            {!imgReady && (
              <ActivityIndicator
                style={StyleSheet.absoluteFill}
                size="large"
                color="#fff"
              />
            )}
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              <View style={{ flex: 1, flexDirection: "row" }}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={onTapPrev}
                  onPressIn={() => setHolding(true)}
                  onPressOut={() => setHolding(false)}
                />
                <Pressable
                  style={{ flex: 2 }}
                  onPress={onTapNext}
                  onPressIn={() => setHolding(true)}
                  onPressOut={() => setHolding(false)}
                />
              </View>
            </View>
          </View>

          {!!story.caption && <Text style={s.caption}>{story.caption}</Text>}

          {group.is_me && (
            <TouchableOpacity style={s.viewsBtn} onPress={openViewers}>
              <Ionicons name="eye-outline" size={20} color="#fff" />
              <Text style={s.viewsText}>{story.views ?? 0}</Text>
            </TouchableOpacity>
          )}

          {/* reply + reactions (only on other people's stories) */}
          {!group.is_me && (
            <View style={s.replyWrap}>
              {!!sentFlash && <Text style={s.sentFlash}>{sentFlash}</Text>}
              <View style={s.reactRow}>
                {REACTIONS.map((r) => (
                  <TouchableOpacity
                    key={r}
                    disabled={sending}
                    onPress={() => sendReply({ reaction: r })}
                    style={s.reactBtn}
                  >
                    <Text style={s.reactEmoji}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={s.replyRow}>
                <TextInput
                  style={s.replyInput}
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder={`Reply to ${group.name.split(" ")[0]}...`}
                  placeholderTextColor="rgba(255,255,255,0.6)"
                  maxLength={500}
                  returnKeyType="send"
                  editable={!sending}
                  onFocus={() => setReplyFocused(true)}
                  onBlur={() => setReplyFocused(false)}
                  onSubmitEditing={() => {
                    const t = replyText.trim();
                    if (t) sendReply({ text: t });
                  }}
                />
                <TouchableOpacity
                  disabled={!canSend}
                  onPress={() => sendReply({ text: replyText.trim() })}
                  style={[s.sendBtn, !canSend && { opacity: 0.4 }]}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Ionicons name="send" size={18} color="#fff" />
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* viewers sheet */}
          {sheetOpen && (
            <View style={s.sheetWrap}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setSheetOpen(false)}
              />
              <View style={s.sheet}>
                <View style={s.sheetHead}>
                  <Text style={s.sheetTitle}>Viewed by {viewers.length}</Text>
                  <TouchableOpacity onPress={() => setSheetOpen(false)}>
                    <Ionicons name="close" size={22} color="#0F172A" />
                  </TouchableOpacity>
                </View>
                {viewersLoading ? (
                  <ActivityIndicator style={{ margin: 24 }} />
                ) : viewersError ? (
                  <TouchableOpacity onPress={openViewers}>
                    <Text style={s.sheetEmpty}>
                      Couldn't load. Tap to retry.
                    </Text>
                  </TouchableOpacity>
                ) : viewers.length === 0 ? (
                  <Text style={s.sheetEmpty}>No views yet</Text>
                ) : (
                  <ScrollView style={{ maxHeight: 320 }}>
                    {viewers.map((v) => (
                      <View key={v.user_id} style={s.viewerRow}>
                        <Avatar
                          uri={v.avatar_url}
                          cacheKey={v.avatar_key}
                          letter={v.name?.charAt(0)?.toUpperCase() || "?"}
                          size={40}
                          bg="#4F46E5"
                          fontSize={17}
                        />
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={s.viewerName} numberOfLines={1}>
                            {v.name}
                          </Text>
                          {!!v.viewed_at && (
                            <Text style={s.viewerTime}>
                              {ago(v.viewed_at)} · {clock(v.viewed_at)}
                            </Text>
                          )}
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 10, paddingTop: 8 },
  barTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    overflow: "hidden",
  },
  barFill: { height: 3, backgroundColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", padding: 12 },
  name: { color: "#fff", fontWeight: "700", fontSize: 15 },
  time: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 1 },
  iconBtn: { padding: 6, marginLeft: 4 },
  body: { flex: 1, justifyContent: "center", alignItems: "center" },
  unavailable: { color: "#94A3B8", fontSize: 15 },
  caption: {
    color: "#fff",
    fontSize: 15,
    textAlign: "center",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  viewsBtn: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  viewsText: { color: "#fff", fontWeight: "700", fontSize: 15 },

  // reply + reactions
  replyWrap: { paddingHorizontal: 12, paddingBottom: 10, paddingTop: 6 },
  sentFlash: {
    alignSelf: "center",
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 6,
    overflow: "hidden",
  },
  reactRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  reactBtn: { padding: 6 },
  reactEmoji: { fontSize: 26 },
  replyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  replyInput: {
    flex: 1,
    color: "#fff",
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#4F46E5",
    alignItems: "center",
    justifyContent: "center",
  },

  // viewers sheet
  sheetWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 28,
  },
  sheetHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  sheetEmpty: { textAlign: "center", color: "#64748B", padding: 24 },
  viewerRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  viewerName: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  viewerTime: { fontSize: 12, color: "#64748B", marginTop: 1 },
});
