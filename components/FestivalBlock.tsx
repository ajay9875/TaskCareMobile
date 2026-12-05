import { Image } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useTheme } from "../context/ThemeContext";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

type Festival = {
  name: string;
  message: string;
  gif_url: string;
};

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const isBad = (v: string) =>
  !v || v === "None" || v === "null" || v === "undefined";

// Returns a valid festival object, or null if ANY field is missing/invalid
function parseFestival(data: any): Festival | null {
  if (!data || data.active !== true) return null;

  const name = clean(data.name);
  const message = clean(data.message);
  const gif_url = clean(data.gif_url);

  if (isBad(name) || isBad(message) || isBad(gif_url)) return null;
  if (!/^https?:\/\//i.test(gif_url)) return null;
  if (gif_url.includes("/None") || gif_url.startsWith("None")) return null;

  return { name, message, gif_url };
}

/* ------------------------------------------------------------------ */
/* Floating particles                                                  */
/* ------------------------------------------------------------------ */
type ParticleSpec = {
  key: number;
  x: number;
  size: number;
  duration: number;
  delay: number;
  sway: number;
  peak: number;
  shape: "dot" | "star";
};

const PARTICLE_COUNT = 16;

function Particle({
  spec,
  height,
  color,
}: {
  spec: ParticleSpec;
  height: number;
  color: string;
}) {
  const progress = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(spec.delay),
      Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: spec.duration,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ),
    ]);
    anim.start();
    return () => anim.stop();
  }, [progress, spec.delay, spec.duration]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [height + 10, -20],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, spec.sway, 0, -spec.sway, 0],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.15, 0.5, 0.85, 1],
    outputRange: [0, spec.peak, spec.peak, spec.peak * 0.6, 0],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.6, 1.1, 0.7],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: spec.x,
        opacity,
        transform: [{ translateY }, { translateX }, { scale }],
      }}
    >
      {spec.shape === "star" ? (
        <Text
          style={{
            fontSize: spec.size * 2.2,
            color,
            lineHeight: spec.size * 2.4,
          }}
        >
          ✦
        </Text>
      ) : (
        <View
          style={{
            width: spec.size,
            height: spec.size,
            borderRadius: spec.size / 2,
            backgroundColor: color,
            shadowColor: color,
            shadowOpacity: 0.9,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: 0 },
          }}
        />
      )}
    </Animated.View>
  );
}

function MagicParticles({
  width,
  height,
  isDark,
}: {
  width: number;
  height: number;
  isDark: boolean;
}) {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => mounted && setReduceMotion(v))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const specs = useMemo<ParticleSpec[]>(() => {
    if (width <= 0 || height <= 0) return [];
    return Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
      key: i,
      x: Math.random() * Math.max(width - 12, 1),
      size: 3 + Math.random() * 1,
      duration: 4500 + Math.random() * 4500,
      delay: Math.random() * 4000,
      sway: 4 + Math.random() * 8,
      peak: 0.45 + Math.random() * 0.45,
      shape: Math.random() < 0.3 ? "star" : "dot",
    }));
  }, [Math.round(width), Math.round(height)]);

  if (reduceMotion || specs.length === 0) return null;

  // Warm gold tones that suit both themes
  const palette = isDark
    ? ["#FDE68A", "#FCD34D", "#FFFFFF", "#FDBA74"]
    : ["#F59E0B", "#FBBF24", "#EA580C", "#FCD34D"];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {specs.map((s) => (
        <Particle
          key={s.key}
          spec={s}
          height={height}
          color={palette[s.key % palette.length]}
        />
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Festival block                                                      */
/* ------------------------------------------------------------------ */
export default function FestivalBlock() {
  const [festival, setFestival] = useState<Festival | null>(null);
  const [imageError, setImageError] = useState(false);
  const [aspect, setAspect] = useState(9 / 16);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const { theme } = useTheme();
  const isDark = theme === "dark";

  useEffect(() => {
    if (!API_BASE) return;

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/festival`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        const parsed = parseFestival(data);
        if (!cancelled) {
          setFestival(parsed);
          setImageError(false);
        }
      } catch (err) {
        console.log("Festival fetch error:", err);
      } finally {
        clearTimeout(timer);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  if (!festival || imageError) return null;

  const onTextBoxLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((prev) =>
      Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1
        ? prev
        : { w: width, h: height },
    );
  };

  return (
    <View style={[styles.container, isDark && styles.containerDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>
        {festival.name}
      </Text>

      <View style={styles.row}>
        <View style={[styles.imageContainer, { aspectRatio: aspect }]}>
          <Image
            source={{ uri: festival.gif_url }}
            style={styles.gif}
            contentFit="cover"
            transition={400}
            onLoad={(e) => {
              const w = e?.source?.width;
              const h = e?.source?.height;
              if (w && h) {
                setAspect(Math.min(Math.max(w / h, 0.5), 1));
              }
            }}
            onError={() => {
              console.log("GIF failed to load, hiding festival block.");
              setImageError(true);
            }}
          />
        </View>

        <View
          onLayout={onTextBoxLayout}
          style={[styles.textContainer, isDark && styles.textContainerDark]}
        >
          {/* ✨ Floating magic particles (behind the text) */}
          <MagicParticles width={box.w} height={box.h} isDark={isDark} />

          <View style={styles.messageWrap}>
            <Text style={[styles.quoteMark, isDark && styles.quoteMarkDark]}>❄</Text>

            <Text style={[styles.message, isDark && styles.messageDark]}>
              {festival.message}
            </Text>

            <View style={[styles.divider, isDark && styles.dividerDark]} />
            <Text style={[styles.signoff, isDark && styles.signoffDark]}>
              — Team FitWisely
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#FFF7ED",
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    width: "100%",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#FED7AA",
    shadowColor: "#C2410C",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: "#C2410C",
    marginBottom: 12,
    textAlign: "center",
    width: "100%",
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: "row",
    width: "100%",
    alignItems: "stretch",
    gap: 12,
  },
  imageContainer: {
    flex: 1,
    minWidth: 0,
    maxHeight: 300,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#000",
  },
  gif: {
    width: "100%",
    height: "100%",
  },
  textContainer: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#FFEDD5",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
    overflow: "hidden",
  },
  message: {
    fontSize: 15,
    color: "#78350F",
    textAlign: "center",
    lineHeight: 22,
    fontWeight: "600",
    zIndex: 1,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },

  messageWrap: {
    flex: 1,
    width: "100%",
    justifyContent: "space-evenly",   // spreads items to fill top and bottom
    alignItems: "center",
    zIndex: 1,
  },
  quoteMark: { fontSize: 22, color: "#F59E0B" },
  quoteMarkDark: { color: "#FDE68A" },
  divider: {
    width: 40,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#FED7AA",
  },
  dividerDark: { backgroundColor: "#334155" },
  signoff: {
    fontSize: 12,
    fontWeight: "700",
    color: "#C2410C",
    letterSpacing: 0.5,
  },
  signoffDark: { color: "#FDBA74" },

  /* Dark theme */
  containerDark: {
    backgroundColor: "#1E293B",
    borderColor: "#334155",
    shadowOpacity: 0,
  },
  titleDark: { color: "#FDBA74" },
  textContainerDark: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
  },
  messageDark: { color: "#FDE68A" },
});
