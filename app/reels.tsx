import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  LayoutChangeEvent,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { useTheme } from "../context/ThemeContext";
import { useResponsive } from "../hooks/useResponsive";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const REELS_URL = "https://www.instagram.com/reels/";

const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

// Used until the real nav height is measured from the page (then cached).
const NAV_FALLBACK = 50;
// Pixels of the nav height we do NOT clip. Raise it if the caption is still cut off,
// lower it if a thin empty strip shows at the very bottom.
const NAV_TRIM = 14;
let cachedNavH = 0;

const fmtTime = (secs: number) =>
  secs < 60 ? `${secs}s` : `${Math.round(secs / 60)} min`;

/**
 * Runs inside Instagram's page:
 *  1) hides the bottom nav (visibility, so its height can still be measured)
 *     and reports that height ONCE so the app can clip the reserved gap
 *  2) autoplays the first reel MUTED, then leaves Instagram's player alone
 *  3) remembers if the user unmuted and keeps sound on for the next reels,
 *     with a short volume fade-in so unmuting isn't abrupt
 * Safe to inject twice (guarded), safe before the DOM exists.
 */
const PAGE_JS = `
(function () {
  if (window.__fw) return;
  var doc = document;
  var navSent = false;

  function post(o) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }

  /* ---- hide bottom nav ---- */
  function addCss() {
    if (doc.getElementById('__fwcss')) return true;
    var host = doc.head || doc.documentElement;
    if (!host) return false;
    var s = doc.createElement('style');
    s.id = '__fwcss';
    s.textContent =
      'nav,[role="navigation"]{visibility:hidden!important}' +
      'html,body{overscroll-behavior:none!important;-webkit-tap-highlight-color:transparent!important}' +
      '::-webkit-scrollbar{display:none!important}';
    host.appendChild(s);
    return true;
  }
  if (!addCss()) { var c = setInterval(function () { if (addCss()) clearInterval(c); }, 50); }

  function hideBars() {
    try {
      var links = doc.querySelectorAll(
        'a[href="/"],a[href="/explore/"],a[href="/reels/"],a[href="/direct/inbox/"]'
      );
      for (var i = 0; i < links.length; i++) {
        var el = links[i];
        while (el && el !== doc.body) {
          if (el.__fwHidden) break;
          var cs = getComputedStyle(el);
          if (cs.position === 'fixed' && (parseInt(cs.bottom, 10) || 0) <= 2) {
            if (!navSent) {
              var h = el.getBoundingClientRect().height;
              if (h >= 30 && h <= 140) { navSent = true; post({ t: 'nav', h: Math.round(h) }); }
            }
            el.style.setProperty('visibility', 'hidden', 'important');
            el.__fwHidden = true;
            break;
          }
          el = el.parentElement;
        }
      }
    } catch (e) {}
  }
  var hideT = null;
  function schedHide() {
    if (hideT) return;
    // check quickly until the nav is measured, then throttle
    hideT = setTimeout(function () { hideT = null; hideBars(); }, navSent ? 1500 : 300);
  }
  (function obs() {
    if (!doc.documentElement) { setTimeout(obs, 50); return; }
    new MutationObserver(schedHide).observe(doc.documentElement, { childList: true, subtree: true });
    schedHide();
  })();

  /* ---- sound: remember the user's choice across reels, fade in ---- */
  var wantMuted = true;
  var lastMuted = new WeakMap();

  function setMuted(v, x) {
    if (v.muted !== x) { v.__fwExpect = x; v.muted = x; }
  }
  function fadeIn(v) {
    try {
      var i = 0;
      v.volume = 0;
      var t = setInterval(function () {
        i++;
        if (v.muted || !v.isConnected) { try { v.volume = 1; } catch (e) {} clearInterval(t); return; }
        try { v.volume = Math.min(1, i / 8); } catch (e) {}
        if (i >= 8) clearInterval(t);
      }, 30);
    } catch (e) {}
  }

  doc.addEventListener('volumechange', function (e) {
    var v = e.target;
    if (!v || v.tagName !== 'VIDEO') return;
    if (lastMuted.get(v) === v.muted) return;          // volume-only change (our fade)
    lastMuted.set(v, v.muted);
    if (v.__fwExpect === v.muted) { v.__fwExpect = undefined; return; } // our own change
    wantMuted = v.muted;                                // user toggled sound
    if (!v.muted) fadeIn(v);
  }, true);

  doc.addEventListener('playing', function (e) {
    var v = e.target;
    if (!v || v.tagName !== 'VIDEO') return;
    if (!lastMuted.has(v)) lastMuted.set(v, v.muted);
    if (!wantMuted && v.muted) {                        // user wanted sound -> keep it on
      setMuted(v, false);
      lastMuted.set(v, false);
      fadeIn(v);
    }
  }, true);

  /* ---- autoplay first reel (muted), then leave Instagram's player alone ---- */
  var forced = false, done = false, timer = null;

  function bestVideo() {
    var vids = doc.querySelectorAll('video'), best = null, bestA = 0;
    for (var i = 0; i < vids.length; i++) {
      var r = vids[i].getBoundingClientRect();
      var h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      var w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      if (h * w > bestA) { bestA = h * w; best = vids[i]; }
    }
    return best;
  }
  function auto() {
    clearInterval(timer);
    var n = 0;
    timer = setInterval(function () {
      if (++n > 40) { clearInterval(timer); return; }
      if (forced) return;
      var v = bestVideo();
      if (!v) return;
      if (!v.paused) { done = true; clearInterval(timer); return; }
      if (!done) setMuted(v, true);
      var p; try { p = v.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () {});
    }, 300);
  }

  window.__fw = {
    resume: function () { forced = false; auto(); },
    pause: function () {
      forced = true;
      var vs = doc.querySelectorAll('video');
      for (var i = 0; i < vs.length; i++) vs[i].pause();
    }
  };
  auto();
})();
true;
`;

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

  const webRef = useRef<WebView>(null);
  const canGoBackRef = useRef(false);
  const focusedRef = useRef(true);
  const startRef = useRef<number | null>(null); // when the current watch segment began

  const [loading, setLoading] = useState(true); // first load only
  const [boxH, setBoxH] = useState(0); // visible height available for the reel
  const [navExtra, setNavExtra] = useState(cachedNavH || NAV_FALLBACK);
  const [summary, setSummary] = useState<{
    reel_seconds: number;
    steps: number;
  } | null>(null);

  const bg = isDark ? "#0F172A" : "#FFFFFF";
  const iconColor = isDark ? "#F8FAFC" : "#0F172A";

  /* ---------- reel time vs steps ---------- */
  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/reels/today`, {
        credentials: "include",
      });
      const d = await res.json();
      if (d.status === "success") {
        setSummary({ reel_seconds: d.reel_seconds, steps: d.steps });
      }
    } catch {}
  }, []);

  // Send the time watched so far to the server, then stop the timer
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
    loadSummary();
  }, [loadSummary]);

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

  /* ---------- WebView plumbing ---------- */
  // Android hardware back: go back inside the WebView first
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (focusedRef.current && canGoBackRef.current) {
        webRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  // Never leave the spinner up for long
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 4000);
    return () => clearTimeout(t);
  }, []);

  // Open tab -> autoplay muted + start timer. Leave tab -> pause + save time.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      startRef.current = Date.now();
      loadSummary();
      webRef.current?.injectJavaScript(
        "window.__fw&&window.__fw.resume();true;",
      );
      return () => {
        focusedRef.current = false;
        flush();
        webRef.current?.injectJavaScript(
          "window.__fw&&window.__fw.pause();true;",
        );
      };
    }, [flush, loadSummary]),
  );

  const onBoxLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    setBoxH((prev) => (prev === h ? prev : h));
  }, []);

  // One-time message from the page with the real nav height
  const onMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m?.t === "nav" && m.h >= 30 && m.h <= 140) {
        cachedNavH = m.h;
        setNavExtra((prev) => (Math.abs(prev - m.h) <= 1 ? prev : m.h));
      }
    } catch {}
  }, []);

  // Taller than the visible box by the nav height; the extra is clipped below
  const webStyle = useMemo(
    () => ({
      position: "absolute" as const,
      top: 0,
      left: 0,
      right: 0,
      height: boxH + Math.max(0, navExtra - NAV_TRIM),
      backgroundColor: bg,
    }),
    [boxH, navExtra, bg],
  );

  return (
    <View style={[styles.container, { backgroundColor: bg }]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.iconBtn}
        >
          <Ionicons name="close" size={ms(26)} color={iconColor} />
        </TouchableOpacity>

        {summary && (
          <Text
            style={[styles.summary, { color: iconColor }]}
            numberOfLines={1}
          >
            🎬 {fmtTime(summary.reel_seconds)} · 👟{" "}
            {summary.steps.toLocaleString()} steps
          </Text>
        )}

        <TouchableOpacity
          onPress={() => webRef.current?.reload()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.iconBtn}
        >
          <Ionicons name="refresh" size={ms(22)} color={iconColor} />
        </TouchableOpacity>
      </View>

      {/* Clipping box: whatever the WebView extends below this is cut off */}
      <View style={styles.webBox} onLayout={onBoxLayout}>
        {boxH > 0 && (
          <WebView
            ref={webRef}
            source={{ uri: url || REELS_URL }}
            style={webStyle}
            userAgent={USER_AGENT}
            // keep the Instagram login session
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            domStorageEnabled
            javaScriptEnabled
            cacheEnabled
            // video
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            // speed / smoothness
            setSupportMultipleWindows={false}
            overScrollMode="never"
            bounces={false}
            startInLoadingState={false}
            // hide nav + autoplay muted + sound handling
            injectedJavaScriptBeforeContentLoaded={PAGE_JS}
            injectedJavaScript={PAGE_JS}
            onMessage={onMessage}
            onNavigationStateChange={(nav) => {
              canGoBackRef.current = nav.canGoBack;
            }}
            onLoadEnd={() => setLoading(false)}
            // stay on Instagram; open anything else in the system browser
            onShouldStartLoadWithRequest={(req) => {
              const ok =
                /^https:\/\/([\w-]+\.)?(instagram\.com|facebook\.com|cdninstagram\.com|fbcdn\.net)/.test(
                  req.url,
                );
              if (!ok && req.url.startsWith("http")) {
                Linking.openURL(req.url);
                return false;
              }
              return true;
            }}
          />
        )}
      </View>

      {loading && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.loader,
            { backgroundColor: bg },
          ]}
        >
          <ActivityIndicator size="large" color={isDark ? "#fff" : "#4F46E5"} />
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
      paddingHorizontal: s(isSmallScreen ? 10 : 14),
      paddingVertical: vs(isSmallScreen ? 2 : 4),
    },
    iconBtn: {
      width: TOUCH,
      height: TOUCH,
      alignItems: "center",
      justifyContent: "center",
    },
    summary: {
      flex: 1,
      textAlign: "center",
      fontSize: ms(12),
      fontWeight: "700",
      opacity: 0.85,
    },
    webBox: { flex: 1, overflow: "hidden" },
    loader: { alignItems: "center", justifyContent: "center" },
  });
}
