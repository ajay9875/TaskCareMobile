import { File } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { fetch } from "expo/fetch";
import { Alert, NativeEventEmitter, NativeModules } from "react-native";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

const MAX_IMAGE_BYTES = 30 * 1024 * 1024; // 30 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_VIDEO_SECONDS = 30;

let VideoTrimDefault: any = null;
let showEditorFn: any = null;

try {
  const mod = require("react-native-video-trim");

  VideoTrimDefault = mod.default ?? mod;
  showEditorFn = mod.showEditor ?? VideoTrimDefault?.showEditor ?? null;

  console.log("[VT] Module loaded:", {
    showEditor: typeof showEditorFn,
    finishEvent: typeof VideoTrimDefault?.onFinishTrimming,
  });
} catch (e) {
  console.log("[VT] Video trim module unavailable:", e);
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

function normalizeVideoUri(path: string): string {
  const value = String(path ?? "").trim();

  if (!value) {
    throw new Error("Video output path is empty.");
  }

  if (/^(file|content):\/\//i.test(value)) {
    return value;
  }

  if (value.startsWith("/")) {
    return `file://${value}`;
  }

  throw new Error(`Invalid video output path: ${value}`);
}

function getVideoFile(uri: string): File {
  const file = new File(uri);

  if (!file.exists || !file.size || file.size <= 0) {
    throw new Error("Video file is missing or empty.");
  }

  return file;
}

function getFileSizeMB(file: File): string {
  return (file.size / (1024 * 1024)).toFixed(1);
}

function confirmImageUpload(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      "Ready to upload?",
      "Do you want to upload this image as your story?",
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => resolve(false),
        },
        {
          text: "Upload story",
          onPress: () => resolve(true),
        },
      ],
      { cancelable: false },
    );
  });
}

function confirmVideoUpload(sizeInMB: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      "Upload Story",
      `Your trimmed video is ${sizeInMB} MB. Do you want to upload this story?`,
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => resolve(false),
        },
        {
          text: "Upload Story",
          onPress: () => resolve(true),
        },
      ],
      { cancelable: false },
    );
  });
}

/**
 * Pick, trim, validate and upload a story.
 *
 * Video: no compression. The trimmed video must be 50 MB or less.
 * Image: retains the existing image resizing/compression behavior.
 */
export async function pickAndUploadStory(
  onProgress?: (state: ProgressState) => void,
  askCaption?: (info: {
    kind: "image" | "video";
    sizeMB?: string;
  }) => Promise<{ caption: string; trackId?: number } | null>,
  ): Promise<StoryUploadResult> {
    let caption = "";
    let trackId: number | undefined;
  let result: ImagePicker.ImagePickerResult;

  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsEditing: true,
      quality: 1,
    });
  } catch (e: any) {
    return {
      ok: false,
      error: e?.message || "Couldn't open your gallery.",
    };
  }

  if (result.canceled || !result.assets?.length) {
    return { ok: false, canceled: true };
  }

  const a = result.assets[0];
  const isVideo = a.type === "video";
  const form = new FormData();

  // ==========================================
  // VIDEO — TRIM, CHECK SIZE, CONFIRM & UPLOAD
  // ==========================================

  if (isVideo) {
    if (typeof showEditorFn !== "function") {
      return {
        ok: false,
        error:
          "Video editor is unavailable. Please rebuild the development app.",
      };
    }

    try {
      const hasNewArchEvents =
        typeof VideoTrimDefault?.onFinishTrimming === "function";

      const nativeMod = NativeModules?.VideoTrim;

      if (!hasNewArchEvents && !nativeMod) {
        return {
          ok: false,
          error:
            "Video trimming events are unavailable. Please rebuild the development app.",
        };
      }

      const trimmedVideo = await new Promise<any>((resolve, reject) => {
        let settled = false;
        let subs: any[] = [];
        let timeout: ReturnType<typeof setTimeout> | null = null;

        const cleanup = () => {
          subs.forEach((s) => {
            try {
              s?.remove?.();
            } catch {}
          });

          subs = [];

          if (timeout) {
            clearTimeout(timeout);
            timeout = null;
          }
        };

        const done = (value: any) => {
          if (settled) return;

          settled = true;
          cleanup();
          resolve(value);
        };

        const fail = (error: any) => {
          if (settled) return;

          settled = true;
          cleanup();
          reject(error);
        };

        const onFinish = (event: any) => {
          console.log("[VT] Trim finished:", event);

          const outputPath =
            event?.outputPath || event?.path || event?.output || event?.uri;

          if (!outputPath) {
            fail(new Error("Video editor did not return the trimmed file."));
            return;
          }

          // react-native-video-trim reports duration in milliseconds.
          const rawDuration = Number(event?.duration) || 0;

          const durationMs =
            rawDuration > 0
              ? rawDuration
              : Number(event?.endTime) > Number(event?.startTime)
                ? Number(event.endTime) - Number(event.startTime)
                : Number(a.duration) || 0;

          if (!durationMs || durationMs <= 0) {
            fail(new Error("Could not determine the trimmed video duration."));
            return;
          }

          if (durationMs > MAX_VIDEO_SECONDS * 1000) {
            fail(
              new Error(
                "The trimmed video exceeds the 30-second story limit. Please trim it again.",
              ),
            );
            return;
          }

          done({
            trimmedUri: outputPath,
            durationSeconds: Math.ceil(durationMs / 1000),
          });
        };

        const onCancel = () => {
          console.log("[VT] User cancelled video editing.");
          done(null);
        };

        const onError = (event: any) => {
          console.log("[VT] Video editor error:", event);

          fail(
            new Error(
              event?.message || "Video trimming failed. Please try again.",
            ),
          );
        };

        try {
          if (hasNewArchEvents) {
            const addEvent = (name: string, handler: (event: any) => void) => {
              const fn = VideoTrimDefault?.[name];

              if (typeof fn === "function") {
                const subscription = fn.call(VideoTrimDefault, handler);

                if (subscription?.remove) {
                  subs.push(subscription);
                }
              }
            };

            addEvent("onFinishTrimming", onFinish);
            addEvent("onCancel", onCancel);
            addEvent("onCancelTrimming", onCancel);
            addEvent("onError", onError);
          } else {
            const emitter = new NativeEventEmitter(nativeMod);

            subs.push(
              emitter.addListener("VideoTrim", (event: any) => {
                console.log("[VT] Native event:", event);

                const name = event?.name || event?.event || "";

                if (name === "onFinishTrimming" || !!event?.outputPath) {
                  onFinish(event);
                } else if (
                  name === "onCancel" ||
                  name === "onCancelTrimming" ||
                  name === "cancel"
                ) {
                  onCancel();
                } else if (name === "onError" || name === "error") {
                  onError(event);
                }
              }),
            );
          }

          timeout = setTimeout(
            () => {
              fail(
                new Error(
                  "Video trimming timed out. Please try another video.",
                ),
              );
            },
            5 * 60 * 1000,
          );

          showEditorFn(a.uri, {
            maxDuration: MAX_VIDEO_SECONDS * 1000,
            minDuration: 1000,
            enablePreciseTrimming: true,
            trimmingText: "Preparing your story video...",
          });
        } catch (error: any) {
          fail(error);
        }
      });

      if (!trimmedVideo) {
        return { ok: false, canceled: true };
      }

      // ==========================================
      // CHECK THE ACTUAL TRIMMED VIDEO FILE
      // ==========================================

      const trimmedUri = normalizeVideoUri(trimmedVideo.trimmedUri);
      const finalFile = getVideoFile(trimmedUri);

      console.log("[VT] Trimmed video:", {
        uri: finalFile.uri,
        size: getFileSizeMB(finalFile) + " MB",
        duration: trimmedVideo.durationSeconds,
      });

      // ==========================================
      // REJECT VIDEO ABOVE 50 MB — NO COMPRESSION
      // ==========================================

      if (finalFile.size > MAX_VIDEO_BYTES) {
        Alert.alert(
          "Video Too Large",
          `Your trimmed video is ${getFileSizeMB(finalFile)} MB. The maximum video size allowed is 50 MB. Please trim it shorter or choose another video.`,
          [{ text: "OK" }],
        );

        return {
          ok: false,
          error: "Video exceeds the maximum 50 MB upload limit.",
        };
      }

      // ==========================================
      // ASK BEFORE UPLOADING THE TRIMMED VIDEO
      // ==========================================

      if (askCaption) {
        const c = await askCaption({
          kind: "video",
          sizeMB: getFileSizeMB(finalFile),
        });
        if (c === null) return { ok: false, canceled: true };
        caption = c.caption;
        trackId = c.trackId;
      } else if (!(await confirmVideoUpload(getFileSizeMB(finalFile)))) {
        return { ok: false, canceled: true };
      }

      // Only append the video after the user confirms.
      form.append("file", finalFile as any);
      form.append("duration", String(trimmedVideo.durationSeconds));

      console.log("[VT] Ready for story upload:", {
        uri: finalFile.uri,
        size: getFileSizeMB(finalFile) + " MB",
        duration: trimmedVideo.durationSeconds,
      });
    } catch (err: any) {
      console.log("[VT] Video processing failed:", err);

      onProgress?.(null);

      return {
        ok: false,
        error: err?.message || "Failed to trim or process the video.",
      };
    }
  }

  // ==========================================
  // IMAGE — 30 MB LIMIT, EXISTING PROCESSING
  // ==========================================
  else {
    try {
      // Check original image size before processing.
      const originalFile = new File(a.uri);
      const originalSize = originalFile.size || a.fileSize || 0;

      if (originalSize > MAX_IMAGE_BYTES) {
        Alert.alert(
          "Image Too Large",
          `This image is ${(originalSize / (1024 * 1024)).toFixed(1)} MB. The maximum image size allowed is 30 MB. Please choose a smaller image.`,
          [{ text: "OK" }],
        );

        return {
          ok: false,
          error: "Image exceeds the maximum 30 MB upload limit.",
        };
      }

      // Keep your existing image resizing and compression.
      onProgress?.({ stage: "compressing", kind: "image" });

      let finalFile: File;

      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          a.uri,
          [{ resize: { width: 1080 } }],
          {
            compress: 0.8,
            format: ImageManipulator.SaveFormat.JPEG,
          },
        );

        finalFile = new File(manipulated.uri);

        if (finalFile.size && finalFile.size > MAX_IMAGE_BYTES) {
          const highlyCompressed = await ImageManipulator.manipulateAsync(
            a.uri,
            [{ resize: { width: 800 } }],
            {
              compress: 0.5,
              format: ImageManipulator.SaveFormat.JPEG,
            },
          );

          finalFile = new File(highlyCompressed.uri);
        }
      } finally {
        onProgress?.(null);
      }

      if (!finalFile!.exists || finalFile!.size <= 0) {
        return {
          ok: false,
          error: "Image file is missing or empty.",
        };
      }

      if (finalFile!.size > MAX_IMAGE_BYTES) {
        Alert.alert(
          "Image Too Large",
          "The processed image is still above the 30 MB limit. Please choose another image.",
          [{ text: "OK" }],
        );

        return {
          ok: false,
          error: "Image exceeds the maximum 30 MB upload limit.",
        };
      }

      // Ask for confirmation before uploading the cropped image.
      if (askCaption) {
        const c = await askCaption({ kind: "image" });
        if (c === null) return { ok: false, canceled: true };
        caption = c.caption;
        trackId = c.trackId;
      } else if (!(await confirmImageUpload())) {
        return { ok: false, canceled: true };
      }

      form.append("file", finalFile! as any);
    } catch (err: any) {
      console.log("[Story] Image resize error:", err);

      onProgress?.(null);

      return {
        ok: false,
        error: err?.message || "Failed to process image.",
      };
    }
  }

  if (caption) {
    form.append("caption", caption.slice(0, 200));
  }

  if (trackId) {
    form.append("track_id", String(trackId));
  }

  // ==========================================
  // UPLOAD — KEEP THE EXISTING BACKEND REQUEST
  // ==========================================

  const controller = new AbortController();

  // Allow more time for uploads up to 50 MB on slower connections.
  const timer = setTimeout(
    () => controller.abort(),
    isVideo ? 10 * 60 * 1000 : 3 * 60 * 1000,
  );

  try {
    const res = await fetch(`${API_BASE}/stories`, {
      method: "POST",
      credentials: "include",
      body: form as any,
      signal: controller.signal,
    });

    const responseText = await res.text();

    let data: any;

    try {
      data = JSON.parse(responseText);
    } catch {
      data = {};
    }

    if (res.status === 401) {
      return { ok: false, error: "Session expired." };
    }

    if (!res.ok) {
      console.log("[Story] Upload failed:", res.status, data);

      return {
        ok: false,
        error: data?.error || `Upload failed (HTTP ${res.status})`,
      };
    }

    return { ok: true, data };
  } catch (e: any) {
    if (e?.name === "AbortError") {
      return {
        ok: false,
        error:
          "Upload timed out. Please check your internet connection and try again.",
      };
    }

    return {
      ok: false,
      error: e?.message || "Network error.",
    };
  } finally {
    clearTimeout(timer);
  }
}
