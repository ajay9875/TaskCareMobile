import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import NetInfo from "@react-native-community/netinfo";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useResponsive } from "../hooks/useResponsive";

import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import AuthDialog from "../components/AuthDialog";
import FestivalBlock from "../components/FestivalBlock";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

type TimeGreeting = {
  label: "Good morning" | "Good afternoon" | "Good evening" | "Good night";
  icon:
    | "sunny-outline"
    | "partly-sunny-outline"
    | "moon-outline"
    | "cloudy-night-outline";
  accentColor: string;
};

function getTimeGreeting(date: Date = new Date()): TimeGreeting {
  const hour = date.getHours();

  if (hour >= 4 && hour < 12) {
    return {
      label: "Good morning",
      icon: "sunny-outline",
      accentColor: "#D97706",
    };
  }
  if (hour >= 12 && hour < 16) {
    return {
      label: "Good afternoon",
      icon: "partly-sunny-outline",
      accentColor: "#0284C7",
    };
  }
  if (hour >= 16 && hour < 20) {
    return {
      label: "Good evening",
      icon: "cloudy-night-outline",
      accentColor: "#7C3AED",
    };
  }
  return { label: "Good night", icon: "moon-outline", accentColor: "#1E293B" };
}

type PublicStats = {
  total_users: number;
  total_steps: number;
  tasks_handled: number;
  total_teams: number;
  total_api_calls: number;
  total_reel_seconds: number;
  total_music_tracks: number;
  total_music_playlists: number;
  official_music_playlists: number;
  total_track_likes: number;
  display: {
    total_users: string;
    total_steps: string;
    tasks_handled: string;
    total_teams: string;
    total_api_calls: string;
    total_reel_time: string;
    total_music_tracks: string;
    total_music_playlists: string;
    official_music_playlists: string;
    total_track_likes: string;
  };
};

export default function LandingScreen() {
  const router = useRouter();
  const API_BASE = process.env.EXPO_PUBLIC_BASE_API;

  const hasLoadedSuccessfullyRef = useRef(false);
  const { user, isLoggedIn, checkSession } = useAuth();

  const [isFestivalLoading, setIsFestivalLoading] = useState(true);
  const [festivalKey, setFestivalKey] = useState(0);

  const { theme } = useTheme();
  const isDark = theme === "dark";

  const { s, vs, ms, isSmallScreen, isShortScreen, maxFontSizeMultiplier } =
    useResponsive();

  const styles = useMemo(
    () => createStyles(isDark, { s, vs, ms, isSmallScreen, isShortScreen }),
    [isDark, s, vs, ms, isSmallScreen, isShortScreen],
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorType, setErrorType] = useState<"offline" | "server" | null>(null);
  const [hasLoadedSuccessfully, setHasLoadedSuccessfully] = useState(false);
  const [isGuestDialogVisible, setGuestDialogVisible] = useState(false);
  const [greeting, setGreeting] = useState<TimeGreeting>(() =>
    getTimeGreeting(),
  );

  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);

  const params = useLocalSearchParams();
  const [storyVisible, setStoryVisible] = useState(false);
  const [startGroupIndex, setStartGroupIndex] = useState(0);
  const [storyGroups, setStoryGroups] = useState<any[]>([]);

  const loadHomeData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else if (!hasLoadedSuccessfullyRef.current) setLoading(true);

      setErrorType(null);
      setGreeting(getTimeGreeting());

      setIsFestivalLoading(true);
      setFestivalKey((k) => k + 1);

      try {
        const networkState = await NetInfo.fetch();
        if (
          networkState.isConnected === false ||
          networkState.isInternetReachable === false
        ) {
          setErrorType("offline");
          return;
        }

        if (!API_BASE) throw new Error("API configuration unavailable");

        const res = await fetch(`${API_BASE}/public/stats?t=${Date.now()}`, {
          credentials: "include",
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache, no-store, must-revalidate",
            Pragma: "no-cache",
            Expires: "0",
          },
        });
        if (!res.ok) throw new Error(`Backend returned status ${res.status}`);

        const data = await res.json();
        if (data.status !== "success")
          throw new Error("Invalid backend response");

        setPublicStats({
          total_users: Number(data.total_users) || 0,
          total_steps: Number(data.total_steps) || 0,
          tasks_handled: Number(data.tasks_handled) || 0,
          total_teams: Number(data.total_teams) || 0,
          total_api_calls: Number(data.total_api_calls) || 0,
          total_reel_seconds: Number(data.total_reel_seconds) || 0,
          total_music_tracks: Number(data.total_music_tracks) || 0,
          total_music_playlists: Number(data.total_music_playlists) || 0,
          official_music_playlists: Number(data.official_music_playlists) || 0,
          total_track_likes: Number(data.total_track_likes) || 0,
          display: {
            total_users: data.display?.total_users ?? String(data.total_users ?? 0),
            total_steps: data.display?.total_steps ?? String(data.total_steps ?? 0),
            tasks_handled:
              data.display?.tasks_handled ?? String(data.tasks_handled ?? 0),
            total_teams: data.display?.total_teams ?? String(data.total_teams ?? 0),
            total_api_calls:
              data.display?.total_api_calls ?? String(data.total_api_calls ?? 0),
            total_reel_time: data.display?.total_reel_time ?? "0s",
            total_music_tracks:
              data.display?.total_music_tracks ?? String(data.total_music_tracks ?? 0),
            total_music_playlists:
              data.display?.total_music_playlists ??
              String(data.total_music_playlists ?? 0),
            official_music_playlists:
              data.display?.official_music_playlists ??
              String(data.official_music_playlists ?? 0),
            total_track_likes:
              data.display?.total_track_likes ?? String(data.total_track_likes ?? 0),
          },
        });

        await checkSession();
        hasLoadedSuccessfullyRef.current = true;
        setHasLoadedSuccessfully(true);
        setErrorType(null);
      } catch (error) {
        console.log("Landing screen loading error:", error);
        setErrorType("server");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [API_BASE, checkSession],
  );

  const handleFestivalLoaded = useCallback(() => {
    setIsFestivalLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadHomeData();
    }, [loadHomeData]),
  );

  const renderStat = (opts: {
    key: string;
    accent: string;
    icon: React.ReactNode;
    value: string;
    label: string;
    caption: string;
    fitValue?: boolean;
  }) => (
    <View
      key={opts.key}
      style={[
        styles.statCard,
        isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
      ]}
    >
      <View style={[styles.statAccent, { backgroundColor: opts.accent }]} />
      <View
        style={[styles.statIconCircle, { backgroundColor: opts.accent + "18" }]}
      >
        {opts.icon}
      </View>
      <Text
        style={[styles.statValue, isDark && { color: "#F8FAFC" }]}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        numberOfLines={opts.fitValue ? 1 : undefined}
        adjustsFontSizeToFit={!!opts.fitValue}
      >
        {opts.value}
      </Text>
      <Text style={[styles.statLabel, isDark && { color: "#94A3B8" }]}>
        {opts.label}
      </Text>
      <Text style={[styles.statCaption, isDark && { color: "#64748B" }]}>
        {opts.caption}
      </Text>
    </View>
  );

  useEffect(() => {
    if (params.open_story_user_id && storyGroups.length > 0) {
      const targetId = Number(params.open_story_user_id);

      const groupIndex = storyGroups.findIndex((g) => g.user_id === targetId);

      if (groupIndex !== -1) {
        setStartGroupIndex(groupIndex);
        setStoryVisible(true);
      }
    }
  }, [params.open_story_user_id, storyGroups]);

  if (loading && !hasLoadedSuccessfully) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: isDark ? "#0F172A" : "#1a1a2e",
            justifyContent: "center",
            alignItems: "center",
          },
        ]}
      >
        <ActivityIndicator size="large" color="#4ecca3" />
        <Text style={{ color: "#fff", marginTop: vs(12) }}>
          Loading FitWisely...
        </Text>
      </View>
    );
  }

  if (errorType && !hasLoadedSuccessfully) {
    const isOffline = errorType === "offline";
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#1a1a2e" }}
      >
        <View style={styles.errorContainer}>
          <MaterialCommunityIcons
            name={isOffline ? "wifi-off" : "cloud-alert-outline"}
            size={ms(76)}
            color={isOffline ? "#ff6b35" : "#fbbf24"}
            style={{ marginBottom: vs(20) }}
          />
          <Text style={styles.errorTitle}>
            {isOffline
              ? "No Internet Connection"
              : "Service Temporarily Unavailable"}
          </Text>
          <Text style={styles.errorSubtext}>
            {isOffline
              ? "Your device is currently offline. Please check your internet connection and try again."
              : "We are currently unable to connect to our servers. Your internet connection may be working, but our service is temporarily unavailable. Please try again later."}
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => loadHomeData()}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#1a1a2e" />
            ) : (
              <>
                <MaterialCommunityIcons
                  name="refresh"
                  size={ms(20)}
                  color="#1a1a2e"
                />
                <Text style={styles.retryBtnText}>Try Again</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <AuthDialog
          visible={isGuestDialogVisible}
          onClose={() => setGuestDialogVisible(false)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["left", "right"]}
      style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#f8f9fa" }}
    >

            <View
        style={[
          styles.bottomActionContainer,
          isDark && { backgroundColor: "#1E293B", borderTopColor: "#334155" },
        ]}
      >
        {isLoggedIn ? (
          <TouchableOpacity
            style={styles.dashboardBtn}
            onPress={() => router.push("/dashboard")}
          >
            <Ionicons name="speedometer-outline" size={ms(20)} color="#fff" />
            <Text style={styles.btnText}>Go to Dashboard</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.guestLoginBtn}
            onPress={() => setGuestDialogVisible(true)}
          >
            <Ionicons name="log-in-outline" size={ms(20)} color="#fff" />
            <Text style={styles.btnText}>Get Started / Login</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContainer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadHomeData(true)}
            tintColor="#4ecca3"
            colors={["#4ecca3"]}
            progressBackgroundColor={isDark ? "#1E293B" : "#ffffff"}
          />
        }
      >
        <View
          style={[
            styles.greetingCard,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.greetingTopRow}>
            <Ionicons
              name={greeting.icon}
              size={ms(20)}
              color={isDark ? "#F59E0B" : greeting.accentColor}
            />
            <Text style={[styles.greetingText, isDark && { color: "#F8FAFC" }]}>
              {isLoggedIn && user?.name
                ? `${greeting.label}, ${user.name.trim().split(" ")[0]}`
                : greeting.label}
            </Text>
          </View>
          <Text
            style={[styles.greetingSubtext, isDark && { color: "#94A3B8" }]}
          >
            {isLoggedIn
              ? "Ready to check your steps, teams, and daily tasks?"
              : "Track daily steps, team challenges, and tasks effortlessly."}
          </Text>
        </View>

        {/* 🟢 Festival block area */}
        {isFestivalLoading ? (
          <View
            style={[
              styles.festivalPlaceholder,
              isDark
                ? { backgroundColor: "#1E293B", borderColor: "#334155" }
                : { backgroundColor: "#FFF7ED", borderColor: "#FED7AA" },
            ]}
          >
            <ActivityIndicator
              size="small"
              color={isDark ? "#4ecca3" : "#2e7d32"}
            />
            <Text
              style={[
                styles.festivalLoadingText,
                isDark ? { color: "#FDE68A" } : { color: "#C2410C" },
              ]}
            >
              Festival Loading...
            </Text>
          </View>
        ) : null}

        {/* Always mounted while loading (hidden) so onLoaded fires */}
        <View style={isFestivalLoading ? { display: "none" } : undefined}>
          <FestivalBlock key={festivalKey} onLoaded={handleFestivalLoaded} />
        </View>

        {/* ⭐ TRUST METRICS */}
        <View style={styles.statsGrid}>
          {[
            publicStats?.total_steps && {
              key: "steps",
              accent: "#4ecca3",
              icon: <Ionicons name="footsteps-outline" size={ms(18)} color="#4ecca3" />,
              value: publicStats.display.total_steps,
              label: "Steps",
              caption: "Tracked",
              sortValue: publicStats.total_steps,
            },
            publicStats?.total_api_calls && {
              key: "api",
              accent: "#8B5CF6",
              icon: <MaterialCommunityIcons name="server-network" size={ms(18)} color="#8B5CF6" />,
              value: publicStats.display.total_api_calls,
              label: "API Calls",
              caption: "Handled",
              sortValue: publicStats.total_api_calls,
            },
            publicStats?.total_reel_seconds && {
              key: "reels",
              accent: "#DB2777",
              icon: <Ionicons name="play-circle-outline" size={ms(18)} color="#DB2777" />,
              value: publicStats.display.total_reel_time,
              label: "Reels",
              caption: "Watched",
              fitValue: true,
              sortValue: publicStats.total_reel_seconds,
            },
            publicStats?.total_users && {
              key: "users",
              accent: "#0300a8",
              icon: <Ionicons name="people-outline" size={ms(18)} color={isDark ? "#818CF8" : "#4F46E5"} />,
              value: publicStats.display.total_users,
              label: "Users",
              caption: "Registered",
              sortValue: publicStats.total_users,
            },
            publicStats?.total_teams && {
              key: "teams",
              accent: "#0EA5E9",
              icon: <Ionicons name="people" size={ms(18)} color="#0EA5E9" />,
              value: publicStats.display.total_teams,
              label: "Teams",
              caption: "Active",
              sortValue: publicStats.total_teams,
            },
            publicStats?.tasks_handled && {
              key: "tasks",
              accent: "#e67e22",
              icon: <Ionicons name="briefcase-outline" size={ms(18)} color="#e67e22" />,
              value: publicStats.display.tasks_handled,
              label: "Tasks",
              caption: "Managed",
              sortValue: publicStats.tasks_handled,
            },
            publicStats?.total_music_tracks && {
              key: "tracks",
              accent: "#4ecca3",
              icon: <Ionicons name="musical-notes-outline" size={ms(18)} color="#4ecca3" />,
              value: publicStats.display.total_music_tracks,
              label: "Music",
              caption: "Tracks",
              sortValue: publicStats.total_music_tracks,
            },
            publicStats?.total_music_playlists && {
              key: "playlists",
              accent: "#8B5CF6",
              icon: <Ionicons name="albums-outline" size={ms(18)} color="#8B5CF6" />,
              value: publicStats.display.total_music_playlists,
              label: "Playlists",
              caption: "Created",
              sortValue: publicStats.total_music_playlists,
            },
            publicStats?.total_track_likes && {
              key: "likes",
              accent: "#EF4444",
              icon: <Ionicons name="heart-outline" size={ms(18)} color="#EF4444" />,
              value: publicStats.display.total_track_likes,
              label: "Loved",
              caption: "Tracks",
              sortValue: publicStats.total_track_likes,
            },
            publicStats?.official_music_playlists && {
              key: "official-playlists",
              accent: "#4F46E5",
              icon: <Ionicons name="star-outline" size={ms(18)} color="#4F46E5" />,
              value: publicStats.display.official_music_playlists,
              label: "Official",
              caption: "Playlists",
              sortValue: publicStats.official_music_playlists,
            },
          ]
            .filter(Boolean)
            .sort((a: any, b: any) => b.sortValue - a.sortValue)
            .map((opts: any) => renderStat(opts))}
        </View>

        {/* Fitness Tracker Card */}
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="fitness"
              size={ms(24)}
              color="#4ecca3"
              style={styles.cardIcon}
            />
            <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
              Fitness Tracker
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="footsteps"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Real-time Step Counter – Track your steps dynamically on screen.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="speedometer"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Pace & Distance – Automatically calculates your walking speed and
              distance.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="sync-circle"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Auto-Sync Metrics – Saves records to the database seamlessly in
              the background.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="time"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Daily fitness summary via email.
            </Text>
          </View>
        </View>
        {/* How to use Fitness Tracker */}
        <View style={styles.stepsBox}>
          <Text style={[styles.stepsTitle, isDark && { color: "#F8FAFC" }]}>
            How to use the Fitness Tracker:
          </Text>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="shield-check"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Grant physical activity permission when prompted.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="walk"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Head to the tracking screen to start walking and tracking your
              steps.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="phone-portrait-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Keep the app running in the background; steps sync
              automatically.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="battery-charging"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. On Android, set battery to "Unrestricted" for accurate tracking
              in the background.
            </Text>
          </View>

          <View
            style={[
              styles.warningBox,
              isDark && { backgroundColor: "#422006", borderColor: "#78350F" },
            ]}
          >
            <View style={styles.warningHeader}>
              <Ionicons
                name="warning"
                size={ms(20)}
                color={isDark ? "#FCD34D" : "#B45309"}
              />
              <Text
                style={[styles.warningTitle, isDark && { color: "#FCD34D" }]}
              >
                Important
              </Text>
            </View>
            <Text style={[styles.warningText, isDark && { color: "#FDE68A" }]}>
              <Text style={{ fontWeight: "800" }}>Do NOT log out</Text> during
              the day. Logging out stops the native step tracker and clears your
              local queue — any unsynced steps and today's progress will be lost
              and cannot be recovered.
            </Text>
            <Text style={[styles.warningText, isDark && { color: "#FDE68A" }]}>
              If you must sign out, first open the Fitness Tracker screen and
              wait for the 10secs to sync and save your current progress.
            </Text>
          </View>
        </View>
        {/* Background Power Settings */}
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="battery-charging"
              size={ms(24)}
              color="#4ecca3"
              style={styles.cardIcon}
            />
            <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
              Keep Tracking in the Background
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="cellphone-lock"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              To ensure FitWisely counts your steps when your phone is in your
              pocket or the screen is off, please adjust these settings:
            </Text>
          </View>

          {/* Step 1 */}
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="cog-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Open your phone's{" "}
              <Text style={{ fontWeight: "bold" }}>Settings</Text>.
            </Text>
          </View>

          {/* Step 2 */}
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="apps"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Go to <Text style={{ fontWeight: "bold" }}>Apps</Text> →{" "}
              <Text style={{ fontWeight: "bold" }}>FitWisely</Text>.
            </Text>
          </View>

          {/* Step 3 */}
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="battery-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Find <Text style={{ fontWeight: "bold" }}>Battery</Text> or{" "}
              <Text style={{ fontWeight: "bold" }}>Power</Text> settings.
            </Text>
          </View>

          {/* Step 4 */}
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="shield-check"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. Set to{" "}
              <Text style={{ fontWeight: "bold" }}>'Unrestricted'</Text> (or
              'Allow Background Activity').
            </Text>
          </View>

          {/* Tip Box */}
          <View
            style={[
              styles.warningBox,
              isDark && { backgroundColor: "#422006", borderColor: "#78350F" },
            ]}
          >
            <View style={styles.warningHeader}>
              <Ionicons
                name="information-circle"
                size={ms(20)}
                color={isDark ? "#FCD34D" : "#B45309"}
              />
              <Text
                style={[styles.warningTitle, isDark && { color: "#FCD34D" }]}
              >
                Need a shortcut?
              </Text>
            </View>
            <Text style={[styles.warningText, isDark && { color: "#FDE68A" }]}>
              You can also enable this directly from the app! Just go to the{" "}
              <Text style={{ fontWeight: "bold" }}>Steps</Text> tab in the
              bottom menu and tap the{" "}
              <Text style={{ fontWeight: "bold" }}>Battery Icon</Text> at the
              top right corner.
            </Text>
          </View>
        </View>
        {/* Teams & Leaderboards Card */}
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="people"
              size={ms(24)}
              color="#4ecca3"
              style={styles.cardIcon}
            />
            <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
              Teams & Leaderboards
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="add-circle"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Create Teams – Build your own step challenge groups.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="link"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Join with Code – Invite friends using a simple join code.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="trophy"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Live Leaderboard – Compete on daily step counts in real time.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="share-social"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Share Invites – Send one-tap join links via any messenger.
            </Text>
          </View>
        </View>
        {/* How to use Teams */}
        <View style={styles.stepsBox}>
          <Text style={[styles.stepsTitle, isDark && { color: "#F8FAFC" }]}>
            How to create a Team:
          </Text>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="account-group"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Log in and open the "Teams" tab from the bottom menu.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="add-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Tap the "+ Add / Join" pill at the top.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="pencil-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Enter a team name under "Create a Team" and tap Create.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="crown"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. You become the admin and receive a unique join code.
            </Text>
          </View>
        </View>
        <View style={styles.stepsBox}>
          <Text style={[styles.stepsTitle, isDark && { color: "#F8FAFC" }]}>
            How to use a Team:
          </Text>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="share-variant"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Tap "Invite" to share the join code or link with friends.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons name="enter-outline" size={ms(20)} color="#4ecca3" />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Friends open Teams → "+ Add / Join" → enter the code → Join.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons name="podium-outline" size={ms(20)} color="#4ecca3" />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Daily steps rank automatically — tap any member for history.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="shield-account"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. Admins can rename, remove members, or delete the team.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="swap-horizontal"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              5. Join up to 10 teams — tap any pill to switch between them.
            </Text>
          </View>
        </View>
        {/* Stories & Reels Card */}
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="play-circle"
              size={ms(24)}
              color="#4ecca3"
              style={styles.cardIcon}
            />
            <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
              Stories & Reels
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="camera-plus"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Share 24-hour Stories – Upload moments and view friends' stories.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="play"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Watch Instagram/YouTube Reels – Scroll and watch short videos
              directly in the app.
            </Text>
          </View>
        </View>
        {/* How to use Stories & Reels */}
        <View style={styles.stepsBox}>
          <Text style={[styles.stepsTitle, isDark && { color: "#F8FAFC" }]}>
            How to use Stories & Reels:
          </Text>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="person-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Tap the profile icon in the header to view or add a story.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="add-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Select "Add Story" to upload a photo. It will be visible to
              your team for 24 hours.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="play-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Tap on "Reels" in the bottom menu to watch and interact with
              short videos.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="delete-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. To delete a story, tap the trash icon while viewing it. It will
              be removed instantly.
            </Text>
          </View>
        </View>
        {/* Task Manager Card */}
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="clipboard"
              size={ms(24)}
              color="#4ecca3"
              style={styles.cardIcon}
            />
            <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
              Task Manager
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="create"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Easy Task Management – Add, edit, and delete items cleanly.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="mail"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Daily Email Reminders – Stay on track with pending obligations.
            </Text>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="cloud-upload"
                size={ms(18)}
                color={isDark ? "#94A3B8" : "#555"}
              />
            </View>
            <Text style={[styles.featureText, isDark && { color: "#CBD5E1" }]}>
              Secure Cloud Backups – Never lose your data layout updates.
            </Text>
          </View>
        </View>
        {/* How to manage Tasks */}
        <View style={styles.stepsBox}>
          <Text style={[styles.stepsTitle, isDark && { color: "#F8FAFC" }]}>
            How to manage your Tasks:
          </Text>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons name="log-in-outline" size={ms(20)} color="#4ecca3" />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              1. Tap "Get Started" or log into your account.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <Ionicons
                name="add-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              2. Click on "+Add" to insert new tasks.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="checkbox-marked-circle-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              3. Check them off as completed.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="pencil-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              4. Edit tasks anytime using the pencil icon.
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.iconWrapper}>
              <MaterialCommunityIcons
                name="trash-can-outline"
                size={ms(20)}
                color="#4ecca3"
              />
            </View>
            <Text style={[styles.stepText, isDark && { color: "#CBD5E1" }]}>
              5. Delete tasks permanently using the trash icon.
            </Text>
          </View>
        </View>
      </ScrollView>

      <AuthDialog
        visible={isGuestDialogVisible}
        onClose={() => setGuestDialogVisible(false)}
      />
    </SafeAreaView>
  );
}

function createStyles(
  isDark: boolean,
  r: {
    s: (n: number) => number;
    vs: (n: number) => number;
    ms: (n: number, f?: number) => number;
    isSmallScreen: boolean;
    isShortScreen: boolean;
  },
) {
  const { s, vs, ms, isSmallScreen } = r;

  return StyleSheet.create({
    festivalPlaceholder: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: vs(20),
      paddingHorizontal: s(16),
      gap: s(8),
      width: "100%",
      borderRadius: s(16),
      borderWidth: 1,
      marginBottom: vs(18),
    },
    festivalLoadingText: {
      fontSize: ms(14),
      fontWeight: "700",
      letterSpacing: 0.3,
    },
    statAccent: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: s(3),
    },

    greetingCard: {
      width: "100%",
      backgroundColor: "#ffffff",
      borderRadius: s(14),
      paddingVertical: vs(8),
      paddingHorizontal: s(16),
      marginBottom: vs(10),
      marginTop: vs(5),
      borderWidth: 1,
      borderColor: "#e9ecef",
    },
    greetingTopRow: { flexDirection: "row", alignItems: "center", gap: s(8) },
    greetingText: {
      fontSize: ms(isSmallScreen ? 17 : 19),
      fontWeight: "800",
      color: "#1E293B",
      letterSpacing: -0.3,
      flexShrink: 1,
    },
    greetingSubtext: {
      fontSize: ms(13),
      color: "#64748B",
      marginTop: vs(3),
      lineHeight: ms(18),
    },

    warningBox: {
      width: "100%",
      backgroundColor: "#FFFBEB",
      borderWidth: 1,
      borderColor: "#FCD34D",
      borderRadius: s(12),
      padding: s(14),
      marginTop: vs(14),
    },
    warningHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: s(8),
      marginBottom: vs(6),
    },
    warningTitle: { fontSize: ms(14), fontWeight: "800", color: "#B45309" },
    warningText: {
      fontSize: ms(13),
      color: "#78350F",
      lineHeight: ms(19),
      marginBottom: vs(4),
    },

    container: { flex: 1, paddingHorizontal: s(15) },
    scrollContainer: {
      padding: s(15),
      paddingBottom: vs(15),
      paddingTop: vs(15),
      alignItems: "center",
    },

    statsGrid: {
      width: "100%",
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      marginBottom: vs(10),
    },
    statCard: {
      width: isSmallScreen ? "48%" : "31%",
      marginBottom: vs(10),
      backgroundColor: "#ffffff",
      borderRadius: s(14),
      paddingVertical: vs(16),
      paddingHorizontal: s(6),
      alignItems: "center",
      borderWidth: 1,
      borderColor: "#e9ecef",
      elevation: 2,
      position: "relative",
      overflow: "hidden",
    },
    statValue: {
      fontSize: ms(isSmallScreen ? 17 : 20),
      fontWeight: "800",
      color: "#1E293B",
      letterSpacing: -0.5,
      textAlign: "center",
    },
    statLabel: {
      fontSize: ms(isSmallScreen ? 11 : 13),
      fontWeight: "700",
      color: "#64748B",
      marginTop: vs(4),
      textAlign: "center",
    },
    statCaption: {
      fontSize: ms(isSmallScreen ? 9 : 10),
      fontWeight: "600",
      color: "#94A3B8",
      marginTop: vs(2),
      textTransform: "uppercase",
      letterSpacing: 0.5,
      textAlign: "center",
    },
    statIconCircle: {
      width: s(36),
      height: s(36),
      borderRadius: s(18),
      alignItems: "center",
      justifyContent: "center",
      marginBottom: vs(8),
    },

    card: {
      width: "100%",
      padding: s(20),
      backgroundColor: "#ffffff",
      borderRadius: s(15),
      marginBottom: vs(20),
      borderWidth: 1,
      borderColor: "#e9ecef",
      elevation: 2,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: vs(15),
    },
    cardIcon: { marginRight: s(10) },
    cardTitle: { fontWeight: "bold", fontSize: ms(18), color: "#2c3e50" },

    featureRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: vs(12),
    },
    featureText: {
      flex: 1,
      lineHeight: ms(20),
      color: "#444",
      fontSize: ms(14),
    },

    iconWrapper: {
      height: ms(20),
      justifyContent: "center",
      alignItems: "center",
      marginRight: s(10),
    },

    stepsBox: {
      width: "100%",
      paddingHorizontal: s(10),
      marginBottom: vs(30),
      alignItems: "flex-start",
    },
    stepsTitle: {
      fontWeight: "700",
      fontSize: ms(16),
      color: "#2c3e50",
      marginBottom: vs(15),
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: vs(12),
      paddingRight: s(10),
    },
    stepText: {
      flex: 1,
      fontSize: ms(14),
      color: "#555",
      lineHeight: ms(20),
    },

    bottomActionContainer: {
      paddingHorizontal: s(20),
      paddingVertical: vs(10),
      backgroundColor: "#fff",
      borderTopWidth: 1,
      borderTopColor: "#e9ecef",
    },
    dashboardBtn: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#0300a8",
      padding: vs(8),
      borderRadius: s(10),
      gap: s(6),
    },
    guestLoginBtn: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#2ecc71",
      padding: vs(14),
      borderRadius: s(10),
      gap: s(6),
    },
    btnText: { color: "#fff", fontWeight: "bold", fontSize: ms(15) },

    errorContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: s(30),
    },
    errorTitle: {
      color: "#ffffff",
      fontSize: ms(22),
      fontWeight: "800",
      marginBottom: vs(10),
      textAlign: "center",
    },
    errorSubtext: {
      color: "#a4b0be",
      fontSize: ms(15),
      textAlign: "center",
      lineHeight: ms(22),
      marginBottom: vs(30),
    },
    retryBtn: {
      backgroundColor: "#4ecca3",
      paddingVertical: vs(14),
      paddingHorizontal: s(36),
      borderRadius: s(12),
      flexDirection: "row",
      alignItems: "center",
      gap: s(8),
    },
    retryBtnText: { color: "#1a1a2e", fontWeight: "bold", fontSize: ms(15) },
  });
}
