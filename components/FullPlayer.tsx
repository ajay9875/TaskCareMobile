import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useMusic } from "../context/MusicContext";

function fmt(sec: number) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function FullPlayer() {
  const {
    current,
    playing,
    loading,
    shuffle,
    repeat,
    expanded,
    setExpanded,
    togglePlay,
    next,
    prev,
    toggleShuffle,
    cycleRepeat,
    stop,
    seek,
    position,
    duration,
    toggleFavorite,
  } = useMusic();

  const dur = duration > 0 ? duration : (current?.duration_seconds ?? 0);

  // Track width for drag math
  const [trackWidth, setTrackWidth] = useState(0);

  // Keep dragPos after release until native `position` catches up,
  // so the thumb doesn't snap back to the old position for a few ms.
  const [dragPos, setDragPos] = useState<number | null>(null);
  const dragPosRef = useRef<number | null>(null);
  dragPosRef.current = dragPos;

  // Spin animation for the hourglass while loading
  const spin = useRef(new Animated.Value(0)).current;
  const loopRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (loading) {
      loopRef.current = Animated.loop(
        Animated.timing(spin, {
          toValue: 1,
          duration: 1200,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      loopRef.current.start();
    } else {
      loopRef.current?.stop();
      spin.setValue(0);
    }
    return () => loopRef.current?.stop();
  }, [loading, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  // Reset on track change / close
  useEffect(() => {
    setDragPos(null);
  }, [current?.id, expanded]);

  // Clear dragPos once native position reaches (or passes) the seek target,
  // or after a short fallback timeout.
  useEffect(() => {
    if (dragPos == null) return;
    const target = dragPos;
    const TOLERANCE = 0.6; // seconds
    const TIMEOUT_MS = 800;

    if (Math.abs(position - target) <= TOLERANCE) {
      setDragPos(null);
      return;
    }

    const t = setTimeout(() => setDragPos(null), TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [position, dragPos]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          if (!trackWidth || dur <= 0) return;
          const x = Math.max(
            0,
            Math.min(evt.nativeEvent.locationX, trackWidth),
          );
          setDragPos((x / trackWidth) * dur);
        },
        onPanResponderMove: (evt, gesture) => {
          if (!trackWidth || dur <= 0) return;
          const startX = evt.nativeEvent.locationX - gesture.dx;
          const x = Math.max(0, Math.min(startX + gesture.dx, trackWidth));
          setDragPos((x / trackWidth) * dur);
        },
        onPanResponderRelease: () => {
          const p = dragPosRef.current;
          if (p != null && dur > 0) {
            seek(p);
          } else {
            setDragPos(null);
          }
        },
        onPanResponderTerminate: () => {
          // Don't clear immediately; the catch-up effect handles it.
        },
      }),
    [trackWidth, dur, seek],
  );

  const shownPos = dragPos != null ? dragPos : position;
  const progress = dur > 0 ? Math.min(1, shownPos / dur) : 0;

  const confirmStop = () => {
    Alert.alert(
      "Stop music",
      "Do you want to stop playback and clear the queue?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Stop", style: "destructive", onPress: () => stop() },
      ],
    );
  };

  return (
    <Modal
      visible={expanded && !!current}
      animationType="fade"
      transparent
      onRequestClose={() => setExpanded(false)}
    >
      <Pressable style={s.overlay} onPress={() => setExpanded(false)}>
        <Pressable style={s.card} onPress={() => {}}>
          {/* Top bar */}
          <View style={s.topBar}>
            <TouchableOpacity
              onPress={() => setExpanded(false)}
              hitSlop={12}
              style={s.iconBtn}
            >
              <Ionicons name="chevron-down" size={24} color="#fff" />
            </TouchableOpacity>

            <Text style={s.topTitle} numberOfLines={1}>
              Now Playing
            </Text>

            <TouchableOpacity
              onPress={() => current && toggleFavorite(current)}
              hitSlop={12}
              style={s.iconBtn}
            >
              <Ionicons
                name={current?.is_favorite ? "heart" : "heart-outline"}
                size={24}
                color={current?.is_favorite ? "#EF4444" : "#94A3B8"}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={confirmStop}
              hitSlop={12}
              style={s.iconBtn}
            >
              <Ionicons name="close-circle-outline" size={24} color="#EF4444" />
            </TouchableOpacity>
          </View>

          {/* Artwork */}
          <View style={s.artWrap}>
            <Image
              source={require("../assets/images/icon.png")}
              style={s.art}
              resizeMode="contain"
            />
          </View>

          {/* Title / artist */}
          <View style={s.meta}>
            <Text style={s.title} numberOfLines={1}>
              {current?.title}
            </Text>
            <Text style={s.artist} numberOfLines={1}>
              {current?.artist || "Unknown artist"}
            </Text>
          </View>

          {/* Draggable progress bar */}
          <View style={s.progressWrap}>
            <View
              style={s.progressHitArea}
              onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
              {...panResponder.panHandlers}
            >
              <View style={s.progressTrack}>
                <View
                  style={[s.progressFill, { width: `${progress * 100}%` }]}
                />
                <View
                  style={[s.progressThumb, { left: `${progress * 100}%` }]}
                />
              </View>
            </View>
            <View style={s.timeRow}>
              <Text style={s.time}>{fmt(shownPos)}</Text>
              <Text style={s.time}>{fmt(dur)}</Text>
            </View>
          </View>

          {/* Controls */}
          <View style={s.controls}>
            <TouchableOpacity onPress={toggleShuffle} hitSlop={10}>
              <Ionicons
                name="shuffle"
                size={22}
                color={shuffle ? "#4ecca3" : "#94A3B8"}
              />
            </TouchableOpacity>

            <TouchableOpacity onPress={prev} hitSlop={12}>
              <Ionicons name="play-skip-back" size={30} color="#fff" />
            </TouchableOpacity>

            <TouchableOpacity onPress={togglePlay} style={s.playBtn}>
              {loading ? (
                <Animated.View style={{ transform: [{ rotate }] }}>
                  <Ionicons
                    name="hourglass-outline"
                    size={24}
                    color="#0F172A"
                  />
                </Animated.View>
              ) : (
                <Ionicons
                  name={playing ? "pause" : "play"}
                  size={26}
                  color="#0F172A"
                />
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={next} hitSlop={12}>
              <Ionicons name="play-skip-forward" size={30} color="#fff" />
            </TouchableOpacity>

            <TouchableOpacity onPress={cycleRepeat} hitSlop={10}>
              <Ionicons
                name={repeat === "one" ? "repeat-outline" : "repeat"}
                size={22}
                color={repeat === "off" ? "#94A3B8" : "#4ecca3"}
              />
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(2, 6, 23, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#0F172A",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 20,
    paddingVertical: 16,
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  iconBtn: { padding: 4, marginLeft: 6 },
  topTitle: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 14,
    flex: 1,
    textAlign: "center",
  },
  artWrap: { alignItems: "center", justifyContent: "center", marginTop: 8 },
  art: { width: 180, height: 180, borderRadius: 20 },
  meta: { alignItems: "center", marginTop: 14, paddingHorizontal: 8 },
  title: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  artist: { color: "#94A3B8", fontSize: 13, marginTop: 4 },
  progressWrap: { marginTop: 16 },
  progressHitArea: {
    paddingVertical: 10,
  },
  progressTrack: {
    height: 4,
    backgroundColor: "#334155",
    borderRadius: 2,
    justifyContent: "center",
  },
  progressFill: {
    height: 4,
    backgroundColor: "#4ecca3",
    borderRadius: 2,
  },
  progressThumb: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#4ecca3",
    top: -5,
    marginLeft: -7,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  time: { color: "#94A3B8", fontSize: 12 },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    paddingHorizontal: 4,
  },
  playBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#4ecca3",
    alignItems: "center",
    justifyContent: "center",
  },
});
