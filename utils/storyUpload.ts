import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { fetch } from "expo/fetch"; // 🚨 Use Expo's fetch, NOT global fetch

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 30;

export type StoryUploadResult = {
  ok: boolean;
  canceled?: boolean;
  error?: string;
  data?: any;
};

export async function pickAndUploadStory(): Promise<StoryUploadResult> {
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.8,
      videoMaxDuration: MAX_VIDEO_SECONDS,
    });
  } catch (e: any) {
    return { ok: false, error: e?.message || "Couldn't open your gallery." };
  }
  if (result.canceled || !result.assets?.length) {
    return { ok: false, canceled: true };
  }

  const a = result.assets[0];
  const isVideo = a.type === "video";
  const mime = (a.mimeType || "").toLowerCase();
  const ext = (a.fileName || a.uri).split(".").pop()?.toLowerCase() || "";

  const form = new FormData();

  if (isVideo) {
    const seconds = (a.duration ?? 0) / 1000;
    if (seconds > MAX_VIDEO_SECONDS + 1) {
      return {
        ok: false,
        error: `Video too long (max ${MAX_VIDEO_SECONDS} seconds).`,
      };
    }
    if (a.fileSize && a.fileSize > MAX_VIDEO_BYTES) {
      return { ok: false, error: "Video too large (max 10 MB)." };
    }
    const isMov = mime.includes("quicktime") || ext === "mov";
    if (!isMov && !(mime.includes("mp4") || ext === "mp4")) {
      return { ok: false, error: "Only MP4 or MOV videos are supported." };
    }

    // 🚨 Use Expo File object instead of { uri, name, type }
    const file = new File(a.uri);
    form.append("file", file);
    form.append("duration", String(Math.round(seconds)));
  } else {
    const isPng = mime === "image/png" || ext === "png";
    const isJpg =
      ["image/jpeg", "image/jpg"].includes(mime) ||
      ext === "jpg" ||
      ext === "jpeg";
    if (!isPng && !isJpg) {
      return {
        ok: false,
        error: "Only PNG, JPG or JPEG images are supported.",
      };
    }
    if (a.fileSize && a.fileSize > MAX_IMAGE_BYTES) {
      return { ok: false, error: "Image too large (max 10 MB)." };
    }

    // 🚨 Use Expo File object instead of { uri, name, type }
    const file = new File(a.uri);
    form.append("file", file);
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    isVideo ? 120_000 : 60_000,
  );

  try {
    // 🚨 Use expo/fetch instead of global fetch
    const res = await fetch(`${API_BASE}/stories`, {
      method: "POST",
      credentials: "include",
      body: form,
      signal: controller.signal,
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }

    if (res.status === 401) return { ok: false, error: "Session expired." };
    if (!res.ok)
      return {
        ok: false,
        error: data?.error || `Upload failed (HTTP ${res.status})`,
      };
    return { ok: true, data };
  } catch (e: any) {
    if (e?.name === "AbortError")
      return { ok: false, error: "Upload timed out." };
    return { ok: false, error: e?.message || "Network error." };
  } finally {
    clearTimeout(timer);
  }
}
