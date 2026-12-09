import * as ImagePicker from "expo-image-picker";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 45_000;

export type UploadResult = {
  ok: boolean;
  canceled?: boolean;
  error?: string;
  data?: any;
};

/**
 * Opens the gallery, then POSTs the image as base64 JSON.
 * path: "/profile/avatar" or "/stories"
 */
export async function pickAndUpload(opts: {
  path: string;
  square?: boolean;
}): Promise<UploadResult> {
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.6,
      base64: true,
      allowsEditing: !!opts.square,
      aspect: opts.square ? [1, 1] : undefined,
    });
  } catch (e: any) {
    return { ok: false, error: e?.message || "Couldn't open your photos." };
  }

  if (result.canceled || !result.assets?.length) {
    return { ok: false, canceled: true };
  }

  const a = result.assets[0];
  if (!a.base64) {
    return { ok: false, error: "Couldn't read the image. Try another one." };
  }
  // base64 is ~4/3 of the real size
  if (a.base64.length * 0.75 > MAX_BYTES) {
    return {
      ok: false,
      error: "Image too large. Please choose a smaller one.",
    };
  }

  const url = `${API_BASE}${opts.path}`;
  console.log("[upload] POST", url, "base64 chars:", a.base64.length);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ image_base64: a.base64 }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    console.log("[upload] status", res.status, data);

    if (res.status === 401) {
      return { ok: false, error: "Session expired. Please log in again." };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `Upload failed (HTTP ${res.status})`,
        data,
      };
    }
    return { ok: true, data };
  } catch (e: any) {
    console.log("[upload] ERROR:", e?.name, e?.message);
    if (e?.name === "AbortError") {
      return { ok: false, error: "Upload timed out. Please try again." };
    }
    return { ok: false, error: `Network error: ${e?.message || e}` };
  } finally {
    clearTimeout(timer);
  }
}
