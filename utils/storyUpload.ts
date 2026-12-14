import Constants from "expo-constants";
import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { fetch } from "expo/fetch";
import { Alert } from "react-native";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_VIDEO_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_VIDEO_SECONDS = 30;

// ✅ SAFE IMPORT
// ✅ SAFE IMPORT (no appOwnership check — relies on try/catch)
let showEditor: any = null;
let VideoTrimModule: any = null;

try {
  VideoTrimModule = require("react-native-video-trim");
  showEditor = VideoTrimModule?.showEditor ?? null;
} catch (e) {
  console.log("Video trim module not available:", e);
}

export type StoryUploadResult = {
  ok: boolean;
  canceled?: boolean;
  error?: string;
  data?: any;
};

export type ProgressState = null | {
  stage: "compressing";
  kind: "image" | "video";
};

/**
 * @param onProgress optional callback — your screen can render a
 *   "Compressing file…" dialog/sheet while compression runs.
 */
export async function pickAndUploadStory(
  onProgress?: (state: ProgressState) => void,
): Promise<StoryUploadResult> {
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsEditing: true,
      quality: 1,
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
  const form = new FormData();

  // ==========================================
  // 🎬 VIDEO (Always open editor first)
  // ==========================================
  if (isVideo) {
    const hasEditorApi =
      showEditor &&
      VideoTrimModule &&
      typeof VideoTrimModule.showEditor === "function" &&
      typeof VideoTrimModule.onFinishTrimming === "function" &&
      typeof VideoTrimModule.onCancelTrimming === "function";

    if (hasEditorApi) {
      try {
        const VideoTrim = VideoTrimModule;
        let videoUriToProcess = a.uri;

        // 1. ALWAYS open trim editor first
        const trimmedVideo = await new Promise<any>((resolve, reject) => {
          let settled = false;
          const done = (v: any) => {
            if (settled) return;
            settled = true;
            try {
              finishSub.remove();
            } catch {}
            try {
              cancelSub.remove();
            } catch {}
            resolve(v);
          };
          const fail = (e: any) => {
            if (settled) return;
            settled = true;
            try {
              finishSub.remove();
            } catch {}
            try {
              cancelSub.remove();
            } catch {}
            reject(e);
          };

          const finishSub = VideoTrim.onFinishTrimming((event: any) => {
            if (event?.outputPath) {
              done({
                trimmedUri: event.outputPath,
                trimmedDuration: event.duration,
              });
            } else {
              fail(new Error("No output path returned"));
            }
          });

          const cancelSub = VideoTrim.onCancelTrimming(() => done(null));

          VideoTrim.showEditor(videoUriToProcess, {
            maxDuration: MAX_VIDEO_SECONDS,
            minDuration: 1,
          }).catch((err: any) => fail(err));
        });

        if (!trimmedVideo) return { ok: false, canceled: true };

        // 2. AFTER editor: check size
        let file = new File(trimmedVideo.trimmedUri);
        const editedSize = file.size || 0;

        if (editedSize > MAX_VIDEO_BYTES) {
          const sizeInMB = (editedSize / (1024 * 1024)).toFixed(1);

          const shouldCompress = await new Promise<boolean>((resolve) => {
            Alert.alert(
              "Video Too Large",
              `This video is ${sizeInMB} MB after editing. Maximum is 20 MB. Compress it to upload?`,
              [
                {
                  text: "Cancel",
                  style: "cancel",
                  onPress: () => resolve(false),
                },
                { text: "Compress", onPress: () => resolve(true) },
              ],
            );
          });

          if (!shouldCompress) return { ok: false, canceled: true };

          onProgress?.({ stage: "compressing", kind: "video" });
          let compressedResult: any;
          try {
            if (typeof VideoTrim.compress !== "function") {
              throw new Error(
                "Your current video trimmer library does not support compression. Please update react-native-video-trim, or trim the video shorter.",
              );
            }
            compressedResult = await VideoTrim.compress(
              trimmedVideo.trimmedUri,
              {
                quality: "medium",
              },
            );
          } finally {
            onProgress?.(null);
          }

          const outPath =
            compressedResult?.outputPath ||
            compressedResult?.path ||
            (typeof compressedResult === "string" ? compressedResult : null);

          if (!outPath) {
            return { ok: false, error: "Compression did not return a file." };
          }

          file = new File(outPath);
          if (file.size && file.size > MAX_VIDEO_BYTES) {
            return {
              ok: false,
              error:
                "The video is still too large after compression (max 20 MB).",
            };
          }
        }

        form.append("file", file as any);
        form.append(
          "duration",
          String(Math.round(trimmedVideo.trimmedDuration || 0)),
        );
      } catch (err: any) {
        console.log("Video processing error:", err);
        onProgress?.(null);
        const msg =
          typeof err === "string"
            ? err
            : err?.message || "Failed to process video.";
        return { ok: false, error: msg };
      }
    } else {
      // Fallback (Expo Go / no native module)
      console.log("Skipping video trim (module not available).");
      const size = a.fileSize ?? new File(a.uri).size ?? 0;
      if (size > MAX_VIDEO_BYTES) {
        return {
          ok: false,
          error:
            "Video too large (max 20 MB). Compression/trimming require the full app build.",
        };
      }
      const file = new File(a.uri);
      form.append("file", file as any);
      form.append("duration", String(Math.round((a.duration ?? 0) / 1000)));
    }
  }

  // ==========================================
  // 🖼️ IMAGE
  // ==========================================
  else {
    try {
      // 1. Check ORIGINAL size first — so we tell the user the real size
      const originalFile = new File(a.uri);
      const originalSize = originalFile.size || a.fileSize || 0;

      if (originalSize > MAX_IMAGE_BYTES) {
        const sizeInMB = (originalSize / (1024 * 1024)).toFixed(1);

        const userWantsToCompress = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "Image Too Large",
            `This image is ${sizeInMB} MB (limit 20 MB). Compress it to upload?`,
            [
              {
                text: "Cancel",
                style: "cancel",
                onPress: () => resolve(false),
              },
              { text: "Compress", onPress: () => resolve(true) },
            ],
          );
        });

        if (!userWantsToCompress) return { ok: false, canceled: true };
      }

      // 2. Always apply light compression/limit (high quality)
      onProgress?.({ stage: "compressing", kind: "image" });
      let finalFile: File;
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          a.uri,
          [{ resize: { width: 1080 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
        );
        finalFile = new File(manipulated.uri);

        // 3. If still > limit, heavy-compress
        if (finalFile.size && finalFile.size > MAX_IMAGE_BYTES) {
          const highlyCompressed = await ImageManipulator.manipulateAsync(
            a.uri,
            [{ resize: { width: 800 } }],
            { compress: 0.5, format: ImageManipulator.SaveFormat.JPEG },
          );
          finalFile = new File(highlyCompressed.uri);
        }
      } finally {
        onProgress?.(null);
      }

      if (finalFile!.size && finalFile!.size > MAX_IMAGE_BYTES) {
        return {
          ok: false,
          error:
            "Image is still too large after compression. Please choose a smaller image.",
        };
      }

      form.append("file", finalFile as any);
    } catch (err: any) {
      console.log("Image resize error:", err);
      onProgress?.(null);
      return { ok: false, error: "Failed to process image." };
    }
  }

  // ==========================================
  // 🚀 UPLOAD
  // ==========================================
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    isVideo ? 120_000 : 60_000,
  );

  try {
    const res = await fetch(`${API_BASE}/stories`, {
      method: "POST",
      credentials: "include",
      body: form as any,
      signal: controller.signal,
    });

    const text = await res.text();
    let data: any;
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
