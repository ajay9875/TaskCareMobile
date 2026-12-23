import {
  createAudioPlaylist,
  setAudioModeAsync,
  type AudioPlaylist,
} from "expo-audio";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  absoluteStreamUrl,
  likeTrack,
  markTrackCompleted,
  MusicTrack,
  unlikeTrack,
} from "../utils/musicApi";

export type RepeatMode = "off" | "all" | "one";

type Ctx = {
  current: MusicTrack | null;
  queue: MusicTrack[];
  playing: boolean;
  loading: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  expanded: boolean;
  position: number;
  duration: number;
  playQueue: (
    tracks: MusicTrack[],
    startIndex: number,
    shuffleOn?: boolean,
  ) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  stop: () => void;
  setExpanded: (v: boolean) => void;
  toggleFavorite: (track?: MusicTrack | null) => Promise<void>;
};

const MusicContext = createContext<Ctx | null>(null);

export const useMusic = () => {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error("useMusic must be used inside <MusicProvider>");
  return ctx;
};

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<MusicTrack | null>(null);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [expanded, setExpandedState] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  const playlistRef = useRef<AudioPlaylist | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const currentRef = useRef<MusicTrack | null>(null);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>("off");
  const lockActiveRef = useRef(false);

  const APP_LOGO = "https://taskcare360.pythonanywhere.com/static/favicon.png";

  const setLockScreen = (t: MusicTrack) => {
    const pl = playlistRef.current;
    if (!pl) return;

    const meta = {
      title: t.title,
      artist: t.artist || "Unknown artist",
      artworkUrl: (t as any).image || APP_LOGO,
    };

    try {
      if (!lockActiveRef.current) {
        pl.setActiveForLockScreen(true, meta, {
          showNextTrack: true,
          showPreviousTrack: true,
          showSeekForward: true,
          showSeekBackward: true,
          isLiveStream: false, // 👈 CRITICAL: allows draggable progress bar
        });
        lockActiveRef.current = true;
      } else {
        pl.updateLockScreenMetadata(meta);
      }
    } catch (e) {
      console.warn("Lock screen setup failed:", e);
    }
  };

  const getPlaylist = (): AudioPlaylist => {
    if (playlistRef.current) return playlistRef.current;

    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});

    const pl = createAudioPlaylist({
      sources: [],
      loop: "none",
    });

    pl.addListener("playlistStatusUpdate", (st: any) => {
      setPlaying(!!st.playing);
      setLoading(!st.isLoaded || !!st.isBuffering);
      if (typeof st.currentTime === "number") setPosition(st.currentTime);
      if (typeof st.duration === "number") setDuration(st.duration);

      const idx = st.currentIndex ?? 0;
      const t = queueRef.current[idx];
      if (t && currentRef.current?.id !== t.id) {
        currentRef.current = t;
        indexRef.current = idx;
        setCurrent(t);
        setLockScreen(t);
      }

      if (st.didJustFinish) handleFinished();
    });

    pl.addListener("trackChanged", (data: any) => {
      const idx = data.currentIndex ?? 0;
      const t = queueRef.current[idx];
      if (t) {
        currentRef.current = t;
        indexRef.current = idx;
        setCurrent(t);
        setLockScreen(t);
      }
    });

    playlistRef.current = pl;
    return pl;
  };

  const loadTrack = async (index: number) => {
    const t = queueRef.current[index];
    if (!t) return;

    indexRef.current = index;
    currentRef.current = t;
    setCurrent(t);
    setLoading(true);
    setPosition(0);
    setDuration(t.duration_seconds ?? 0);

    const pl = getPlaylist();

    try {
      pl.skipTo(index);
      pl.play();

      // 👈 Activate lock screen AFTER play starts
      setTimeout(() => {
        setLockScreen(t);
      }, 300);
    } catch (e) {
      console.warn("loadTrack failed:", index, e);
      setLoading(false);
      setPlaying(false);
    }
  };

  const handleFinished = async () => {
    const t = currentRef.current;
    if (t) {
      markTrackCompleted(t.id).catch(() => {});
    }

    if (repeatRef.current === "one") {
      const pl = playlistRef.current;
      if (pl) {
        pl.seekTo(0).catch(() => {});
        pl.play();
      }
      return;
    }

    // Let the native playlist handle advancing.
    // If repeat is off and at the end, stop.
    const pl = playlistRef.current;
    if (!pl) return;

    const len = queueRef.current.length;
    const cur = indexRef.current;

    if (shuffleRef.current && len > 1) {
      let n = cur;
      while (n === cur) n = Math.floor(Math.random() * len);
      pl.skipTo(n);
      pl.play();
      return;
    }

    if (cur + 1 < len) {
      pl.next();
      return;
    }

    if (repeatRef.current === "all") {
      pl.skipTo(0);
      pl.play();
      return;
    }

    // End of queue, repeat off
    pl.pause();
    pl.seekTo(0).catch(() => {});
    setPlaying(false);
  };

  const api = useMemo(
    () => ({
      playQueue: (
        tracks: MusicTrack[],
        startIndex: number,
        shuffleOn?: boolean,
      ) => {
        if (!tracks.length) return;
        queueRef.current = tracks;
        setQueue(tracks);

        if (shuffleOn !== undefined) {
          shuffleRef.current = shuffleOn;
          setShuffle(shuffleOn);
        }

        // Rebuild the native playlist with the new queue
        const pl = getPlaylist();
        pl.clear();
        
        for (const tr of tracks) {
          pl.add({
            uri: absoluteStreamUrl(tr),
            title: tr.title,
            artist: tr.artist || "Unknown artist",
            duration: tr.duration_seconds ?? 0, // 👈 helps Android enable scrubbing
          });
        }

        // Set loop mode on the native playlist
        pl.loop =
          repeatRef.current === "all"
            ? "all"
            : repeatRef.current === "one"
              ? "single"
              : "none";

        loadTrack(Math.min(Math.max(startIndex, 0), tracks.length - 1));
      },

      togglePlay: () => {
        const pl = playlistRef.current;
        if (!pl || !currentRef.current) return;
        if (pl.playing) pl.pause();
        else pl.play();
      },

      next: () => {
        const pl = playlistRef.current;
        if (!pl) return;
        pl.next();
      },

      prev: () => {
        const pl = playlistRef.current;
        if (!pl) return;
        if (pl.currentTime > 3) {
          pl.seekTo(0).catch(() => {});
          return;
        }
        pl.previous();
      },

      seek: (seconds: number) => {
        const pl = playlistRef.current;
        if (pl) pl.seekTo(Math.max(0, seconds)).catch(() => {});
      },

      toggleShuffle: () => {
        shuffleRef.current = !shuffleRef.current;
        setShuffle(shuffleRef.current);
      },

      cycleRepeat: () => {
        const nextMode: RepeatMode =
          repeatRef.current === "off"
            ? "all"
            : repeatRef.current === "all"
              ? "one"
              : "off";
        repeatRef.current = nextMode;
        setRepeat(nextMode);

        const pl = playlistRef.current;
        if (pl) {
          pl.loop =
            nextMode === "all" ? "all" : nextMode === "one" ? "single" : "none";
        }
      },

      toggleFavorite: async (track?: MusicTrack | null) => {
        const t = track ?? currentRef.current;
        if (!t) return;
        const nextFav = !t.is_favorite;

        const updated: MusicTrack = { ...t, is_favorite: nextFav };
        currentRef.current = updated;
        setCurrent((c) => (c && c.id === t.id ? updated : c));

        const ok = nextFav ? await likeTrack(t.id) : await unlikeTrack(t.id);
        if (!ok) {
          currentRef.current = t;
          setCurrent((c) => (c && c.id === t.id ? t : c));
        }
      },

      setExpanded: (v: boolean) => setExpandedState(v),

      stop: () => {
        const pl = playlistRef.current;
        if (pl) {
          try {
            pl.pause();
            pl.clearLockScreenControls();
            pl.clear();
          } catch {}
        }
        lockActiveRef.current = false;
        queueRef.current = [];
        currentRef.current = null;
        setQueue([]);
        setCurrent(null);
        setPlaying(false);
        setLoading(false);
        setExpandedState(false);
        setPosition(0);
        setDuration(0);
      },
    }),
    [],
  );

  useEffect(() => {
    return () => {
      try {
        playlistRef.current?.destroy();
      } catch {}
      playlistRef.current = null;
    };
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ...api,
      current,
      queue,
      playing,
      loading,
      shuffle,
      repeat,
      expanded,
      position,
      duration,
    }),
    [
      api,
      current,
      queue,
      playing,
      loading,
      shuffle,
      repeat,
      expanded,
      position,
      duration,
    ],
  );

  return (
    <MusicContext.Provider value={value}>{children}</MusicContext.Provider>
  );
}
