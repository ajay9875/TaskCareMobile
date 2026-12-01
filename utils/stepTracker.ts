import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundFetch from "expo-background-fetch";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import {
  Alert,
  AppState,
  DeviceEventEmitter,
  Linking,
  Platform,
} from "react-native";

import StepTracker from "react-native-step-tracker-pro";

// ✅ Safely attempt to load ExpoPedometer. If it's Expo Go, it will be undefined.
let ExpoPedometer: any = null;
try {
  ExpoPedometer = require("expo-pedometer");
} catch (e) {
  console.log(
    "[stepTracker] ExpoPedometer native module not found. Step tracking disabled.",
  );
}

// Destructure safe fallbacks
const PermissionStatus = ExpoPedometer?.PermissionStatus;
const getPermissionsAsync = ExpoPedometer?.getPermissionsAsync;
const getTodayStepCountAsync = ExpoPedometer?.getTodayStepCountAsync;
const isAvailableAsync = ExpoPedometer?.isAvailableAsync;
const isBackgroundAvailableAsync = ExpoPedometer?.isBackgroundAvailableAsync;
const requestBackgroundPermissionsAsync =
  ExpoPedometer?.requestBackgroundPermissionsAsync;
const requestPermissionsAsync = ExpoPedometer?.requestPermissionsAsync;
const startStepCountUpdatesAsync = ExpoPedometer?.startStepCountUpdatesAsync;
type StepCountTaskData = any;

// ─── Constants ───────────────────────────────────────────────
const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

const QUEUE_KEY = "@taskcare360_step_queue_v1";
const BASELINE_COUNT_KEY = "@taskcare360_baseline_count";
const BASELINE_DATE_KEY = "@taskcare360_baseline_date";
const LAST_SYNCED_COUNT_KEY = "@taskcare360_last_synced_count";
const LAST_SYNCED_DATE_KEY = "@taskcare360_last_synced_date";
const LAST_TIMESTAMP_KEY = "@taskcare360_last_sync_time";
const TREADMILL_MODE_KEY = "@taskcare360_treadmill_mode";

const STEP_COUNT_TASK = "taskcare360-step-count-task";
const BACKGROUND_FETCH_TASK = "taskcare360-background-fetch";

const SYNC_DEBOUNCE_MS = 2000;
const FOREGROUND_POLL_MS = 5000;
const FETCH_TIMEOUT_MS = 20000;
const MAX_BATCH_SIZE = 50;
const RETRY_INTERVAL_MS = 30000;

// ─── Module state ────────────────────────────────────────────
let isFlushing = false;
let recoveryPromise: Promise<void> | null = null;
let debounceTimer: any = null;
let retryTimer: any = null;
let netListenerAttached = false;
let appStateListenerAttached = false;
let initialized = false;
let foregroundPollTimer: any = null;
let isCheckingNotificationPermission = false;
let backgroundTaskRegistered = false;
let backgroundFetchRegistered = false;

// ─── Types ───────────────────────────────────────────────────
export type StepEvent = {
  event_id: string;
  delta: number;
  mode: "walking" | "treadmill";
  created_at: number;
};

// ─── Token helper (exported for login.tsx) ──────────────────
export const getNativeSyncToken = async (): Promise<string | null> => {
  try {
    const res = await fetch(`${API_BASE}/steps/native-token`, {
      method: "GET",
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.token || null;
  } catch (e) {
    console.log("[stepTracker] getNativeSyncToken failed:", e);
    return null;
  }
};

// ─── Queue helpers ───────────────────────────────────────────
const readQueue = async (): Promise<StepEvent[]> => {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeQueue = async (queue: StepEvent[]) => {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
};

const makeEventId = (): string => {
  const rand = Math.random().toString(36).slice(2, 11);
  const rand2 = Math.random().toString(36).slice(2, 11);
  return `${Date.now()}-${rand}-${rand2}`;
};

const getTodayKey = (): string => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

export const readActiveMode = async (): Promise<"walking" | "treadmill"> => {
  try {
    const raw = await AsyncStorage.getItem(TREADMILL_MODE_KEY);
    if (raw === null) return "walking";
    return JSON.parse(raw) === true ? "treadmill" : "walking";
  } catch {
    return "walking";
  }
};

// ─── Enqueue steps ───────────────────────────────────────────
export const enqueueSteps = async (
  delta: number,
  mode: "walking" | "treadmill",
) => {
  if (!delta || delta <= 0) return;

  // Removed the 2-second deduplication block entirely.
  // The baseline update ensures we never send the same step twice.

  const queue = await readQueue();
  queue.push({
    event_id: makeEventId(),
    delta: Math.floor(delta),
    mode,
    created_at: Date.now(),
  });
  await writeQueue(queue);
  await flushQueue();
};

// ─── Flush queue (JS foreground → /api/steps/sync) ─────────
export const flushQueue = async () => {
  if (isFlushing) return;
  isFlushing = true;

  try {
    const net = await NetInfo.fetch();
    if (!net.isConnected || net.isInternetReachable === false) {
      return;
    }

    const queue = await readQueue();
    if (queue.length === 0) return;

    const batch = queue.slice(0, MAX_BATCH_SIZE);
    const remaining: StepEvent[] = [];

    for (let i = 0; i < batch.length; i++) {
      const evt = batch[i];
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(
          () => controller.abort(),
          FETCH_TIMEOUT_MS,
        );

        const res = await fetch(`${API_BASE}/steps/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({
            delta: evt.delta,
            mode: evt.mode,
            event_id: evt.event_id,
          }),
        });

        clearTimeout(timeoutId);

        if (res.ok) continue;

        if (res.status === 401) {
          remaining.push(
            evt,
            ...batch.slice(i + 1),
            ...queue.slice(MAX_BATCH_SIZE),
          );
          break;
        }

        if (res.status >= 400 && res.status < 500) {
          console.warn("[stepTracker] Dropping bad event", res.status, evt);
          continue;
        }

        remaining.push(
          evt,
          ...batch.slice(i + 1),
          ...queue.slice(MAX_BATCH_SIZE),
        );
        break;
      } catch (err) {
        remaining.push(
          evt,
          ...batch.slice(i + 1),
          ...queue.slice(MAX_BATCH_SIZE),
        );
        break;
      }
    }

    await writeQueue(remaining);

    if (remaining.length === 0) {
      await AsyncStorage.setItem(LAST_TIMESTAMP_KEY, Date.now().toString());
      DeviceEventEmitter.emit("SYNC_COMPLETED");
      stopRetryTimer();
    } else {
      startRetryTimer();
    }
  } finally {
    isFlushing = false;
  }
};

const startRetryTimer = () => {
  if (retryTimer) return;
  retryTimer = setInterval(() => {
    flushQueue().catch(() => {});
  }, RETRY_INTERVAL_MS);
};

const stopRetryTimer = () => {
  if (retryTimer) {
    clearInterval(retryTimer);
    retryTimer = null;
  }
};

export const scheduleFlush = () => {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    flushQueue();
  }, SYNC_DEBOUNCE_MS);
};

// ─── Read pedometer delta (THE SOURCE OF TRUTH) ────────────

const readPedometerDelta = async (): Promise<{
  delta: number;
  current: number;
} | null> => {
  if (!isAvailableAsync || !getTodayStepCountAsync) return null;

  try {
    const available = await isAvailableAsync();
    if (!available) return null;

    const todayKey = getTodayKey();

    const storedBaselineDate = await AsyncStorage.getItem(BASELINE_DATE_KEY);
    const isNewDay = storedBaselineDate !== todayKey;

    const todaySteps = await getTodayStepCountAsync();

    if (isNewDay) {
      await AsyncStorage.multiSet([
        [BASELINE_DATE_KEY, todayKey],
        [BASELINE_COUNT_KEY, todaySteps.toString()],
        [LAST_SYNCED_DATE_KEY, todayKey],
        [LAST_SYNCED_COUNT_KEY, todaySteps.toString()],
      ]);

      return { delta: 0, current: todaySteps };
    }

    const lastSyncedRaw = await AsyncStorage.getItem(LAST_SYNCED_COUNT_KEY);
    const lastSynced = lastSyncedRaw ? parseInt(lastSyncedRaw, 10) : 0;

    const delta = todaySteps - lastSynced;

    if (delta < 0) {
      return { delta: 0, current: todaySteps };
    }

    // Do not update LAST_SYNCED_COUNT_KEY here.
    // It will be updated only after the event is safely queued.

    return { delta, current: todaySteps };
  } catch (e) {
    console.log("[stepTracker] readPedometerDelta failed:", e);
    return null;
  }
};

// ─── Recover missed steps ────────────────────────────────────
// Only advance the hardware baseline after the step event has been
// safely written to the local queue.
export const recoverMissedSteps = (): Promise<void> => {
  if (recoveryPromise) {
    return recoveryPromise;
  }

  recoveryPromise = (async () => {
    try {
      const result = await readPedometerDelta();
      if (!result) return;

      const { delta, current } = result;
      if (delta <= 0) return;

      const mode = await readActiveMode();

      // enqueueSteps persists the event locally before attempting the API call.
      await enqueueSteps(delta, mode);

      await AsyncStorage.multiSet([
        [LAST_SYNCED_COUNT_KEY, current.toString()],
        [LAST_SYNCED_DATE_KEY, getTodayKey()],
      ]);

      DeviceEventEmitter.emit("REALTIME_STEP_TAKEN", {
        delta: Math.floor(delta),
        mode,
      });

      console.log(
        `[stepTracker] Captured ${delta} new steps. Hardware total: ${current}`,
      );
    } catch (error) {
      console.log("[stepTracker] recoverMissedSteps failed:", error);
    }
  })().finally(() => {
    recoveryPromise = null;
  });

  return recoveryPromise;
};

const BATTERY_PROMPT_KEY = "@taskcare360_battery_prompt_shown";

// Opens the battery-optimization list directly, falls back to app settings
export const openBatterySettings = async () => {
  try {
    await Linking.sendIntent(
      "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS",
    );
  } catch {
    await Linking.openSettings();
  }
};

// Shows once, after the other permission prompts have finished
export const promptBatterySettingsOnce = async (delayMs = 2000) => {
  if (Platform.OS !== "android" || !ExpoPedometer || !Device.isDevice) return;

  try {
    if ((await AsyncStorage.getItem(BATTERY_PROMPT_KEY)) === "true") return;

    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (AppState.currentState !== "active") return; // try again next launch

    await AsyncStorage.setItem(BATTERY_PROMPT_KEY, "true");

    Alert.alert(
      "Background Settings",
      "For accurate step tracking:\n\n" +
        "1. Open Settings\n" +
        "2. Find Battery Usage and then select Background Power Control\n" +
        "3. Set Battery to 'Unrestricted/Allow Background Power/Activity usage'\n\n" +
        "This ensures FitWisely can track your steps even when the app is not in the foreground.",
      [
        { text: "Open Settings", onPress: () => openBatterySettings() },
        { text: "Later", style: "cancel" },
      ],
    );
  } catch (e) {
    console.log("[stepTracker] battery prompt failed:", e);
  }
};

// ─── Notification permission ─────────────────────────────────
const handleNotificationPermission = async (): Promise<boolean> => {
  if (Platform.OS !== "android" || Platform.Version < 33) return true;
  if (isCheckingNotificationPermission) return false;
  isCheckingNotificationPermission = true;

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === "granted") {
      isCheckingNotificationPermission = false;
      return true;
    }

    if (existing.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      if (requested.status === "granted") {
        isCheckingNotificationPermission = false;
        return true;
      }
      const updated = await Notifications.getPermissionsAsync();
      if (!updated.canAskAgain) {
        // fall through
      } else {
        isCheckingNotificationPermission = false;
        return false;
      }
    }

    Alert.alert(
      "Notification Permission Required",
      "FitWisely needs notification permission to keep step tracking running in the background.\n\n" +
        "How to enable:\n1. Tap 'Open Settings' below.\n2. Select 'Notifications'.\n3. Choose 'Allow'.",
      [
        {
          text: "Open Settings",
          onPress: async () => {
            isCheckingNotificationPermission = false;
            await Linking.openSettings();
          },
        },
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => {
            isCheckingNotificationPermission = false;
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          isCheckingNotificationPermission = false;
        },
      },
    );
    return false;
  } catch (e) {
    console.log("[stepTracker] Notification permission error:", e);
    isCheckingNotificationPermission = false;
    return false;
  }
};

// ─── Background tasks ────────────────────────────────────────
try {
  TaskManager.defineTask<StepCountTaskData>(
    STEP_COUNT_TASK,
    async ({ error }) => {
      if (error) {
        console.error("[stepTracker] Step count task error:", error);
        return;
      }
      try {
        await recoverMissedSteps();
        await flushQueue();
      } catch (e) {
        console.log("[stepTracker] Background task error:", e);
      }
    },
  );
} catch (e) {
  console.log("[stepTracker] defineTask failed:", e);
}

try {
  TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    try {
      await recoverMissedSteps();
      await flushQueue();
      return BackgroundFetch.BackgroundFetchResult.NewData;
    } catch (e) {
      return BackgroundFetch.BackgroundFetchResult.Failed;
    }
  });
} catch (e) {
  console.log("[stepTracker] background-fetch defineTask failed:", e);
}

const ensureBackgroundFetch = async () => {
  if (backgroundFetchRegistered) return;

  try {
    const status = await BackgroundFetch.getStatusAsync();
    if (
      status === BackgroundFetch.BackgroundFetchStatus.Restricted ||
      status === BackgroundFetch.BackgroundFetchStatus.Denied
    ) {
      return;
    }

    const alreadyRegistered = await TaskManager.isTaskRegisteredAsync(
      BACKGROUND_FETCH_TASK,
    );
    if (!alreadyRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_FETCH_TASK, {
        minimumInterval: 20 * 60,
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
    backgroundFetchRegistered = true;
  } catch (e) {
    console.log("[stepTracker] ensureBackgroundFetch failed:", e);
  }
};

// ─── Foreground poll ─────────────────────────────────────────
const startForegroundPoll = () => {
  if (foregroundPollTimer) clearInterval(foregroundPollTimer);
  foregroundPollTimer = setInterval(async () => {
    await recoverMissedSteps();
  }, FOREGROUND_POLL_MS);
};

const stopForegroundPoll = () => {
  if (foregroundPollTimer) {
    clearInterval(foregroundPollTimer);
    foregroundPollTimer = null;
  }
};

// ─── Listeners ───────────────────────────────────────────────
const attachNetworkListener = () => {
  if (netListenerAttached) return;
  netListenerAttached = true;

  NetInfo.addEventListener((state) => {
    if (state.isConnected && state.isInternetReachable !== false) {
      flushQueue();
      recoverMissedSteps().catch(() => {});
    }
  });
};

const attachAppStateListener = () => {
  if (appStateListenerAttached) return;
  appStateListenerAttached = true;

  AppState.addEventListener("change", async (next) => {
    if (next === "active") {
      await recoverMissedSteps();
      await flushQueue();
      startForegroundPoll();
    } else if (next === "background" || next === "inactive") {
      stopForegroundPoll();
      await flushQueue().catch(() => {});
      // Trigger native sync immediately instead of waiting 1h
      try {
        await StepTracker.syncNow();
      } catch (e) {
        console.log("[stepTracker] syncNow failed:", e);
      }
    }
  });
};

const ensureBackgroundStepTracking = async () => {
  if (backgroundTaskRegistered) return;

  try {
    const bgAvailable = await isBackgroundAvailableAsync();
    if (!bgAvailable) return;

    const existing = await getPermissionsAsync();
    if (existing.status !== PermissionStatus.GRANTED) {
      await requestPermissionsAsync();
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }

    await requestBackgroundPermissionsAsync();

    const alreadyRegistered =
      await TaskManager.isTaskRegisteredAsync(STEP_COUNT_TASK);
    if (!alreadyRegistered) {
      await startStepCountUpdatesAsync(STEP_COUNT_TASK);
    }
    backgroundTaskRegistered = true;
  } catch (e) {
    console.log("[stepTracker] ensureBackgroundStepTracking failed:", e);
  }
};

// ─── Init live notification tracker (WITH REMOTE SYNC) ─────
const initLiveNotificationTracker = async () => {
  try {
    const cachedTarget = await AsyncStorage.getItem(
      "@taskcare360_cached_target",
    );
    const target = cachedTarget ? parseInt(cachedTarget, 10) : 5000;

    // Fetch native sync token BEFORE init
    const nativeToken = await getNativeSyncToken();

    await StepTracker.initialize({
      height: 175,
      weight: 75,
      dailyGoal: target,
      historyRetentionDays: 31,
      notificationTitle: "👑 Hit: {steps} of {goal} steps!",

      // Remote sync configuration
      remoteSyncUrl: `${API_BASE}/steps/sync/native`,
      remoteSyncHeaders: nativeToken
        ? { Authorization: `Bearer ${nativeToken}` }
        : {},
      remoteSyncAuth: "headers",
      remoteSyncPayload: "totals",

      healthConnectEnabled: false,
    });

    const permissions = await StepTracker.requestPermissions();
    if (permissions && permissions.allGranted) {
      await StepTracker.startTracking();

      await StepTracker.updateConfig({
        notificationTitle: "👑 Hit: {steps} of {goal} steps!",
      });

      // Auto-recover from auth failures
      try {
        StepTracker.addListener("syncAuthFailed", async () => {
          console.log("[stepTracker] syncAuthFailed, refreshing token");
          const freshToken = await getNativeSyncToken();
          if (freshToken) {
            await StepTracker.updateConfig({
              remoteSyncHeaders: { Authorization: `Bearer ${freshToken}` },
            });
            await StepTracker.syncNow();
          }
        });
      } catch (e) {
        console.log("[stepTracker] Could not attach syncAuthFailed:", e);
      }
    }
  } catch (e) {
    console.log("Live Notification Tracker Init Error:", e);
  }
};

// ─── Public helpers ─────────────────────────────────────────
export const updateNativeTarget = async (newTarget: number) => {
  // ✅ Do not attempt to update native notification if module is missing
  if (!ExpoPedometer) return;

  try {
    await StepTracker.updateConfig({
      dailyGoal: newTarget,
      notificationTitle: "👑 Hit: {steps} of {goal} steps!",
    });
  } catch (e) {
    console.log("Failed to update native target:", e);
  }
};

export const forceUpdateNotificationTarget = async () => {
  const cachedTarget = await AsyncStorage.getItem("@taskcare360_cached_target");
  const target = cachedTarget ? parseInt(cachedTarget, 10) : 5000;
  await updateNativeTarget(target);
};

export const initStepTracker = async () => {
  if (initialized) return;
  initialized = true;

  // ✅ If ExpoPedometer is not available (Expo Go / Emulator), skip native setup
  if (!ExpoPedometer || !Device.isDevice) {
    console.log(
      "[stepTracker] Native module missing or not a real device. Skipping native init.",
    );
    return;
  }

  await handleNotificationPermission();
  attachNetworkListener();
  attachAppStateListener();

  await ensureBackgroundStepTracking();
  await ensureBackgroundFetch();

  await initLiveNotificationTracker();

  await recoverMissedSteps();
  await flushQueue();

  startForegroundPoll();
};

export const requestNotificationPermission = async () => {
  await handleNotificationPermission();
};

export const stopStepTracker = async () => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  stopRetryTimer();
  stopForegroundPoll();

  try {
    await StepTracker.stopTracking();
  } catch (e) {}

  initialized = false;
};

export const getPendingQueue = readQueue;
export const getQueueSize = async (): Promise<number> =>
  (await readQueue()).length;
