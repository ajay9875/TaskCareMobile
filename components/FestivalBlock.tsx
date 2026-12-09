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
import { useResponsive } from "../hooks/useResponsive";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

type Festival = {
  name: string;
  message: string;
  gif_url: string;
};

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const isBad = (v: string) =>
  !v || v === "None" || v === "null" || v === "undefined";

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

export default function FestivalBlock() {
  const [festival, setFestival] = useState<Festival | null>(null);
  const [imageError, setImageError] = useState(false);
  const [aspect, setAspect] = useState(9 / 16);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const { theme } = useTheme();
  const isDark = theme === "dark";

  const { s, vs, ms, isSmallScreen } = useResponsive();

  const styles = useMemo(
    () => createStyles(isDark, isSmallScreen, { s, vs, ms }),
    [isDark, isSmallScreen, s, vs, ms],
  );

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
        {/* 🟢 CONDITION: Only show the image if it is NOT a small screen */}
        {!isSmallScreen && (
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
        )}

        <View
          onLayout={onTextBoxLayout}
          style={[
            styles.textContainer,
            isDark && styles.textContainerDark,
            // 🟢 Make text full width if image is hidden
            isSmallScreen && { width: "100%" },
          ]}
        >
          <MagicParticles width={box.w} height={box.h} isDark={isDark} />

          <View style={styles.messageWrap}>
            <Text style={[styles.quoteMark, isDark && styles.quoteMarkDark]}>
              ❄
            </Text>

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

function createStyles(
  isDark: boolean,
  isSmallScreen: boolean,
  r: {
    s: (n: number) => number;
    vs: (n: number) => number;
    ms: (n: number) => number;
  },
) {
  const { s, vs, ms } = r;

  return StyleSheet.create({
    container: {
      backgroundColor: "#FFF7ED",
      borderRadius: s(16),
      padding: s(14),
      marginBottom: vs(18),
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
      fontSize: ms(isSmallScreen ? 16 : 18),
      fontWeight: "800",
      color: "#C2410C",
      marginBottom: vs(12),
      textAlign: "center",
      width: "100%",
      letterSpacing: 0.5,
    },
    row: {
      flexDirection: isSmallScreen ? "column" : "row",
      width: "100%",
      alignItems: "stretch",
      gap: s(12),
    },
    imageContainer: {
      flex: isSmallScreen ? 0 : 1,
      width: isSmallScreen ? "100%" : undefined,
      minWidth: 0,
      maxHeight: isSmallScreen ? 200 : 300,
      borderRadius: s(12),
      overflow: "hidden",
      backgroundColor: "#000",
    },
    gif: {
      width: "100%",
      height: "100%",
    },
    textContainer: {
      flex: isSmallScreen ? 0 : 1,
      width: isSmallScreen ? "100%" : undefined,
      minWidth: 0,
      backgroundColor: "#FFFFFF",
      borderRadius: s(12),
      padding: s(12),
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
      fontSize: ms(isSmallScreen ? 14 : 15),
      color: "#78350F",
      textAlign: "center",
      lineHeight: ms(22),
      fontWeight: "600",
      zIndex: 1,
      paddingHorizontal: s(6),
      paddingVertical: vs(10),
    },
    messageWrap: {
      flex: 1,
      width: "100%",
      justifyContent: "space-evenly",
      alignItems: "center",
      zIndex: 1,
    },
    quoteMark: { fontSize: ms(22), color: "#F59E0B" },
    quoteMarkDark: { color: "#FDE68A" },
    divider: {
      width: s(120),
      height: 1,
      borderRadius: 1,
      backgroundColor: "#FED7AA",
    },
    dividerDark: { backgroundColor: "#636363" },
    signoff: {
      fontSize: ms(12),
      fontWeight: "700",
      color: "#C2410C",
      letterSpacing: 0.5,
    },
    signoffDark: { color: "#FDBA74" },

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
}
