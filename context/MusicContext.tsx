import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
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
  MusicTrack,
  markTrackCompleted,
  likeTrack,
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

  const playerRef = useRef<AudioPlayer | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const currentRef = useRef<MusicTrack | null>(null);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>("off");
  const historyRef = useRef<number[]>([]);
  const lockActiveRef = useRef(false);

  const getPlayer = (): AudioPlayer => {
    if (playerRef.current) return playerRef.current;

    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});

    const p = createAudioPlayer(null);
    p.addListener("playbackStatusUpdate", (st: any) => {
      setPlaying(!!st.playing);
      setLoading(!st.isLoaded || !!st.isBuffering);
      if (typeof st.currentTime === "number") setPosition(st.currentTime);
      if (typeof st.duration === "number") setDuration(st.duration);
      if (st.didJustFinish) handleFinished();
    });
    playerRef.current = p;
    return p;
  };

  const APP_LOGO = "https://taskcare360.pythonanywhere.com/static/favicon.png";

  const setLockScreen = (t: MusicTrack) => {
    const p = playerRef.current;
    if (!p) return;

    const meta = {
      title: t.title,
      artist: t.artist,
      artworkUrl: (t as any).image || APP_LOGO,
    };

    try {
      if (!lockActiveRef.current) {
        p.setActiveForLockScreen(true, meta, {
          showNext: true,
          showPrevious: true,
          showSeek: true,
        });
        lockActiveRef.current = true;
      } else {
        p.updateLockScreenMetadata(meta);
      }
    } catch {}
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

    const uri = absoluteStreamUrl(t);
    const p = getPlayer();
    setLockScreen(t);

    try {
      await p.replace({ uri });
      await p.play();
    } catch (e) {
      console.warn("loadTrack failed:", uri, e);
      setLoading(false);
      setPlaying(false);
    }
  };

  const pickNextIndex = (): number | null => {
    const len = queueRef.current.length;
    const cur = indexRef.current;
    if (len === 0) return null;
    if (shuffleRef.current && len > 1) {
      let n = cur;
      while (n === cur) n = Math.floor(Math.random() * len);
      return n;
    }
    const n = cur + 1;
    if (n < len) return n;
    if (repeatRef.current === "all") return 0;
    return null;
  };

  const goNext = (auto: boolean) => {
    const n = pickNextIndex();
    if (n === null) {
      if (auto) {
        const p = playerRef.current;
        if (p) {
          p.pause();
          p.seekTo(0).catch(() => {});
        }
        setPlaying(false);
      }
      return;
    }
    historyRef.current.push(indexRef.current);
    loadTrack(n);
  };

  async function handleFinished() {
    const t = currentRef.current;
    if (t) {
      markTrackCompleted(t.id).catch(() => {});
    }
    if (repeatRef.current === "one") {
      const p = playerRef.current;
      if (p) {
        p.seekTo(0).catch(() => {});
        p.play();
      }
      return;
    }
    goNext(true);
  }

  const api = useMemo(
    () => ({
      playQueue: (
        tracks: MusicTrack[],
        startIndex: number,
        shuffleOn?: boolean,
      ) => {
        if (!tracks.length) return;
        queueRef.current = tracks;
        historyRef.current = [];
        setQueue(tracks);
        if (shuffleOn !== undefined) {
          shuffleRef.current = shuffleOn;
          setShuffle(shuffleOn);
        }
        loadTrack(Math.min(Math.max(startIndex, 0), tracks.length - 1));
      },
      togglePlay: () => {
        const p = playerRef.current;
        if (!p || !currentRef.current) return;
        if (p.playing) p.pause();
        else p.play();
      },
      next: () => goNext(false),
      prev: () => {
        const p = playerRef.current;
        if (!p) return;
        if (p.currentTime > 3) {
          p.seekTo(0).catch(() => {});
          return;
        }
        const back = historyRef.current.pop();
        if (back !== undefined) loadTrack(back);
        else if (indexRef.current > 0) loadTrack(indexRef.current - 1);
        else p.seekTo(0).catch(() => {});
      },
      seek: (seconds: number) => {
        const p = playerRef.current;
        if (p) p.seekTo(Math.max(0, seconds)).catch(() => {});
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
        const p = playerRef.current;
        if (p) {
          try {
            p.pause();
            p.clearLockScreenControls();
          } catch {}
        }
        lockActiveRef.current = false;
        queueRef.current = [];
        historyRef.current = [];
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
        playerRef.current?.remove();
      } catch {}
      playerRef.current = null;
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
