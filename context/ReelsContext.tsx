// context/ReelsContext.tsx
import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { AppState, Linking, StyleSheet, View } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { useTheme } from "./ThemeContext";

const REELS_URL = "https://www.instagram.com/reels/";
const YT_URL = "https://m.youtube.com/shorts";

const USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

const NAV_FALLBACK = 50;
const NAV_TRIM = 14;
let cachedNavH = 0;
let cachedReserved = 0;
const IG_FINE = 12;

/* ============================================================
 * PAGE_JS — Instagram page script  (verbatim from your original)
 * ============================================================ */
const PAGE_JS = `
(function () {
  if (window.__fw) return;
  var doc = document;
  var navSent = false;
  var SWIPE_THRESHOLD = 0.25;

  function post(o) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }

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
    hideT = setTimeout(function () { hideT = null; hideBars(); }, navSent ? 1500 : 300);
  }
  (function obs() {
    if (!doc.documentElement) { setTimeout(obs, 50); return; }
    new MutationObserver(schedHide).observe(doc.documentElement, { childList: true, subtree: true });
    schedHide();
  })();

  var lastRes = -1;
  function measureReserved() {
    try {
      var v = bestVideo();
      if (!v) return;
      var r = v.getBoundingClientRect();
      var gap = Math.round(innerHeight - r.bottom);
      var snapped = Math.abs(r.top) <= 4;
      post({ t: 'dbg', ih: Math.round(innerHeight), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: Math.round(r.height), snapped: snapped });
      if (snapped && gap >= 20 && gap <= 140 && Math.abs(gap - lastRes) > 1) {
        lastRes = gap;
        post({ t: 'res', h: gap });
      }
    } catch (e) {}
  }
  var mTries = 0;
  var mTimer = setInterval(function () {
    measureReserved();
    if (++mTries > 12) clearInterval(mTimer);
  }, 1500);
  window.addEventListener('resize', function () { setTimeout(measureReserved, 400); });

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
    if (lastMuted.get(v) === v.muted) return;
    lastMuted.set(v, v.muted);
    if (v.__fwExpect === v.muted) { v.__fwExpect = undefined; return; }
    wantMuted = v.muted;
    if (!v.muted) fadeIn(v);
  }, true);

  doc.addEventListener('playing', function (e) {
    var v = e.target;
    if (!v || v.tagName !== 'VIDEO') return;
    if (!lastMuted.has(v)) lastMuted.set(v, v.muted);
    if (!wantMuted && v.muted) {
      setMuted(v, false);
      lastMuted.set(v, false);
      fadeIn(v);
    }
  }, true);

  var touch = null;

  function findScroller(el) {
    while (el && el !== doc.documentElement) {
      var cs = getComputedStyle(el);
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
          el.scrollHeight > el.clientHeight + 10) return el;
      el = el.parentElement;
    }
    return doc.scrollingElement || doc.documentElement;
  }
  function pageH(s) {
    return (s === doc.scrollingElement || s === doc.documentElement) ? innerHeight : s.clientHeight;
  }

  doc.addEventListener('touchstart', function (e) {
    touch = null;
    if (!e.touches || e.touches.length !== 1) return;
    var s = findScroller(e.target);
    var h = pageH(s);
    if (h < innerHeight * 0.6) return;
    touch = { s: s, h: h, top: s.scrollTop, t: Date.now() };
  }, { passive: true, capture: true });

  doc.addEventListener('touchend', function () {
    if (!touch) return;
    var g = touch; touch = null;
    var moved = g.s.scrollTop - g.top;
    var ady = Math.abs(moved);
    if (ady < 8) return;
    var dir = moved > 0 ? 1 : -1;
    var fast = (Date.now() - g.t) < 250 && ady > g.h * 0.08;
    var advance = ady >= g.h * SWIPE_THRESHOLD || fast;
    var target = Math.max(0, g.top + (advance ? dir * g.h : 0));
    try { g.s.scrollTo({ top: target, behavior: 'smooth' }); } catch (e) {}
  }, { passive: true, capture: true });

  doc.addEventListener('touchcancel', function () { touch = null; }, { passive: true, capture: true });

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

/* ============================================================
 * YT_JS — YouTube Shorts page script  (verbatim from your original)
 * ============================================================ */
const YT_JS = `
(function () {
  if (window.__fwy) return;
  var doc = document;

  function post(o) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }
  var startedSent = false;

  function addCss() {
    if (doc.getElementById('__fwycss')) return true;
    var host = doc.head || doc.documentElement;
    if (!host) return false;
    var s = doc.createElement('style');
    s.id = '__fwycss';
    s.textContent =
    // Hide YouTube chrome
    'ytm-pivot-bar-renderer,ytm-mobile-topbar-renderer,ytm-app-promo-renderer,' +
    'ytm-upsell-dialog-renderer,ytm-promoted-sparkles-web-renderer,' +
    '.mobile-topbar-header,.pivot-bar-renderer{display:none!important}' +
    // Hide YouTube Shorts header (logo + search + 3 dots)
    'ytm-shorts-header,ytm-header-bar,ytm-mobile-topbar,' +
    'ytm-shorts-header-view-model,ytm-shorts-topbar,' +
    '.shorts-header,.mobile-topbar-header,' +
    'ytm-shorts-video-lockup-view-model>header,' +
    'ytm-shorts-lockup-view-model>div>header,' +
    'ytm-shorts-container header,' +
    '.YtShortsHeaderViewModelHost,' +
    'ytm-shorts-header-host' +
    '{display:none!important;visibility:hidden!important;opacity:0!important}' +
    // Hide YouTube's own progress bar so only our custom bar shows
    '.ytp-chrome-bottom,.ytp-progress-bar,' +
    '.YtProgressBarLineProgressBarPlayed,' +
    '.YtProgressBarLineProgressBarPlayedRefresh,' +
    'yt-progress-bar-line-progress-bar-played,' +
    '.DesktopShortsPlayerControlsHostHideProgressBar' +
    '{display:none!important;visibility:hidden!important;opacity:0!important}' +
    'html,body{overscroll-behavior:none!important;-webkit-tap-highlight-color:transparent!important}' +
    '::-webkit-scrollbar{display:none!important}';
    host.appendChild(s);
    return true;
    }

    if (!addCss()) { var c = setInterval(function () { if (addCss()) clearInterval(c); }, 50); }
    /* ---- custom duration bar at the bottom of the Shorts player ---- */
    (function addProgressBar() {
    function create() {
        if (doc.getElementById('__fwprog')) return;
        if (!doc.body) { setTimeout(create, 100); return; }

        var bar = doc.createElement('div');
        bar.id = '__fwprog';
        bar.style.cssText =
        'position:fixed;bottom:0;left:0;right:0;height:3px;' +
        'background:rgba(255,255,255,0.18);z-index:2147483647;' +
        'pointer-events:none;';

        var fill = doc.createElement('div');
        fill.id = '__fwprogfill';
        fill.style.cssText =
        'height:100%;width:0%;background:#FF0000;' +
        'transition:width 0.25s linear;';

        bar.appendChild(fill);
        doc.body.appendChild(bar);

        setInterval(function () {
        var v = bestVideo();
        if (!v || !isFinite(v.duration) || v.duration <= 0) return;
        var pct = Math.min(100, (v.currentTime / v.duration) * 100);
        var f = doc.getElementById('__fwprogfill');
        if (f) f.style.width = pct + '%';
        }, 250);
    }
    create();
    })();

  var YT_LOGO =
    '<span style="display:flex;align-items:center;justify-content:center;gap:8px;pointer-events:none">' +
    '<svg width="30" height="21" viewBox="0 0 30 21" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="30" height="21" rx="6" fill="#FF0000"/><path d="M12 6.2v8.6L19.5 10.5z" fill="#fff"/></svg>' +
    '<span style="color:#fff;font-weight:700;font-size:16px">YouTube</span></span>';

  function hideAppPrompt() {
    try {
      var all = doc.querySelectorAll('button, a, span, div, yt-formatted-string, [role="button"]');
      for (var i = 0; i < all.length; i++) {
        var node = all[i];
        if (node.__fwDone || node.children.length > 0) continue;
        var t = (node.textContent || '').trim();
        if (!/^open\\s+(the\\s+)?(youtube\\s+)?app$/i.test(t)) continue;
        var btn = node.closest('button, a, [role="button"], ytm-button-renderer, yt-button-shape, c3-button-renderer') || node.parentElement;
        if (!btn || btn.__fwDone) continue;
        btn.__fwDone = true;
        node.__fwDone = true;
        // Hide the "Open YouTube app" button entirely (Sign In / Cancel stay visible)
        btn.style.setProperty('display', 'none', 'important');
        btn.style.setProperty('pointer-events', 'none', 'important');
      }
    } catch (e) {}
  }
  setInterval(hideAppPrompt, 500);

  /* ---- Hide YouTube Shorts header (logo, search, 3 dots) ---- */
  function hideShortsHeader() {
    try {
      // Method 1: hide any element containing the YouTube logo in the top area
      var headerEls = doc.querySelectorAll(
        'ytm-mobile-topbar-renderer, ytm-shorts-header, ytm-header-bar, ' +
        'header, [role="banner"], ytm-mobile-topbar'
      );
      for (var i = 0; i < headerEls.length; i++) {
        var el = headerEls[i];
        var rect = el.getBoundingClientRect();
        // Only hide headers near the top of the viewport
        if (rect.top < 100 && rect.height < 100) {
          el.style.setProperty('display', 'none', 'important');
        }
      }

      // Method 2: hide the YouTube logo link in the top area
      var logoLinks = doc.querySelectorAll('a[href="/"], a[title="YouTube"]');
      for (var j = 0; j < logoLinks.length; j++) {
        var link = logoLinks[j];
        var r = link.getBoundingClientRect();
        if (r.top < 100) {
          // Walk up to the containing header
          var parent = link.parentElement;
          for (var k = 0; k < 4 && parent; k++) {
            if (parent.tagName === 'HEADER' || parent.tagName === 'YTM-HEADER-BAR' ||
                parent.tagName === 'YTM-MOBILE-TOPBAR-RENDERER' ||
                parent.getAttribute('role') === 'banner') {
              parent.style.setProperty('display', 'none', 'important');
              break;
            }
            parent = parent.parentElement;
          }
        }
      }
    } catch (e) {}
  }
  setInterval(hideShortsHeader, 500);

  doc.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a, button, [role="button"]') : null;
    if (!el) return;
    var t = (el.textContent || '').trim();
    var h = (el.getAttribute && el.getAttribute('href')) || '';
    if (/^open\\s+(the\\s+)?(youtube\\s+)?app$/i.test(t) || /^(intent|vnd\\.youtube|youtube):/i.test(h)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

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
      if (++n > 50) { clearInterval(timer); return; }
      if (forced) return;
      var v = bestVideo();
      if (!v) return;
      if (!v.paused) {
        done = true; clearInterval(timer);
        if (!startedSent) { startedSent = true; post({ t: 'started' }); }
        return;
      }
      if (!done) v.muted = true;
      var p; try { p = v.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () {});
    }, 300);
  }

  var st = {};
  try { st = JSON.parse(sessionStorage.getItem('__fwseen') || '{}'); } catch (e) {}
  var seen = st.seen || [], pos = typeof st.pos === 'number' ? st.pos : -1;
  var swipeDir = 0, ty = 0, dirT = null;

  function saveSeen() {
    try { sessionStorage.setItem('__fwseen', JSON.stringify({ seen: seen, pos: pos })); } catch (e) {}
  }
  function curId() {
    var m = location.pathname.match(/^\\/shorts\\/([\\w-]+)/);
    return m ? m[1] : null;
  }
  doc.addEventListener('touchstart', function (e) {
    if (e.touches && e.touches.length === 1) ty = e.touches[0].clientY;
  }, { passive: true, capture: true });
  doc.addEventListener('touchend', function (e) {
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    var dy = t.clientY - ty;
    swipeDir = Math.abs(dy) < 40 ? 0 : (dy > 0 ? -1 : 1);
    clearTimeout(dirT);
    dirT = setTimeout(function () { swipeDir = 0; }, 1500);
  }, { passive: true, capture: true });

  setInterval(function () {
    var id = curId();
    if (!id || seen[pos] === id) return;
    if (swipeDir === -1 && pos > 0) {
      swipeDir = 0;
      var want = seen[pos - 1];
      pos--;
      saveSeen();
      if (id !== want) location.replace('/shorts/' + want);
      return;
    }
    swipeDir = 0;
    seen = seen.slice(0, pos + 1);
    seen.push(id);
    if (seen.length > 30) seen.shift();
    pos = seen.length - 1;
    saveSeen();
  }, 400);

  window.__fwy = {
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

const YT_ALLOWED =
  /^https:\/\/([\w-]+\.)?(youtube\.com|ytimg\.com|googlevideo\.com|gstatic\.com|googleapis\.com|ggpht\.com|google\.com|googleusercontent\.com|google\.co\.in)/;
const IG_ALLOWED =
  /^https:\/\/([\w-]+\.)?(instagram\.com|facebook\.com|cdninstagram\.com|fbcdn\.net)/;

export type Src = "yt" | "ig";

type HostRect = { x: number; y: number; w: number; h: number };

type Ctx = {
  ready: Record<Src, boolean>;
  source: Src;
  setSource: (s: Src) => void;
  setHostRect: (r: HostRect | null) => void;
  pause: (src: Src) => void;
  resume: (src: Src) => void;
  boxH: number;
  setBoxH: (h: number) => void;
  /** NEW: try WebView.goBack(); if it can't go back, reload the base URL. */
  goBackOrReset: (src: Src, onAlreadyAtBase?: () => void) => void;
  /** NEW: hard-reset a source to its base URL (Shorts / Reels). */
  resetToBase: (src: Src) => void;
};

const ReelsCtx = createContext<Ctx | null>(null);

export function ReelsProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const ytRef = useRef<WebView>(null);
  const igRef = useRef<WebView>(null);

  const [ready, setReady] = useState<Record<Src, boolean>>({
    yt: false,
    ig: false,
  });
  const [source, setSourceState] = useState<Src>("yt");
  const sourceRef = useRef<Src>("yt");
  sourceRef.current = source;

  const [boxH, setBoxH] = useState(0);
  const [navExtra, setNavExtra] = useState(cachedNavH || NAV_FALLBACK);
  const [igReserved, setIgReserved] = useState<number | null>(
    cachedReserved || null,
  );

  const [hostRect, setHostRectState] = useState<HostRect | null>(null);
  const attachedRef = useRef(false);
  attachedRef.current = !!hostRect;

  const setHostRect = useCallback((r: HostRect | null) => {
    setHostRectState(r);
  }, []);

  // Keep the provider's boxH in sync with the measured host rect, so the
  // IG clip math (igStyle) has a valid height the moment the overlay attaches.
  useEffect(() => {
    if (hostRect) setBoxH(hostRect.h);
  }, [hostRect?.h]);

  const [mountYt, setMountYt] = useState(false);
  const [mountIg, setMountIg] = useState(false);

  const exitCallbackRef = useRef<(() => void) | null>(null);

  const onYtMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m?.t === "exitReels") {
        exitCallbackRef.current?.();
      }
    } catch {}
  }, []);

  useEffect(() => {
    const t1 = setTimeout(() => setMountYt(true), 1500);
    const t2 = setTimeout(() => setMountIg(true), 3000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  const inject = useCallback((src: Src, action: "resume" | "pause") => {
    const ref = src === "yt" ? ytRef : igRef;
    const obj = src === "yt" ? "__fwy" : "__fw";
    ref.current?.injectJavaScript(
      `window.${obj}&&window.${obj}.${action}();true;`,
    );
  }, []);

  const pause = useCallback((src: Src) => inject(src, "pause"), [inject]);
  const resume = useCallback((src: Src) => inject(src, "resume"), [inject]);

  const goBackOrReset = useCallback(
    (src: Src, onAlreadyAtBase?: () => void) => {
      const ref = src === "yt" ? ytRef : igRef;
      const base = src === "yt" ? YT_URL : REELS_URL;
      const wv = ref.current;

      exitCallbackRef.current = onAlreadyAtBase || null;

      if (!wv) {
        onAlreadyAtBase?.();
        return;
      }

      wv.injectJavaScript(`
        (function(){
          try {
            var href = window.location.href || "";
            var base = ${JSON.stringify(base)};
            var onLogin = /accounts\\.google\\.com|accounts\\/login|challenge|checkpoint/i.test(href);
            var atBase = (href === base) || (href.indexOf(base) === 0);

            if (onLogin) {
              window.location.replace(base);
              return;
            }

            if (atBase && window.history.length <= 1) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ t: 'exitReels' }));
              return;
            }

            if (window.history.length > 1) {
              window.history.back();
            } else {
              window.location.replace(base);
            }
          } catch (e) {
            try {
              window.ReactNativeWebView.postMessage(JSON.stringify({ t: 'exitReels' }));
            } catch (e2) {}
          }
        })();
        true;
      `);
    },
    [],
  );

  const resetToBase = useCallback((src: Src) => {
    const ref = src === "yt" ? ytRef : igRef;
    const base = src === "yt" ? YT_URL : REELS_URL;
    ref.current?.injectJavaScript(
      `window.location.replace(${JSON.stringify(base)}); true;`,
    );
  }, []);

  const setSource = useCallback((s: Src) => {
    sourceRef.current = s;
    setSourceState(s);
  }, []);

  // When the reels screen finishes measuring its webBox, keep boxH aligned
  // with the measured height so igStyle's clip math is correct on the very
  // first attach (before the screen's own onLayout fires setBoxH).
  useEffect(() => {
    if (hostRect) setBoxH(hostRect.h);
  }, [hostRect?.h]);

  const onIgMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m?.t === "exitReels") {
        exitCallbackRef.current?.();
        return;
      }
      if (m?.t === "res" && m.h >= 20 && m.h <= 140) {
        cachedReserved = m.h;
        setIgReserved((prev) =>
          prev != null && Math.abs(prev - m.h) <= 1 ? prev : m.h,
        );
      } else if (m?.t === "nav" && m.h >= 30 && m.h <= 140) {
        cachedNavH = m.h;
        setNavExtra((prev) => (Math.abs(prev - m.h) <= 1 ? prev : m.h));
      }
    } catch {}
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") {
        inject("yt", "pause");
        inject("ig", "pause");
      } else if (attachedRef.current) {
        inject(sourceRef.current, "resume");
      }
    });
    return () => sub.remove();
  }, [inject]);

  const bg = isDark ? "#0F172A" : "#FFFFFF";

  const igStyle = useMemo(
    () => ({
      position: "absolute" as const,
      top: 0,
      left: 0,
      right: 0,
      height:
        boxH > 0
          ? boxH + (igReserved ?? Math.max(0, navExtra - NAV_TRIM)) + IG_FINE
          : 900,
      backgroundColor: bg,
    }),
    [boxH, navExtra, igReserved, bg],
  );

  const ytStyle = useMemo(
    () => ({
      position: "absolute" as const,
      top: 0,
      left: 0,
      right: 0,
      height: boxH > 0 ? boxH : 900,
      backgroundColor: "#000",
    }),
    [boxH],
  );

  const hostStyle = hostRect
    ? {
        position: "absolute" as const,
        left: hostRect.x,
        top: hostRect.y,
        width: hostRect.w,
        height: hostRect.h,
        opacity: 1,
        zIndex: 50,
        pointerEvents: "auto" as const,
        overflow: "hidden" as const,
        backgroundColor: bg,
      }
    : {
        position: "absolute" as const,
        left: -9999,
        top: 0,
        width: 1,
        height: 1,
        opacity: 0,
        zIndex: -1,
        pointerEvents: "none" as const,
        backgroundColor: bg,
      };

  const value: Ctx = {
    ready,
    source,
    setSource,
    setHostRect,
    pause,
    resume,
    boxH,
    setBoxH,
    goBackOrReset,
    resetToBase,
  };

  return (
    <ReelsCtx.Provider value={value}>
      {children}
      <View style={hostStyle}>
        {mountYt && (
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents={source === "yt" ? "auto" : "none"}
          >
            <WebView
              ref={ytRef}
              source={{ uri: YT_URL }}
              style={[ytStyle, source !== "yt" && { opacity: 0 }]}
              userAgent={USER_AGENT}
              domStorageEnabled
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              javaScriptEnabled
              cacheEnabled
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              allowsFullscreenVideo
              setSupportMultipleWindows={false}
              overScrollMode="never"
              bounces={false}
              startInLoadingState={false}
              injectedJavaScriptBeforeContentLoaded={YT_JS}
              injectedJavaScript={YT_JS}
              onMessage={onYtMessage}
              onLoadEnd={() => {
                setReady((r) => (r.yt ? r : { ...r, yt: true }));
                inject("yt", "pause");
              }}
              onShouldStartLoadWithRequest={(req) => {
                if (!/^(https?:|about:)/i.test(req.url)) return false;

                // ✅ Allow Google sign-in flow so the "Sign In" button works
                if (/accounts\.google\.com/i.test(req.url)) return true;

                if (!YT_ALLOWED.test(req.url) && req.url.startsWith("http")) {
                  Linking.openURL(req.url);
                  return false;
                }
                return true;
              }}
            />
          </View>
        )}
        {mountIg && (
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents={source === "ig" ? "auto" : "none"}
          >
            <WebView
              ref={igRef}
              source={{ uri: REELS_URL }}
              style={[igStyle, source !== "ig" && { opacity: 0 }]}
              userAgent={USER_AGENT}
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              domStorageEnabled
              javaScriptEnabled
              cacheEnabled
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              allowsFullscreenVideo
              setSupportMultipleWindows={false}
              overScrollMode="never"
              bounces={false}
              startInLoadingState={false}
              injectedJavaScriptBeforeContentLoaded={PAGE_JS}
              injectedJavaScript={PAGE_JS}
              onMessage={onIgMessage}
              onLoadEnd={() => {
                setReady((r) => (r.ig ? r : { ...r, ig: true }));
                // Pause immediately — do NOT let IG's auto() attempt play()
                // while we're not on the reels screen; that triggers IG's
                // login redirect for logged-out sessions.
                inject("ig", "pause");
              }}
              onShouldStartLoadWithRequest={(req) => {
                // Block Instagram login page, stay on Reels
                if (!IG_ALLOWED.test(req.url) && req.url.startsWith("http")) {
                  Linking.openURL(req.url);
                  return false;
                }
                return true;
              }}
            />
          </View>
        )}
      </View>
    </ReelsCtx.Provider>
  );
}

export function useReels() {
  const ctx = useContext(ReelsCtx);
  if (!ctx) throw new Error("useReels must be used inside ReelsProvider");
  return ctx;
}
