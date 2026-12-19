// app/reels.tsx
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Src, useReels } from "../context/ReelsContext";
import { useTheme } from "../context/ThemeContext";
import { useResponsive } from "../hooks/useResponsive";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

/* ---------- formatting ---------- */
// 45s · 42 min · 1 hr · 1 hr 20 min · 2 hr
const fmtTime = (secs: number) => {
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return `${s}s`;
  const totalMin = Math.floor(s / 60);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
};

// Full number below 10,000 (3,100). From 10,000 up: 10.1k, 11.1k, 10k
const fmtSteps = (n: number) => {
  const v = Math.max(0, Math.floor(n));
  if (v < 10000) return v.toLocaleString();
  const k = (v / 1000).toFixed(1).replace(/\.0$/, "");
  return `${k}k`;
};

/* ---------- live summary chips (re-renders on its own, never the WebView) ---------- */
const LiveSummary = memo(function LiveSummary({
  startRef,
  reloadRef,
  isDark,
  styles,
  iconSize,
}: {
  startRef: React.MutableRefObject<number | null>;
  reloadRef: React.MutableRefObject<(() => void) | null>;
  isDark: boolean;
  styles: ReturnType<typeof createStyles>;
  iconSize: number;
}) {
  const [base, setBase] = useState<{ secs: number; steps: number } | null>(
    null,
  );
  const [, setTick] = useState(0);
  const shownRef = useRef(0); // never show a lower time than before (no dips on save)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/reels/today`, {
        credentials: "include",
      });
      const d = await res.json();
      if (d.status === "success")
        setBase({ secs: d.reel_seconds, steps: d.steps });
    } catch {}
  }, []);

  // Let the screen trigger a refresh right after it saves time
  useEffect(() => {
    reloadRef.current = load;
    return () => {
      reloadRef.current = null;
    };
  }, [load, reloadRef]);

  // Pull saved reel seconds + latest steps every 20s
  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [load]);

  // Re-render only this component every second
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  if (!base) return <View style={styles.summaryWrap} />;

  const unsaved = startRef.current
    ? Math.round((Date.now() - startRef.current) / 1000)
    : 0;
  const live = Math.max(base.secs + unsaved, shownRef.current);
  shownRef.current = live;

  const chipBg = isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.06)";
  const chipBorder = isDark ? "rgba(148,163,184,0.22)" : "rgba(15,23,42,0.08)";
  const textColor = isDark ? "#F8FAFC" : "#0F172A";
  const reelColor = isDark ? "#F472B6" : "#DB2777";
  const stepColor = isDark ? "#4ADE80" : "#16A34A";

  return (
    <View style={styles.summaryWrap}>
      <View
        style={[
          styles.chip,
          { backgroundColor: chipBg, borderColor: chipBorder },
        ]}
      >
        <Ionicons name="play-circle" size={iconSize} color={reelColor} />
        <Text
          style={[styles.chipText, { color: textColor }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {fmtTime(live)}
        </Text>
      </View>

      <View
        style={[
          styles.chip,
          { backgroundColor: chipBg, borderColor: chipBorder },
        ]}
      >
        <Ionicons name="footsteps" size={iconSize} color={stepColor} />
        <Text
          style={[styles.chipText, { color: textColor }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {fmtSteps(base.steps)}
        </Text>
      </View>
    </View>
  );
});

export default function ReelsScreen() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const router = useRouter();
  const { url } = useLocalSearchParams<{ url?: string }>();

  // Responsive (same method as app/teams/index.tsx)
  const { s, vs, ms, isSmallScreen } = useResponsive();
  const styles = useMemo(
    () => createStyles({ s, vs, ms, isSmallScreen }),
    [s, vs, ms, isSmallScreen],
  );

  // Preloaded WebViews live in ReelsProvider (mounted from _layout.tsx).
  const {
    ready,
    source,
    setSource,
    setHostRect,
    pause,
    resume,
    setBoxH,
    goBackOrReset,
    resetToBase,
  } = useReels();

  const webBoxRef = useRef<View>(null);

  // WebView overlay to exactly that rectangle.
  const syncHostRect = useCallback(() => {
    const node = webBoxRef.current;
    if (!node) return;
    node.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) setHostRect({ x, y, w, h });
    });
  }, [setHostRect]);

  const focusedRef = useRef(true);
  const startRef = useRef<number | null>(null); // when the current watch segment began
  const reloadRef = useRef<(() => void) | null>(null); // set by LiveSummary
  const sourceRef = useRef<Src>(source);

  // Keep sourceRef in sync if provider changes source externally (e.g. deep link).
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  // A link opened with ?url= (an Instagram reel) goes straight to Instagram.
  // We do this once on mount so we don't fight the provider on later renders.
  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    deepLinkAppliedRef.current = true;
    if (url && source !== "ig") {
      setSource("ig");
      sourceRef.current = "ig";
    }
  }, [url, source, setSource]);

  const bg = isDark ? "#0F172A" : "#FFFFFF";
  const iconColor = isDark ? "#F8FAFC" : "#0F172A";

  // Send the time watched so far to the server, then refresh the summary
  const flush = useCallback(async () => {
    if (startRef.current == null) return;
    const secs = Math.round((Date.now() - startRef.current) / 1000);
    startRef.current = null;
    if (secs < 2) return;
    try {
      await fetch(`${API_BASE}/reels/time`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ seconds: secs }),
      });
    } catch {}
    reloadRef.current?.();
  }, []);

  // Save every 60s so killing the app loses at most one minute
  useEffect(() => {
    const id = setInterval(() => {
      if (startRef.current != null) {
        flush();
        startRef.current = Date.now();
      }
    }, 60000);
    return () => clearInterval(id);
  }, [flush]);

  // Stop counting in background, restart when the app returns
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (focusedRef.current && startRef.current == null) {
          startRef.current = Date.now();
        }
      } else {
        flush();
      }
    });
    return () => sub.remove();
  }, [flush]);

  // Android hardware back: let the screen pop normally. (If you later want
  // IG in-webview back navigation, handle it inside ReelsProvider.)
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => false);
    return () => sub.remove();
  }, []);

  // Open tab -> claim overlay + resume. Leave tab -> pause + save time.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      startRef.current = Date.now();
      reloadRef.current?.();

      // Wait a frame so the layout is settled, then measure + attach.
      const t = setTimeout(() => {
        syncHostRect();
        resume(sourceRef.current);
      }, 30);

      return () => {
        clearTimeout(t);
        focusedRef.current = false;
        flush();
        pause("yt");
        pause("ig");
        setHostRect(null);
      };
    }, [flush, pause, resume, setHostRect, syncHostRect]),
  );

  const switchTo = useCallback(
    (next: Src) => {
      if (next === sourceRef.current) return;
      pause(sourceRef.current);
      sourceRef.current = next;
      setSource(next);
      resume(next);
    },
    [pause, resume, setSource],
  );

  const refreshActive = useCallback(() => {
    // Reload is owned by ReelsProvider now. Left as a no-op so the button
    // keeps working visually; expose a `reload()` on the context if you
    // want it to actually force-reload the active WebView.
  }, []);

  const toggleBg = isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.06)";
  const toggleBorder = isDark
    ? "rgba(148,163,184,0.22)"
    : "rgba(15,23,42,0.08)";

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <View style={styles.topBar}>
        {/* Smart back: inside WebView → reset to base → go Home */}
        <TouchableOpacity
          onPress={() =>
            goBackOrReset(source, () => {
              resetToBase(source);
              router.replace("/");
            })
          }
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.iconBtn}
        >
          <Ionicons name="arrow-back" size={ms(24)} color={iconColor} />
        </TouchableOpacity>

        <LiveSummary
          startRef={startRef}
          reloadRef={reloadRef}
          isDark={isDark}
          styles={styles}
          iconSize={ms(16)}
        />

        <TouchableOpacity
          onPress={refreshActive}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.iconBtn}
        >
          <Ionicons name="refresh" size={ms(22)} color={iconColor} />
        </TouchableOpacity>

        {/* Source switch: YouTube Shorts (default) / Instagram Reels */}
        <View
          style={[
            styles.toggle,
            { backgroundColor: toggleBg, borderColor: toggleBorder },
          ]}
        >
          <TouchableOpacity
            onPress={() => switchTo("yt")}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 2 }}
            style={[
              styles.toggleBtn,
              source === "yt" && { backgroundColor: "#FF0000" },
            ]}
          >
            <Ionicons
              name="logo-youtube"
              size={ms(17)}
              color={source === "yt" ? "#fff" : iconColor}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => switchTo("ig")}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 4 }}
            style={[
              styles.toggleBtn,
              source === "ig" && { backgroundColor: "#DB2777" },
            ]}
          >
            <Ionicons
              name="logo-instagram"
              size={ms(17)}
              color={source === "ig" ? "#fff" : iconColor}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Transparent slot: the ReelsProvider's overlay renders above this.
          We only report the height so it can size the IG clip correctly. */}
      <View
        ref={webBoxRef}
        style={styles.webBox}
        onLayout={(e: LayoutChangeEvent) => {
          setBoxH(Math.round(e.nativeEvent.layout.height));
          // Re-measure absolute position after the layout pass — this is
          // what actually moves the provider's WebView overlay on screen.
          requestAnimationFrame(syncHostRect);
        }}
      />

      {!ready[source] && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.loader,
            { backgroundColor: bg },
          ]}
        >
          <ActivityIndicator size="large" color={isDark ? "#fff" : "#4F46E5"} />
          <Text
            style={{
              marginTop: 12,
              fontSize: 14,
              fontWeight: "600",
              color: isDark ? "#94A3B8" : "#64748B",
            }}
          >
            Loading reels…
          </Text>
        </View>
      )}
    </View>
  );
}

function createStyles(r: {
  s: (n: number) => number;
  vs: (n: number) => number;
  ms: (n: number, f?: number) => number;
  isSmallScreen: boolean;
}) {
  const { s, vs, ms, isSmallScreen } = r;
  const TOUCH = Math.max(40, ms(40));

  return StyleSheet.create({
    container: { flex: 1 }, // safe area is handled once in _layout.tsx
    topBar: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: s(isSmallScreen ? 6 : 12),
      paddingVertical: vs(isSmallScreen ? 2 : 4),
    },
    iconBtn: {
      width: isSmallScreen ? Math.max(34, ms(34)) : TOUCH,
      height: isSmallScreen ? Math.max(34, ms(34)) : TOUCH,
      alignItems: "center",
      justifyContent: "center",
    },
    toggle: {
      flexDirection: "row",
      alignItems: "center",
      padding: 3,
      gap: 2,
      borderRadius: s(18),
      borderWidth: 1,
      marginLeft: s(4),
    },
    toggleBtn: {
      width: Math.max(30, ms(32)),
      height: Math.max(28, ms(30)),
      borderRadius: s(15),
      alignItems: "center",
      justifyContent: "center",
    },
    summaryWrap: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: s(isSmallScreen ? 4 : 8),
      paddingHorizontal: s(4),
    },
    chip: {
      flexShrink: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: s(5),
      paddingHorizontal: s(isSmallScreen ? 7 : 10),
      paddingVertical: vs(isSmallScreen ? 4 : 5),
      borderRadius: s(16),
      borderWidth: 1,
    },
    chipText: {
      flexShrink: 1,
      fontSize: ms(isSmallScreen ? 11.5 : 12.5),
      fontWeight: "800",
      letterSpacing: 0.2,
    },
    webBox: { flex: 1, overflow: "hidden" },
    loader: { alignItems: "center", justifyContent: "center" },
  });
}
