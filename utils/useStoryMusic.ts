import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useEffect } from "react";

export function useStoryMusic(
  url: string | null | undefined,
  shouldPlay: boolean,
  storyId?: number,
) {
  const player = useAudioPlayer(url ? { uri: url } : null);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!url) return;
    player.loop = true;
    player.seekTo(0);
  }, [player, url, storyId]);

  useEffect(() => {
    if (url && shouldPlay) player.play();
    else player.pause();
  }, [player, url, shouldPlay, storyId]);
}