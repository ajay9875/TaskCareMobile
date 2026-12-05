import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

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

export default function FestivalBlock() {
  const [festival, setFestival] = useState<Festival | null>(null);
  const [imageError, setImageError] = useState(false);
  const [aspect, setAspect] = useState(9 / 16); // updated from real image size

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

  // Anything missing or broken -> hide the whole block
  if (!festival || imageError) return null;

  return (
    <View style={[styles.container, isDark && styles.containerDark]}>
      <Text style={[styles.title, isDark && styles.titleDark]}>
        {festival.name}
      </Text>

      <View style={styles.row}>
        {/* Left: image, sized to the real GIF ratio so there are no gaps */}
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
                // clamp so extreme images don't make the card huge
                setAspect(Math.min(Math.max(w / h, 0.5), 1));
              }
            }}
            onError={() => {
              console.log("GIF failed to load, hiding festival block.");
              setImageError(true);
            }}
          />
        </View>

        {/* Right: message */}
        <View
          style={[styles.textContainer, isDark && styles.textContainerDark]}
        >
          <View style={styles.stickerTopRight}>
            <Text style={styles.stickerTextLarge}>✨</Text>
            <Text style={styles.stickerTextSmall}>🌟</Text>
          </View>

          <View style={styles.stickerBottomLeft}>
            <Text style={styles.stickerTextSmall}>✨</Text>
            <Text style={styles.stickerTextLarge}>🎉</Text>
          </View>

          <Text style={[styles.message, isDark && styles.messageDark]}>
            {festival.message}
          </Text>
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
    marginBottom: 20,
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
    width: "42%",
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
  stickerTopRight: {
    position: "absolute",
    top: 8,
    right: 8,
    opacity: 0.25,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
  },
  stickerBottomLeft: {
    position: "absolute",
    bottom: 8,
    left: 8,
    opacity: 0.25,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
  },
  stickerTextLarge: { fontSize: 24 },
  stickerTextSmall: { fontSize: 16, marginTop: 8 },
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
