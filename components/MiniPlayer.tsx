import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMusic } from "../context/MusicContext";

export default function MiniPlayer() {
  const {
    current,
    playing,
    loading,
    togglePlay,
    next,
    prev,
    setExpanded,
    expanded,
  } = useMusic();
  const insets = useSafeAreaInsets();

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

  if (!current || expanded) return null;

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Pressable
      style={[s.card, { bottom: insets.bottom + 78 }]}
      onPress={() => setExpanded(true)}
    >
      <Image
        source={require("../assets/images/icon.png")}
        style={s.logo}
        resizeMode="contain"
      />
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text style={s.title} numberOfLines={1}>
          {current.title}
        </Text>
        <Text style={s.artist} numberOfLines={1}>
          {current.artist}
        </Text>
      </View>
      <Pressable onPress={prev} style={s.btn} hitSlop={8}>
        <Ionicons name="play-skip-back" size={20} color="#fff" />
      </Pressable>
      <Pressable onPress={togglePlay} style={[s.btn, s.playBtn]}>
        {loading ? (
          <Animated.View style={{ transform: [{ rotate }] }}>
            <Ionicons name="hourglass-outline" size={18} color="#0F172A" />
          </Animated.View>
        ) : (
          <Ionicons
            name={playing ? "pause" : "play"}
            size={18}
            color="#0F172A"
          />
        )}
      </Pressable>
      <Pressable onPress={next} style={s.btn} hitSlop={8}>
        <Ionicons name="play-skip-forward" size={20} color="#fff" />
      </Pressable>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: {
    position: "absolute",
    left: 8,
    right: 8,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(15,23,42,0.95)",
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#334155",
    elevation: 6,
    zIndex: 40,
  },
  logo: { width: 42, height: 42, borderRadius: 10 },
  title: { color: "#fff", fontWeight: "800", fontSize: 14 },
  artist: { color: "#94A3B8", fontSize: 12 },
  btn: { paddingHorizontal: 8, paddingVertical: 6 },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#4ecca3",
    alignItems: "center",
    justifyContent: "center",
  },
});
