// app/teams/index.tsx
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  BackHandler,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Avatar from "../../components/Avatar";
import StoryViewer from "../../components/StoryViewer";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useResponsive } from "../../hooks/useResponsive";
import { prefetchGroups } from "../../utils/storyCache";

const API_BASE = process.env.EXPO_PUBLIC_BASE_API;
const MAX_TEAMS = 10;

function isTeamAdmin(member: any): boolean {
  const role = (member?.role ?? "").toLowerCase();
  return (
    !!member?.is_admin ||
    !!member?.is_team_admin ||
    !!member?.team_admin ||
    role === "admin" ||
    role === "team_admin"
  );
}

function rankBadge(rank: number, isDark: boolean) {
  const t = {
    gold: isDark
      ? { bg: "#422006", border: "#B45309", color: "#FDE68A" }
      : { bg: "#FEF3C7", border: "#FCD34D", color: "#92400E" },
    silver: isDark
      ? { bg: "#334155", border: "#64748B", color: "#F1F5F9" }
      : { bg: "#E2E8F0", border: "#CBD5E1", color: "#334155" },
    bronze: isDark
      ? { bg: "#431407", border: "#C2410C", color: "#FED7AA" }
      : { bg: "#FFEDD5", border: "#FDBA74", color: "#9A3412" },
    indigo: isDark
      ? { bg: "#312E81", border: "#6366F1", color: "#E0E7FF" }
      : { bg: "#EEF2FF", border: "#C7D2FE", color: "#3730A3" },
    plain: isDark
      ? { bg: "#1E293B", border: "#475569", color: "#CBD5E1" }
      : { bg: "#F1F5F9", border: "#E2E8F0", color: "#475569" },
  };

  if (rank === 1) return { text: "🥇 #1", ...t.gold };
  if (rank === 2) return { text: "🥈 #2", ...t.silver };
  if (rank === 3) return { text: "🥉 #3", ...t.bronze };
  if (rank === 4) return { text: "🏅 #4", ...t.indigo };
  if (rank === 5) return { text: "🏅 #5", ...t.indigo };
  return { text: `#${rank}`, ...t.plain };
}

function buildRanked(list: any[] | undefined, mode: "daily" | "monthly") {
  const active = (list ?? []).filter((i) => (i.steps ?? 0) > 0);
  let lastKey = "";
  let lastRank = 0;
  return active.map((item, idx) => {
    const key =
      mode === "monthly"
        ? `${item.first_places ?? 0}-${item.steps}`
        : `${item.steps}`;
    const rank = key === lastKey ? lastRank : idx + 1;
    lastKey = key;
    lastRank = rank;
    return { ...item, rank };
  });
}

function WinnerCard({
  winner,
  mode,
  isDark,
  ms,
  bg,
  hasStory,
  unseen,
  onPressAvatar,
  onPressHistory,
  children,
}: {
  winner: any;
  mode: "daily" | "monthly";
  isDark: boolean;
  ms: (n: number, f?: number) => number;
  bg: string;
  hasStory?: boolean;
  unseen?: boolean;
  onPressAvatar?: () => void;
  onPressHistory?: () => void;
  children?: React.ReactNode;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.2,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 800,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const gold = isDark ? "#FCD34D" : "#D97706";
  const isMonthly = mode === "monthly";

  return (
    <View
      style={{
        backgroundColor: isDark ? "#2A1A05" : "#FFFBEB",
        borderWidth: 1.5,
        borderColor: isDark ? "#803a05" : "#FCD34D",
        borderRadius: 20,
        padding: 16,
        marginBottom: 15,
        overflow: "hidden",
      }}
    >
      {/* Top strip */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <MaterialCommunityIcons name="trophy" size={ms(18)} color={gold} />
          <Text
            style={{
              fontSize: ms(12),
              fontWeight: "800",
              letterSpacing: 1,
              color: gold,
            }}
          >
            {isMonthly ? "MONTH'S LEADER" : "WINNER OF THE DAY"}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            backgroundColor: isDark ? "#064E3B" : "#DCFCE7",
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 10,
          }}
        >
          <Animated.View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: "#22C55E",
              opacity: pulse,
            }}
          />
          <Text
            style={{
              fontSize: ms(10),
              fontWeight: "800",
              color: isDark ? "#6EE7B7" : "#15803D",
            }}
          >
            LIVE
          </Text>
        </View>
      </View>

      {/* Avatar + details + chevron */}
      <View
        style={{ flexDirection: "row", alignItems: "center", marginTop: 14 }}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={!hasStory || !onPressAvatar}
          onPress={onPressAvatar}
        >
          <View
            style={{
              padding: 3,
              borderRadius: 50,
              borderWidth: 3,
              borderColor: !hasStory
                ? "#ff7a7ae3"
                : unseen
                  ? "#10B981"
                  : "#94A3B8",
            }}
          >
            <Avatar
              uri={winner.avatar_url}
              cacheKey={winner.avatar_key}
              letter={winner.name?.charAt(0)?.toUpperCase() || "?"}
              size={64}
              bg={bg}
              fontSize={26}
            />
          </View>
          <View
            style={{
              position: "absolute",
              top: -15,
              alignSelf: "center",
              backgroundColor: "#1111",
              borderRadius: 12,
              padding: 3,
            }}
          >
            <MaterialCommunityIcons
              name="crown"
              size={ms(14)}
              color="#ff7a7ae3"
            />
          </View>
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 14, minWidth: 0 }}>
          <Text
            style={{
              fontSize: ms(19),
              fontWeight: "800",
              color: isDark ? "#F8FAFC" : "#0F172A",
            }}
            numberOfLines={1}
          >
            {winner.name}
          </Text>
          {!!winner.email && (
            <Text
              style={{
                fontSize: ms(12),
                color: isDark ? "#FCD34D" : "#B45309",
                opacity: 0.85,
                marginTop: 1,
              }}
              numberOfLines={1}
            >
              {winner.email}
            </Text>
          )}
        </View>

        {/* ✅ Chevron to open member history, same as list rows */}
        <TouchableOpacity
          onPress={onPressHistory}
          activeOpacity={0.6}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Ionicons
            name="chevron-forward"
            size={ms(22)}
            color={isDark ? "#475569" : "#94A3B8"}
          />
        </TouchableOpacity>
      </View>

      {/* Stat pills */}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#FEF3C7",
            borderRadius: 12,
            paddingVertical: 8,
          }}
        >
          <Text
            style={{
              fontSize: ms(17),
              fontWeight: "800",
              color: isDark ? "#FDE68A" : "#92400E",
            }}
          >
            {(winner.steps ?? 0).toLocaleString()}
          </Text>
          <Text
            style={{
              fontSize: ms(10),
              fontWeight: "700",
              color: isDark ? "#94A3B8" : "#B45309",
            }}
          >
            STEPS
          </Text>
        </View>
        {isMonthly && winner.first_places != null && (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "#FEF3C7",
              borderRadius: 12,
              paddingVertical: 8,
            }}
          >
            <Text
              style={{
                fontSize: ms(17),
                fontWeight: "800",
                color: isDark ? "#FDE68A" : "#92400E",
              }}
            >
              🥇 {winner.first_places}
            </Text>
            <Text
              style={{
                fontSize: ms(10),
                fontWeight: "700",
                color: isDark ? "#94A3B8" : "#B45309",
              }}
            >
              1ST-PLACE DAYS
            </Text>
          </View>
        )}
      </View>

      {children}
    </View>
  );
}

export default function MyTeamScreen() {
  const [loading, setLoading] = useState(true);
  const [teams, setTeams] = useState<any[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);

  // ✅ NEW: Leaderboard State
  const [leaderboard, setLeaderboard] = useState<any>(null);
  const [viewMode, setViewMode] = useState<"daily" | "monthly">("daily");
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  const { theme } = useTheme();
  const isDark = theme === "dark";
  const { s, vs, ms, isSmallScreen } = useResponsive();
  const { width: windowWidth } = useWindowDimensions();
  const isNarrow = isSmallScreen || windowWidth < 390;

  const styles = useMemo(() => createStyles({ s, vs, ms }), [s, vs, ms]);

  const [fetchError, setFetchError] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [joinCode, setJoinCode] = useState("");

  const [teamCount, setTeamCount] = useState(0);
  const [adminTeamCount, setAdminTeamCount] = useState(0);

  const { user: currentUser } = useAuth();

  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const refreshTeamsSilently = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/teams/my-teams`, {
        credentials: "include",
      });
      const data = await res.json();
      if (data.status === "success") setTeams(data.teams);
    } catch {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!selectedTeamId) {
        setLeaderboard(null);
        return;
      }
      let cancelled = false;

      const load = async (silent: boolean) => {
        if (!silent) setLoadingLeaderboard(true);
        try {
          const res = await fetch(
            `${API_BASE}/teams/${selectedTeamId}/leaderboard`,
            { credentials: "include" },
          );
          const data = await res.json();
          if (!cancelled && data.status === "success") setLeaderboard(data);
        } catch {
        } finally {
          if (!cancelled && !silent) setLoadingLeaderboard(false);
        }
      };

      load(false);
      const id = setInterval(() => {
        if (AppState.currentState !== "active") return;
        load(true);
        refreshTeamsSilently();
      }, 15000);

      return () => {
        cancelled = true;
        clearInterval(id);
      };
    }, [selectedTeamId, refreshTeamsSilently]),
  );

  const [renameModalVisible, setRenameModalVisible] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);

  const [deleteTeamModalVisible, setDeleteTeamModalVisible] = useState(false);
  const [deleteTeamConfirmText, setDeleteTeamConfirmText] = useState("");
  const [isDeletingTeam, setIsDeletingTeam] = useState(false);

  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  const [leaveModalVisible, setLeaveModalVisible] = useState(false);
  const [leaveConfirmText, setLeaveConfirmText] = useState("");
  const [isLeaving, setIsLeaving] = useState(false);

  const router = useRouter();
  const { prefill, team_id } = useLocalSearchParams<{
    prefill?: string;
    team_id?: string;
  }>();

  useEffect(() => {
    if (team_id && teams.length > 0) {
      const numericTeamId = Number(team_id);
      if (teams.some((t: any) => Number(t.id) === numericTeamId)) {
        setSelectedTeamId(numericTeamId);
        router.setParams({ team_id: undefined });
      }
    }
  }, [team_id, teams, router]);

  useEffect(() => {
    const onBackPress = () => {
      if (selectedTeamId !== null) {
        setSelectedTeamId(null);
        return true;
      }
      return false;
    };
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      onBackPress,
    );
    return () => subscription.remove();
  }, [selectedTeamId]);

  useEffect(() => {
    if (prefill && typeof prefill === "string") {
      setJoinCode(prefill.toUpperCase());
      setSelectedTeamId(null);
    }
  }, [prefill]);

  const fetchTeams = async () => {
    setLoading(true);
    setFetchError(false);
    try {
      const res = await fetch(`${API_BASE}/teams/my-teams`, {
        credentials: "include",
      });
      if (res.status === 401) {
        router.replace("/login?sessionExpired=true");
        return;
      }
      const data = await res.json();
      if (data.status === "success") {
        setTeams(data.teams);
        setTeamCount(data.teams.length);
        setAdminTeamCount(data.teams.filter((t: any) => t.is_admin).length);
      } else {
        setFetchError(true);
      }
    } catch (e) {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeams();
  }, []);

  const [storyGroups, setStoryGroups] = useState<any[]>([]);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerStart, setViewerStart] = useState(0);

  const loadStories = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/stories`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === "success") {
        const groups = (data.groups ?? []).filter(
          (g: any) => g.stories?.length,
        );
        setStoryGroups(groups);
        prefetchGroups(groups); // background download, not awaited
      }
    } catch {
      /* rings just won't show */
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadStories();
    }, [loadStories]),
  );

  const storyIndexByUser = useMemo(() => {
    const m = new Map<number, number>();
    storyGroups.forEach((g, i) => m.set(Number(g.user_id), i));
    return m;
  }, [storyGroups]);

  const activeTeam = useMemo(() => {
    return teams.find((t) => t.id === selectedTeamId) || null;
  }, [teams, selectedTeamId]);

  const rankedList = useMemo(
    () =>
      buildRanked(
        viewMode === "daily"
          ? leaderboard?.daily_leaderboard
          : leaderboard?.monthly_leaderboard,
        viewMode,
      ),
    [leaderboard, viewMode],
  );

  const winnerIds = useMemo(() => {
    const ids = new Set<number>();
    const list =
      viewMode === "daily"
        ? leaderboard?.daily_winners
        : leaderboard?.monthly_winners;
    if (Array.isArray(list)) {
      list.forEach((w: any) => ids.add(Number(w.user_id)));
    }
    const single =
      viewMode === "daily"
        ? leaderboard?.daily_winner
        : leaderboard?.monthly_winner;
    if (single) ids.add(Number(single.user_id));
    return ids;
  }, [leaderboard, viewMode]);

  const listItems = useMemo(
    () => rankedList.filter((i) => !winnerIds.has(Number(i.user_id))),
    [rankedList, winnerIds],
  );

  const sortedTeams = useMemo(() => {
    return [...teams].sort((a, b) => {
      if (a.is_admin && !b.is_admin) return -1;
      if (!a.is_admin && b.is_admin) return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [teams]);

  const ONLINE_WINDOW_MS = 15 * 60 * 1000;

  function isOnlineMember(m: any): boolean {
    if (!m?.last_seen) return false;
    const raw: string = m.last_seen;
    const withTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw) ? raw : `${raw}+05:30`;
    const t = Date.parse(withTz);
    if (isNaN(t)) return false;
    return Date.now() - t <= ONLINE_WINDOW_MS;
  }

  function teamOnlineCount(team: any): number {
    return (team?.members ?? []).filter(isOnlineMember).length;
  }

  function teamSignedInCount(team: any): number {
    return (team?.members ?? []).filter((m: any) => !!m.is_signed_in).length;
  }

  function allTeamsOnlineCount(): number {
    const uniqueUsers = new Set();
    teams.forEach((t) => {
      (t.members ?? []).forEach((m: any) => {
        if (isOnlineMember(m)) uniqueUsers.add(m.user_id);
      });
    });
    return uniqueUsers.size;
  }

  function allTeamsMemberCount(): number {
    const uniqueUsers = new Set();
    teams.forEach((t) => {
      (t.members ?? []).forEach((m: any) => {
        uniqueUsers.add(m.user_id);
      });
    });
    return uniqueUsers.size;
  }

  function allTeamsSignedInCount(): number {
    const uniqueUsers = new Set();
    teams.forEach((t) => {
      (t.members ?? []).forEach((m: any) => {
        if (m.is_signed_in) uniqueUsers.add(m.user_id);
      });
    });
    return uniqueUsers.size;
  }

  const colorForUser = (userId: number) => {
    const colors = [
      "#4F46E5",
      "#0284C7",
      "#059669",
      "#D97706",
      "#DB2777",
      "#7C3AED",
      "#0891B2",
      "#EA580C",
    ];
    return colors[Math.abs(Number(userId) || 0) % colors.length];
  };

  const handleCreate = async () => {
    if (!teamName) return Alert.alert("Error", "Enter a team name");
    try {
      const res = await fetch(`${API_BASE}/teams/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: teamName }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert("Error", data?.error || "Failed to create team");
        return;
      }
      setTeamName("");
      fetchTeams();
    } catch (e) {
      Alert.alert("Error", "Failed to create team");
    }
  };

  const handleJoin = async () => {
    if (!joinCode) return Alert.alert("Error", "Enter a code");
    try {
      const res = await fetch(`${API_BASE}/teams/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code: joinCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        Alert.alert("Error", data?.error || "Failed to join team");
        return;
      }
      setJoinCode("");
      fetchTeams();
    } catch (e) {
      Alert.alert("Error", "Failed to join team");
    }
  };

  const handleShare = () => {
    if (!activeTeam) return;
    const joinLink = `https://TaskCare360.pythonanywhere.com/join-team?code=${activeTeam.join_code}`;
    const message =
      `🎯 You've been invited to join "${activeTeam.name}" on FitWisely!\n\n` +
      `━━━━━━━━━━━━━━━━━━━━\n   JOIN CODE\n   ${activeTeam.join_code}\n━━━━━━━━━━━━━━━━━━━━\n\n` +
      `👇 Tap below to join automatically\n${joinLink}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━\n\n` +
      `Or join manually:\n1. Open FitWisely\n2. Tap the "Teams" tab\n3. Enter the code above in "Join a Team"`;
    Share.share({ message });
  };

  const openRenameModal = () => {
    setRenameValue(activeTeam?.name || "");
    setRenameModalVisible(true);
  };

  const executeRenameTeam = async () => {
    const trimmed = renameValue.trim();
    if (!trimmed) return Alert.alert("Error", "Team name cannot be empty");
    if (trimmed === activeTeam?.name) {
      setRenameModalVisible(false);
      return;
    }

    setIsRenaming(true);
    try {
      const res = await fetch(`${API_BASE}/teams/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: trimmed, team_id: activeTeam?.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Error", data?.error || "Failed to rename team");
        return;
      }
      setRenameModalVisible(false);
      await fetchTeams();
    } catch {
      Alert.alert("Error", "Network error");
    } finally {
      setIsRenaming(false);
    }
  };

  const startDM = async (userId: number, name: string) => {
    try {
      const res = await fetch(`${API_BASE}/dm/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ user_id: userId }),
      });
      const data = await res.json();
      if (!res.ok)
        return Alert.alert("Couldn't start chat", data.error || "Try again.");
      router.push({
        pathname: "/teams/chat/[id]",
        params: { id: String(data.team_id), name, dm: "1" },
      });
    } catch {
      Alert.alert("Network error", "Please try again.");
    }
  };

  const openDeleteModal = (memberId: number, memberName: string) => {
    setMemberToDelete({ id: memberId, name: memberName });
    setDeleteConfirmText("");
    setDeleteModalVisible(true);
  };

  const [isTransferring, setIsTransferring] = useState(false);

  const handleTransferAdmin = (userId: number, userName: string) => {
    Alert.alert(
      "Transfer Admin Role?",
      `${userName} will become the new team admin. You will be demoted to a regular member.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          style: "destructive",
          onPress: async () => {
            setIsTransferring(true);
            try {
              const res = await fetch(`${API_BASE}/teams/transfer-admin`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                  team_id: activeTeam?.id,
                  user_id: userId,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (res.ok) {
                Alert.alert("Success", `${userName} is now the team admin.`);
                await fetchTeams();
              } else {
                Alert.alert(
                  "Error",
                  data.error || data.message || "Failed to transfer admin role",
                );
              }
            } catch {
              Alert.alert("Error", "Network error");
            } finally {
              setIsTransferring(false);
            }
          },
        },
      ],
    );
  };

  const executeDeleteMember = async () => {
    if (!memberToDelete || deleteConfirmText !== "DELETE") return;
    setIsDeleting(true);
    setDeleteModalVisible(false);

    try {
      const res = await fetch(
        `${API_BASE}/teams/members/${memberToDelete.id}?team_id=${activeTeam?.id}`,
        { method: "DELETE", credentials: "include" },
      );
      const data = await res.json();
      if (res.ok) {
        Alert.alert("Removed", `${memberToDelete.name} removed.`);
        fetchTeams();
      } else {
        Alert.alert("Error", data.error || "Failed to remove member");
      }
    } catch (e) {
      Alert.alert("Error", "Network error");
    } finally {
      setIsDeleting(false);
      setMemberToDelete(null);
    }
  };

  const executeDeleteTeam = async () => {
    if (deleteTeamConfirmText !== "DELETE" || !activeTeam) return;
    setIsDeletingTeam(true);
    setDeleteTeamModalVisible(false);

    try {
      const res = await fetch(
        `${API_BASE}/teams/delete?team_id=${activeTeam.id}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Error", data?.error || "Failed to delete team");
        return;
      }
      setSelectedTeamId(null);
      await fetchTeams();
    } catch (e) {
      Alert.alert("Error", "Network error");
    } finally {
      setIsDeletingTeam(false);
    }
  };

  const executeLeaveTeam = async () => {
    if (leaveConfirmText !== "EXIT" || !activeTeam) return;
    const leftTeamName = activeTeam.name;
    const teamId = activeTeam.id;

    setIsLeaving(true);
    try {
      const res = await fetch(`${API_BASE}/teams/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ team_id: teamId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert("Error", data?.error || "Failed to leave team");
        return;
      }
      setLeaveModalVisible(false);
      setSelectedTeamId(null);
      await fetchTeams();
      Alert.alert("Left team", `You have left "${leftTeamName}".`);
    } catch {
      Alert.alert("Error", "Network error");
    } finally {
      setIsLeaving(false);
    }
  };

  const buildMember = (item: any) => {
    const isMe = Number(item.user_id) === Number(activeTeam?.current_user_id);
    const rank = item.rank ?? 1;
    const badge = rankBadge(rank, isDark);

    const teamMemberInfo = activeTeam?.members?.find(
      (m: any) => Number(m.user_id) === Number(item.user_id),
    );
    const isAdmin = isTeamAdmin(teamMemberInfo ?? item);
    const signedIn = !!teamMemberInfo?.is_signed_in;
    const online = isOnlineMember(teamMemberInfo ?? item);
    const memberEmail = teamMemberInfo?.email || item.email || "";

    const gIdx = storyIndexByUser.get(Number(item.user_id));
    const group = gIdx !== undefined ? storyGroups[gIdx] : undefined;
    const hasStory = !!group;
    const unseen =
      !!group &&
      !group.is_me &&
      (group.stories ?? []).some((x: any) => !x.seen);
    const ringColor = !hasStory
      ? "transparent"
      : unseen
        ? "#10B981"
        : "#94A3B8";

    const showCrown = !!activeTeam?.is_admin && !isMe && !isAdmin;
    const showChat = !isMe;
    const showTrash = !!activeTeam?.is_admin && !isMe && !isAdmin;
    const showExit = isMe && !activeTeam?.is_admin;
    const hasActions = showCrown || showChat || showTrash || showExit;

    const openMemberHistory = () => {
      if (!activeTeam?.is_admin && !isMe) {
        Alert.alert(
          "Private",
          "Detailed history is only visible to the team admin.",
        );
        return;
      }
      router.push({
        pathname: "/teams/member/[idx]",
        params: { idx: String(item.user_id), team_id: String(activeTeam?.id) },
      });
    };

    const crownBtn = showCrown ? (
      <TouchableOpacity
        key="crown"
        style={[
          styles.actionItem,
          styles.makeAdminBtn,
          isDark && { backgroundColor: "#0C4A6E" },
        ]}
        disabled={isTransferring}
        onPress={() => handleTransferAdmin(item.user_id, item.name)}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="crown-outline"
          size={ms(18)}
          color={isDark ? "#38BDF8" : "#0284C7"}
        />
        <Text
          style={[
            styles.actionItemText,
            { color: isDark ? "#38BDF8" : "#0284C7" },
          ]}
          numberOfLines={1}
        >
          Admin
        </Text>
      </TouchableOpacity>
    ) : null;

    const chatBtn = showChat ? (
      <TouchableOpacity
        key="chat"
        style={[
          styles.actionItem,
          styles.dmBtn,
          isDark && { backgroundColor: "#064E3B" },
        ]}
        onPress={() => startDM(item.user_id, item.name)}
        activeOpacity={0.7}
      >
        <Ionicons
          name="chatbubble-ellipses-outline"
          size={ms(18)}
          color="#10B981"
        />
        <Text
          style={[styles.actionItemText, { color: "#10B981" }]}
          numberOfLines={1}
        >
          Message
        </Text>
      </TouchableOpacity>
    ) : null;

    const trashBtn = showTrash ? (
      <TouchableOpacity
        key="trash"
        style={[
          styles.actionItem,
          styles.trashBtn,
          isDark && { backgroundColor: "#450A0A" },
        ]}
        onPress={() => openDeleteModal(item.user_id, item.name)}
        activeOpacity={0.7}
      >
        <Ionicons name="trash-outline" size={ms(18)} color="#DC2626" />
        <Text
          style={[styles.actionItemText, { color: "#DC2626" }]}
          numberOfLines={1}
        >
          Remove
        </Text>
      </TouchableOpacity>
    ) : null;

    const exitBtn = showExit ? (
      <TouchableOpacity
        key="exit"
        style={[
          styles.actionItem,
          styles.exitBtn,
          isDark && { backgroundColor: "#431407" },
        ]}
        onPress={() => {
          setLeaveConfirmText("");
          setLeaveModalVisible(true);
        }}
        activeOpacity={0.7}
      >
        <Ionicons name="exit-outline" size={ms(18)} color="#EA580C" />
        <Text
          style={[styles.actionItemText, { color: "#EA580C" }]}
          numberOfLines={1}
        >
          Leave Team
        </Text>
      </TouchableOpacity>
    ) : null;

    const statusRow = (
      <View style={styles.statusRow}>
        <Text style={[styles.memberStatus, isDark && { color: "#94A3B8" }]}>
          {signedIn ? "🟢 Signed In" : "⚪ Signed Out"}
        </Text>
        <Text style={[styles.memberStatus, isDark && { color: "#94A3B8" }]}>
          {online ? "🟢 Online" : "⚪ Offline"}
        </Text>
      </View>
    );

    const actionsRow = hasActions ? (
      <View
        style={[styles.actionsRow, isDark && { borderTopColor: "#334155" }]}
      >
        {crownBtn}
        {chatBtn}
        {trashBtn}
        {exitBtn}
      </View>
    ) : null;

    return {
      isMe,
      badge,
      isAdmin,
      memberEmail,
      gIdx,
      hasStory,
      ringColor,
      openMemberHistory,
      statusRow,
      actionsRow,
    };
  };

  if (fetchError && teams.length === 0) {
    return (
      <View
        style={[
          styles.container,
          isDark && { backgroundColor: "#0F172A" },
          { justifyContent: "center", alignItems: "center", padding: 20 },
        ]}
      >
        <MaterialCommunityIcons
          name="cloud-off-outline"
          size={ms(64)}
          color={isDark ? "#334155" : "#94A3B8"}
        />
        <Text
          style={{
            fontSize: ms(16),
            color: isDark ? "#94A3B8" : "#64748B",
            marginTop: 12,
            textAlign: "center",
          }}
        >
          Could not load teams. Check your connection.
        </Text>
        <TouchableOpacity
          style={[styles.btnPrimary, { marginTop: 16, paddingHorizontal: 40 }]}
          onPress={fetchTeams}
        >
          <Text style={styles.btnText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loading && teams.length === 0)
    return (
      <ActivityIndicator
        style={{ flex: 1, backgroundColor: isDark ? "#0F172A" : "#fff" }}
        size="large"
      />
    );

  if (teams.length === 0) {
    return (
      <ScrollView
        style={[styles.container, isDark && { backgroundColor: "#0F172A" }]}
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <Text style={[styles.title, isDark && { color: "#F8FAFC" }]}>
          Teams
        </Text>
        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
            Create a Team
          </Text>
          <TextInput
            style={[
              styles.input,
              isDark && {
                backgroundColor: "#0F172A",
                borderColor: "#334155",
                color: "#fff",
              },
            ]}
            placeholder="Team Name"
            placeholderTextColor={isDark ? "#64748B" : "#94A3B8"}
            value={teamName}
            onChangeText={setTeamName}
          />
          <TouchableOpacity style={styles.btnPrimary} onPress={handleCreate}>
            <Text style={styles.btnText}>Create</Text>
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.card,
            isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
          ]}
        >
          <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
            Join a Team
          </Text>
          <TextInput
            style={[
              styles.input,
              isDark && {
                backgroundColor: "#0F172A",
                borderColor: "#334155",
                color: "#fff",
              },
            ]}
            placeholder="Enter Join Code"
            placeholderTextColor={isDark ? "#64748B" : "#94A3B8"}
            value={joinCode}
            onChangeText={setJoinCode}
            autoCapitalize="characters"
          />
          <TouchableOpacity style={styles.btnSecondary} onPress={handleJoin}>
            <Text style={styles.btnText}>Join</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={[styles.container, isDark && { backgroundColor: "#0F172A" }]}
      contentContainerStyle={{ paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={fetchTeams}
          tintColor={isDark ? "#fff" : undefined}
        />
      }
    >
      <View style={styles.topLinksRow}>
        <TouchableOpacity
          style={[styles.topLink, { backgroundColor: "#10B981" }]}
          onPress={() => router.push("/chats")}
          activeOpacity={0.8}
        >
          <Ionicons name="chatbubbles-outline" size={ms(18)} color="#fff" />
          <Text style={styles.topLinkText}>My Chats</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.topLink, { backgroundColor: "#DB2777" }]}
          onPress={() => router.push("/reels")}
          activeOpacity={0.8}
        >
          <Ionicons name="play-circle-outline" size={ms(18)} color="#fff" />
          <Text style={styles.topLinkText}>Reels</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.switcherContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.switcherScroll}
        >
          {sortedTeams.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[
                styles.teamPill,
                isDark && { backgroundColor: "#1E293B" },
                selectedTeamId === t.id && styles.teamPillActive,
                selectedTeamId === t.id &&
                  isDark && { backgroundColor: "#4F46E5" },
              ]}
              onPress={() => setSelectedTeamId(t.id)}
            >
              <Text
                style={[
                  styles.teamPillText,
                  isDark && { color: "#94A3B8" },
                  selectedTeamId === t.id && styles.teamPillTextActive,
                  selectedTeamId === t.id && isDark && { color: "#fff" },
                ]}
              >
                {t.is_admin ? "👑 " : ""}
                {t.name}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[
              styles.addTeamPill,
              isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
              selectedTeamId === null && styles.addTeamPillActive,
            ]}
            onPress={() => setSelectedTeamId(null)}
          >
            <Ionicons
              name="add"
              size={ms(20)}
              color={
                selectedTeamId === null
                  ? "#fff"
                  : isDark
                    ? "#818CF8"
                    : "#4F46E5"
              }
            />
            <Text
              style={[
                styles.addTeamPillText,
                isDark && { color: "#818CF8" },
                selectedTeamId === null && { color: "#fff" },
              ]}
            >
              Add / Join
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      <View
        style={[
          styles.teamStatsCard,
          isDark && { backgroundColor: "#1E293B", borderColor: "#334155" },
        ]}
      >
        <View style={styles.teamStatsRowInner}>
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="account-group"
              size={ms(18)}
              color={isDark ? "#818CF8" : "#4F46E5"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {teamCount}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              Teams
            </Text>
          </View>
          <View
            style={[
              styles.teamStatDivider,
              isDark && { backgroundColor: "#334155" },
            ]}
          />
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="crown"
              size={ms(18)}
              color={isDark ? "#FCD34D" : "#D97706"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {adminTeamCount}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              Leading
            </Text>
          </View>
          <View
            style={[
              styles.teamStatDivider,
              isDark && { backgroundColor: "#334155" },
            ]}
          />
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="account-multiple"
              size={ms(18)}
              color={isDark ? "#38BDF8" : "#0284C7"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {activeTeam
                ? (activeTeam.members?.length ?? 0)
                : allTeamsMemberCount()}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              {activeTeam ? "Members" : "Total Members"}
            </Text>
          </View>
        </View>

        <View style={styles.teamStatsRowInner}>
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="check-circle"
              size={ms(18)}
              color={isDark ? "#4ADE80" : "#16A34A"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {activeTeam ? teamOnlineCount(activeTeam) : allTeamsOnlineCount()}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              {activeTeam ? "Online" : "Total Online"}
            </Text>
          </View>
          <View
            style={[
              styles.teamStatDivider,
              isDark && { backgroundColor: "#334155" },
            ]}
          />
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="login"
              size={ms(18)}
              color={isDark ? "#38BDF8" : "#0284C7"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {activeTeam
                ? teamSignedInCount(activeTeam)
                : allTeamsSignedInCount()}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              {activeTeam ? "Signed In" : "Total Signed In"}
            </Text>
          </View>
          <View
            style={[
              styles.teamStatDivider,
              isDark && { backgroundColor: "#334155" },
            ]}
          />
          <View style={styles.teamStatItem}>
            <MaterialCommunityIcons
              name="format-list-numbered"
              size={ms(18)}
              color={isDark ? "#CBD5E1" : "#475569"}
            />
            <Text
              style={[styles.teamStatValue, isDark && { color: "#F8FAFC" }]}
            >
              {teamCount}/{MAX_TEAMS}
            </Text>
            <Text
              style={[styles.teamStatLabel, isDark && { color: "#94A3B8" }]}
            >
              Slots
            </Text>
          </View>
        </View>
      </View>

      {!activeTeam ? (
        <View style={{ paddingBottom: 20 }}>
          {teams.length >= MAX_TEAMS ? (
            <View
              style={[
                styles.limitCard,
                isDark && {
                  backgroundColor: "#450A0A",
                  borderColor: "#7F1D1D",
                },
              ]}
            >
              <MaterialCommunityIcons
                name="alert-circle"
                size={ms(40)}
                color="#DC2626"
                style={{ alignSelf: "center", marginBottom: 10 }}
              />
              <Text style={[styles.limitTitle, isDark && { color: "#FCA5A5" }]}>
                Team Limit Reached
              </Text>
              <Text style={[styles.limitText, isDark && { color: "#FECACA" }]}>
                You can only be part of a maximum of {MAX_TEAMS} teams. Please
                contact admin if you need to create or join more.
              </Text>
            </View>
          ) : (
            <View style={styles.twoColumnRow}>
              <View
                style={[
                  styles.halfCard,
                  isDark && {
                    backgroundColor: "#1E293B",
                    borderColor: "#334155",
                  },
                ]}
              >
                <Text
                  style={[styles.halfCardTitle, isDark && { color: "#F8FAFC" }]}
                >
                  Create
                </Text>
                <TextInput
                  style={[
                    styles.compactInput,
                    isDark && {
                      backgroundColor: "#0F172A",
                      borderColor: "#334155",
                      color: "#fff",
                    },
                  ]}
                  placeholder="Team Name"
                  placeholderTextColor={isDark ? "#64748B" : "#94A3B8"}
                  value={teamName}
                  onChangeText={setTeamName}
                />
                <TouchableOpacity
                  style={styles.btnPrimaryCompact}
                  onPress={handleCreate}
                >
                  <Text style={styles.btnTextCompact}>Create Team</Text>
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.halfCard,
                  isDark && {
                    backgroundColor: "#1E293B",
                    borderColor: "#334155",
                  },
                ]}
              >
                <Text
                  style={[styles.halfCardTitle, isDark && { color: "#F8FAFC" }]}
                >
                  Join
                </Text>
                <TextInput
                  style={[
                    styles.compactInput,
                    isDark && {
                      backgroundColor: "#0F172A",
                      borderColor: "#334155",
                      color: "#fff",
                    },
                  ]}
                  placeholder="Join Code"
                  placeholderTextColor={isDark ? "#64748B" : "#94A3B8"}
                  value={joinCode}
                  onChangeText={setJoinCode}
                  autoCapitalize="characters"
                />
                <TouchableOpacity
                  style={styles.btnSecondaryCompact}
                  onPress={handleJoin}
                >
                  <Text style={styles.btnTextCompact}>Join Team</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {sortedTeams.length > 0 && (
            <View style={{ marginBottom: 4 }}>
              <Text style={[styles.cardTitle, isDark && { color: "#F8FAFC" }]}>
                Your Teams
              </Text>
              {sortedTeams.map((t) => {
                const onlineCount = teamOnlineCount(t);
                const signedInCount = teamSignedInCount(t);
                const totalMembers = t.members?.length ?? 0;

                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[
                      styles.teamListItem,
                      isDark && {
                        backgroundColor: "#1E293B",
                        borderColor: "#334155",
                      },
                    ]}
                    onPress={() => setSelectedTeamId(t.id)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.teamListLeft}>
                      <View
                        style={[
                          styles.teamListBadge,
                          {
                            backgroundColor: t.is_admin
                              ? isDark
                                ? "#422006"
                                : "#FEF3C7"
                              : isDark
                                ? "#312E81"
                                : "#E0E7FF",
                          },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={t.is_admin ? "crown" : "account"}
                          size={ms(16)}
                          color={
                            t.is_admin
                              ? isDark
                                ? "#FCD34D"
                                : "#B45309"
                              : isDark
                                ? "#818CF8"
                                : "#4F46E5"
                          }
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.teamListName,
                            isDark && { color: "#F8FAFC" },
                          ]}
                          numberOfLines={1}
                        >
                          {t.name}
                        </Text>
                        <Text
                          style={[
                            styles.teamListRole,
                            isDark && { color: "#94A3B8" },
                          ]}
                        >
                          {t.is_admin ? "Admin" : "Member"} • {totalMembers}{" "}
                          member{totalMembers === 1 ? "" : "s"}
                        </Text>

                        <View style={styles.teamPillRow}>
                          <View
                            style={[
                              styles.teamStatusPill,
                              isDark && {
                                backgroundColor: "#0F172A",
                                borderColor: "#334155",
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.teamStatusDot,
                                {
                                  backgroundColor: isDark
                                    ? "#4ADE80"
                                    : "#16A34A",
                                },
                              ]}
                            />
                            <Text
                              style={[
                                styles.teamStatusPillText,
                                { color: isDark ? "#4ADE80" : "#16A34A" },
                              ]}
                            >
                              {onlineCount} online
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.teamStatusPill,
                              isDark && {
                                backgroundColor: "#0F172A",
                                borderColor: "#334155",
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.teamStatusDot,
                                {
                                  backgroundColor: isDark
                                    ? "#38BDF8"
                                    : "#0284C7",
                                },
                              ]}
                            />
                            <Text
                              style={[
                                styles.teamStatusPillText,
                                { color: isDark ? "#38BDF8" : "#0284C7" },
                              ]}
                            >
                              {signedInCount} signed in
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    <Ionicons
                      name="chevron-forward"
                      size={ms(20)}
                      color={isDark ? "#475569" : "#94A3B8"}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      ) : (
        <>
          <View style={styles.teamHeader}>
            <View style={styles.teamTitleRow}>
              <View style={styles.teamNameWrap}>
                <Text
                  style={[styles.title, isDark && { color: "#F8FAFC" }]}
                  numberOfLines={1}
                >
                  {activeTeam.name}
                </Text>
                {activeTeam.is_admin && (
                  <TouchableOpacity
                    style={styles.editNameBtn}
                    onPress={openRenameModal}
                  >
                    <MaterialCommunityIcons
                      name="pencil-outline"
                      size={ms(20)}
                      color={isDark ? "#38BDF8" : "#0284C7"}
                    />
                  </TouchableOpacity>
                )}
              </View>

              {!!activeTeam.join_code && (
                <TouchableOpacity
                  style={[styles.codePill, isDark && styles.codePillDark]}
                  onPress={() => Share.share({ message: activeTeam.join_code })}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons
                    name="key-variant"
                    size={ms(13)}
                    color={isDark ? "#FCD34D" : "#B45309"}
                  />
                  <Text
                    style={[styles.codeText, isDark && { color: "#FDE68A" }]}
                  >
                    {activeTeam.join_code}
                  </Text>
                  <Ionicons
                    name="share-outline"
                    size={ms(13)}
                    color={isDark ? "#FCD34D" : "#B45309"}
                  />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.teamActions}>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: "#0284C7" }]}
                onPress={() => {
                  if (
                    !activeTeam?.id ||
                    !Number.isInteger(Number(activeTeam.id))
                  ) {
                    Alert.alert(
                      "Error",
                      "Invalid team ID. Please select a team again.",
                    );
                    return;
                  }
                  router.push({
                    pathname: "/teams/chat/[id]",
                    params: {
                      idx: String(activeTeam.id),
                      id: String(activeTeam.id),
                      name: activeTeam.name,
                    },
                  });
                }}
              >
                <MaterialCommunityIcons
                  name="chat-outline"
                  size={ms(18)}
                  color="#fff"
                />
                <Text style={styles.actionBtnText}>Chat</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: "#4F46E5" }]}
                onPress={handleShare}
              >
                <MaterialCommunityIcons
                  name="share-variant"
                  size={ms(18)}
                  color="#fff"
                />
                <Text style={styles.actionBtnText}>Invite</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ✅ Toggle Buttons */}
          <View
            style={{ flexDirection: "row", marginBottom: 15, marginTop: 10 }}
          >
            <TouchableOpacity
              onPress={() => setViewMode("daily")}
              style={{
                marginRight: 15,
                paddingBottom: 5,
                borderBottomWidth: viewMode === "daily" ? 2 : 0,
                borderBottomColor: "#4F46E5",
              }}
            >
              <Text
                style={{
                  fontSize: ms(16),
                  fontWeight: viewMode === "daily" ? "800" : "600",
                  color: isDark
                    ? viewMode === "daily"
                      ? "#F8FAFC"
                      : "#94A3B8"
                    : viewMode === "daily"
                      ? "#0F172A"
                      : "#64748B",
                }}
              >
                Today
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setViewMode("monthly")}
              style={{
                paddingBottom: 5,
                borderBottomWidth: viewMode === "monthly" ? 2 : 0,
                borderBottomColor: "#4F46E5",
              }}
            >
              <Text
                style={{
                  fontSize: ms(16),
                  fontWeight: viewMode === "monthly" ? "800" : "600",
                  color: isDark
                    ? viewMode === "monthly"
                      ? "#F8FAFC"
                      : "#94A3B8"
                    : viewMode === "monthly"
                      ? "#0F172A"
                      : "#64748B",
                }}
              >
                This Month
              </Text>
            </TouchableOpacity>
          </View>

          {/* ✅ Winner Banner */}
          {loadingLeaderboard ? (
            <ActivityIndicator
              size="large"
              color="#4F46E5"
              style={{ marginVertical: 20 }}
            />
          ) : (
            <>
              {(() => {
                const winners: any[] =
                  viewMode === "daily"
                    ? leaderboard?.daily_winners?.length
                      ? leaderboard.daily_winners
                      : leaderboard?.daily_winner
                        ? [leaderboard.daily_winner]
                        : []
                    : leaderboard?.monthly_winners?.length
                      ? leaderboard.monthly_winners
                      : leaderboard?.monthly_winner
                        ? [leaderboard.monthly_winner]
                        : [];

                if (winners.length === 0) return null;

                return (
                  <>
                    {winners.length > 1 && (
                      <Text
                        style={{
                          fontSize: ms(12),
                          fontWeight: "800",
                          letterSpacing: 1,
                          color: isDark ? "#FCD34D" : "#B45309",
                          marginBottom: 8,
                        }}
                      >
                        🏆 TIED {viewMode === "daily" ? "TODAY" : "THIS MONTH"}{" "}
                        · {winners.length} WINNERS
                      </Text>
                    )}
                    {winners.map((w) => {
                      const wm = buildMember(w);

                      const wGIdx = storyIndexByUser.get(Number(w.user_id));
                      const wHasStory = wGIdx !== undefined;
                      const wUnseen =
                        wHasStory &&
                        !storyGroups[wGIdx!].is_me &&
                        storyGroups[wGIdx!].stories.some((x: any) => !x.seen);

                      return (
                        <WinnerCard
                          key={w.user_id}
                          winner={w}
                          mode={viewMode}
                          isDark={isDark}
                          ms={ms}
                          bg={colorForUser(w.user_id)}
                          hasStory={wHasStory}
                          unseen={wUnseen}
                          onPressAvatar={() => {
                            if (!wHasStory) return;
                            setViewerStart(wGIdx!);
                            setViewerOpen(true);
                          }}
                          onPressHistory={wm.openMemberHistory}
                        >
                          <View style={{ marginTop: 12 }}>
                            {wm.statusRow}
                            {wm.actionsRow}
                          </View>
                        </WinnerCard>
                      );
                    })}
                  </>
                );
              })()}

              {listItems.length > 0 && (
                <Text style={[styles.subtitle, isDark && { color: "#94A3B8" }]}>
                  {viewMode === "daily"
                    ? "Today's Leaderboard"
                    : "Monthly Leaderboard"}
                </Text>
              )}

              {rankedList.length === 0 && (
                <View
                  style={{
                    alignItems: "center",
                    padding: 24,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: isDark ? "#334155" : "#CBD5E1",
                    backgroundColor: isDark ? "#1E293B" : "#fff",
                    marginBottom: 20,
                  }}
                >
                  <MaterialCommunityIcons
                    name="walk"
                    size={ms(44)}
                    color={isDark ? "#64748B" : "#94A3B8"}
                  />
                  <Text
                    style={{
                      fontSize: ms(16),
                      fontWeight: "800",
                      marginTop: 10,
                      color: isDark ? "#F8FAFC" : "#0F172A",
                    }}
                  >
                    No steps logged yet
                  </Text>
                  <Text
                    style={{
                      fontSize: ms(13),
                      textAlign: "center",
                      lineHeight: ms(19),
                      marginTop: 6,
                      color: isDark ? "#94A3B8" : "#64748B",
                    }}
                  >
                    Go to the Steps tab and walk 10–20 steps, or wait for
                    another member to log steps. The leaderboard will appear
                    here.
                  </Text>
                </View>
              )}

              {/* ✅ Leaderboard List */}
              <View style={{ paddingBottom: 20 }}>
                {listItems.map((item: any) => {
                  const isMe =
                    Number(item.user_id) === Number(activeTeam.current_user_id);
                  const rank = item.rank;
                  const badge = rankBadge(rank, isDark);

                  // 1️⃣ Find the row from activeTeam.members FIRST
                  const teamMemberInfo = activeTeam?.members?.find(
                    (m: any) => Number(m.user_id) === Number(item.user_id),
                  );

                  // 2️⃣ Now derive everything else from it
                  const isAdmin = isTeamAdmin(teamMemberInfo ?? item);
                  const signedIn = !!teamMemberInfo?.is_signed_in;
                  const online = isOnlineMember(teamMemberInfo ?? item);
                  const memberEmail = teamMemberInfo?.email || item.email || "";

                  const gIdx = storyIndexByUser.get(Number(item.user_id));
                  const hasStory = gIdx !== undefined;
                  const unseen =
                    hasStory &&
                    !storyGroups[gIdx!].is_me &&
                    storyGroups[gIdx!].stories.some((x: any) => !x.seen);
                  const ringColor = !hasStory
                    ? "transparent"
                    : unseen
                      ? "#10B981"
                      : "#94A3B8";

                  const showCrown = activeTeam.is_admin && !isMe && !isAdmin;
                  const showChat = !isMe;
                  const showTrash = activeTeam.is_admin && !isMe && !isAdmin;
                  const showExit = isMe && !activeTeam.is_admin;
                  const hasActions =
                    showCrown || showChat || showTrash || showExit;

                  const openMemberHistory = () => {
                    if (!activeTeam.is_admin && !isMe) {
                      Alert.alert(
                        "Private",
                        "Detailed history is only visible to the team admin.",
                      );
                      return;
                    }
                    router.push({
                      pathname: "/teams/member/[idx]",
                      params: {
                        idx: String(item.user_id),
                        team_id: String(activeTeam.id),
                      },
                    });
                  };

                  const crownBtn = showCrown ? (
                    <TouchableOpacity
                      key="crown"
                      style={[
                        styles.actionItem,
                        styles.makeAdminBtn,
                        isDark && { backgroundColor: "#0C4A6E" },
                      ]}
                      disabled={isTransferring}
                      onPress={() =>
                        handleTransferAdmin(item.user_id, item.name)
                      }
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name="crown-outline"
                        size={ms(18)}
                        color={isDark ? "#38BDF8" : "#0284C7"}
                      />
                      <Text
                        style={[
                          styles.actionItemText,
                          { color: isDark ? "#38BDF8" : "#0284C7" },
                        ]}
                        numberOfLines={1}
                      >
                        Make Admin
                      </Text>
                    </TouchableOpacity>
                  ) : null;

                  const chatBtn = showChat ? (
                    <TouchableOpacity
                      key="chat"
                      style={[
                        styles.actionItem,
                        styles.dmBtn,
                        isDark && { backgroundColor: "#064E3B" },
                      ]}
                      onPress={() => startDM(item.user_id, item.name)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={ms(18)}
                        color="#10B981"
                      />
                      <Text
                        style={[styles.actionItemText, { color: "#10B981" }]}
                        numberOfLines={1}
                      >
                        Message
                      </Text>
                    </TouchableOpacity>
                  ) : null;

                  const trashBtn = showTrash ? (
                    <TouchableOpacity
                      key="trash"
                      style={[
                        styles.actionItem,
                        styles.trashBtn,
                        isDark && { backgroundColor: "#450A0A" },
                      ]}
                      onPress={() => openDeleteModal(item.user_id, item.name)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={ms(18)}
                        color="#DC2626"
                      />
                      <Text
                        style={[styles.actionItemText, { color: "#DC2626" }]}
                        numberOfLines={1}
                      >
                        Remove
                      </Text>
                    </TouchableOpacity>
                  ) : null;

                  const exitBtn = showExit ? (
                    <TouchableOpacity
                      key="exit"
                      style={[
                        styles.actionItem,
                        styles.exitBtn,
                        isDark && { backgroundColor: "#431407" },
                      ]}
                      onPress={() => {
                        setLeaveConfirmText("");
                        setLeaveModalVisible(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name="exit-outline"
                        size={ms(18)}
                        color="#EA580C"
                      />
                      <Text
                        style={[styles.actionItemText, { color: "#EA580C" }]}
                        numberOfLines={1}
                      >
                        Leave Team
                      </Text>
                    </TouchableOpacity>
                  ) : null;

                  return (
                    <View
                      key={item.user_id}
                      style={[
                        styles.row,
                        isDark && {
                          backgroundColor: "#1E293B",
                          borderColor: "#334155",
                        },
                        isMe && styles.rowMe,
                        isMe && isDark && { borderColor: "#6366F1" },
                      ]}
                    >
                      <View style={styles.rowTop}>
                        <TouchableOpacity
                          style={styles.rowBody}
                          activeOpacity={0.7}
                          onPress={openMemberHistory}
                        >
                          <TouchableOpacity
                            activeOpacity={0.8}
                            disabled={!hasStory}
                            onPress={() => {
                              setViewerStart(gIdx!);
                              setViewerOpen(true);
                            }}
                            style={{ marginRight: 8 }}
                          >
                            <View
                              style={{
                                padding: 1.5,
                                borderRadius: 40,
                                borderWidth: 2.5,
                                borderColor: ringColor,
                              }}
                            >
                              <Avatar
                                uri={item.avatar_url}
                                cacheKey={item.avatar_key}
                                letter={
                                  item.name?.charAt(0)?.toUpperCase() || "?"
                                }
                                size={46}
                                bg={colorForUser(item.user_id)}
                                fontSize={20}
                              />
                            </View>
                          </TouchableOpacity>

                          <View style={styles.rowText}>
                            <View style={styles.nameRow}>
                              <Text
                                style={[
                                  styles.memberName,
                                  isDark && { color: "#F8FAFC" },
                                ]}
                                numberOfLines={1}
                              >
                                {item.name}
                              </Text>
                              {isAdmin && (
                                <View
                                  style={[
                                    styles.adminLabel,
                                    isDark && { backgroundColor: "#422006" },
                                  ]}
                                >
                                  <MaterialCommunityIcons
                                    name="crown"
                                    size={ms(13)}
                                    color={isDark ? "#FCD34D" : "#D97706"}
                                  />
                                  <Text
                                    style={[
                                      styles.adminLabelText,
                                      isDark && { color: "#FCD34D" },
                                    ]}
                                  >
                                    Admin
                                  </Text>
                                </View>
                              )}
                              {isMe && (
                                <View
                                  style={[
                                    styles.youLabel,
                                    isDark && { backgroundColor: "#064E3B" },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.youLabelText,
                                      isDark && { color: "#6EE7B7" },
                                    ]}
                                  >
                                    You
                                  </Text>
                                </View>
                              )}
                            </View>

                            {!!memberEmail && (
                              <Text
                                style={{
                                  fontSize: ms(12),
                                  color: isDark ? "#94A3B8" : "#64748B",
                                  marginTop: 2,
                                }}
                                numberOfLines={1}
                              >
                                {memberEmail}
                              </Text>
                            )}

                            <View style={styles.stepsWrap}>
                              {badge && (
                                <View
                                  style={[
                                    styles.userRankBadge,
                                    {
                                      backgroundColor: badge.bg,
                                      borderColor: badge.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.userRankText,
                                      { color: badge.color },
                                    ]}
                                  >
                                    {badge.text}
                                  </Text>
                                </View>
                              )}
                              <View style={styles.stepsInline}>
                                {/* ✅ Changed from steps_today to steps */}
                                <Text
                                  style={[
                                    styles.stepsNumber,
                                    isDark && { color: "#F8FAFC" },
                                  ]}
                                >
                                  {(item.steps ?? 0).toLocaleString()}
                                </Text>
                                <Text
                                  style={[
                                    styles.stepsLabel,
                                    isDark && { color: "#94A3B8" },
                                  ]}
                                >
                                  {" "}
                                  steps
                                </Text>
                              </View>
                            </View>

                            <View style={styles.statusRow}>
                              <Text
                                style={[
                                  styles.memberStatus,
                                  isDark && { color: "#94A3B8" },
                                ]}
                              >
                                {signedIn ? "🟢 Signed In" : "⚪ Signed Out"}
                              </Text>
                              <Text
                                style={[
                                  styles.memberStatus,
                                  isDark && { color: "#94A3B8" },
                                ]}
                              >
                                {online ? "🟢 Online" : "⚪ Offline"}
                              </Text>
                            </View>

                            {viewMode === "monthly" && (
                              <View
                                style={{
                                  alignSelf: "flex-start",
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 4,
                                  backgroundColor: isDark
                                    ? "#422006"
                                    : "#FEF3C7",
                                  borderRadius: 8,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                }}
                              >
                                <Text style={{ fontSize: ms(11) }}>🥇</Text>
                                <Text
                                  style={{
                                    fontSize: ms(11),
                                    fontWeight: "800",
                                    color: isDark ? "#FDE68A" : "#92400E",
                                  }}
                                >
                                  {item.first_places ?? 0} 1st-place{" "}
                                  {(item.first_places ?? 0) === 1
                                    ? "day"
                                    : "days"}
                                </Text>
                              </View>
                            )}
                          </View>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={openMemberHistory}
                          activeOpacity={0.6}
                          hitSlop={8}
                        >
                          <Ionicons
                            name="chevron-forward"
                            size={ms(22)}
                            color={isDark ? "#475569" : "#94A3B8"}
                          />
                        </TouchableOpacity>
                      </View>

                      {hasActions && (
                        <View
                          style={[
                            styles.actionsRow,
                            isDark && { borderTopColor: "#334155" },
                          ]}
                        >
                          {crownBtn}
                          {chatBtn}
                          {trashBtn}
                          {exitBtn}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </>
          )}

          {activeTeam.is_admin && (
            <TouchableOpacity
              style={[
                styles.deleteTeamBtn,
                isDark && {
                  backgroundColor: "#450A0A",
                  borderColor: "#7F1D1D",
                },
              ]}
              onPress={() => {
                setDeleteTeamConfirmText("");
                setDeleteTeamModalVisible(true);
              }}
            >
              <MaterialCommunityIcons
                name="delete-forever-outline"
                size={ms(20)}
                color="#DC2626"
                style={{ marginRight: 8 }}
              />
              <Text
                style={[
                  styles.deleteTeamBtnText,
                  isDark && { color: "#FCA5A5" },
                ]}
              >
                Delete Team
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {/* --- ALL MODALS --- */}
      <Modal visible={deleteTeamModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              isDark && { backgroundColor: "#1E293B" },
            ]}
          >
            <View style={styles.modalHeader}>
              <MaterialCommunityIcons
                name="delete-forever"
                size={36}
                color="#DC2626"
              />
              <Text style={[styles.modalTitle, isDark && { color: "#F8FAFC" }]}>
                Delete Team?
              </Text>
            </View>
            <Text style={[styles.modalBody, isDark && { color: "#94A3B8" }]}>
              You are about to permanently delete{" "}
              <Text
                style={{
                  fontWeight: "700",
                  color: isDark ? "#fff" : "#0F172A",
                }}
              >
                {activeTeam?.name}
              </Text>
              .
            </Text>
            <Text style={[styles.modalSubBody, isDark && { color: "#64748B" }]}>
              All members will be removed. Their personal step history will not
              be deleted.
            </Text>
            <Text
              style={[styles.modalInstruction, isDark && { color: "#94A3B8" }]}
            >
              Please type{" "}
              <Text style={{ fontWeight: "bold", color: "#DC2626" }}>
                DELETE
              </Text>{" "}
              to confirm.
            </Text>
            <TextInput
              style={[
                styles.deleteInput,
                isDark && {
                  backgroundColor: "#0F172A",
                  borderColor: "#334155",
                  color: "#fff",
                },
              ]}
              placeholder="DELETE"
              placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
              value={deleteTeamConfirmText}
              onChangeText={setDeleteTeamConfirmText}
              autoCapitalize="characters"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalBtnCancel,
                  isDark && { backgroundColor: "#334155" },
                ]}
                onPress={() => setDeleteTeamModalVisible(false)}
              >
                <Text
                  style={[
                    styles.modalBtnCancelText,
                    isDark && { color: "#E2E8F0" },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalBtnDelete,
                  deleteTeamConfirmText !== "DELETE" && {
                    backgroundColor: isDark ? "#450A0A" : "#FCA5A5",
                  },
                ]}
                disabled={deleteTeamConfirmText !== "DELETE" || isDeletingTeam}
                onPress={executeDeleteTeam}
              >
                {isDeletingTeam ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnDeleteText}>Delete Team</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={leaveModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              isDark && { backgroundColor: "#1E293B" },
            ]}
          >
            <View style={styles.modalHeader}>
              <Ionicons name="exit-outline" size={36} color="#EA580C" />
              <Text style={[styles.modalTitle, isDark && { color: "#F8FAFC" }]}>
                Leave Team?
              </Text>
            </View>
            <Text style={[styles.modalBody, isDark && { color: "#94A3B8" }]}>
              You are about to leave{" "}
              <Text
                style={{
                  fontWeight: "700",
                  color: isDark ? "#fff" : "#0F172A",
                }}
              >
                {activeTeam?.name}
              </Text>
              .
            </Text>
            <Text style={[styles.modalSubBody, isDark && { color: "#64748B" }]}>
              You will lose access to the leaderboard and team chat. You can
              rejoin later with the join code.
            </Text>
            <Text
              style={[styles.modalInstruction, isDark && { color: "#94A3B8" }]}
            >
              Type{" "}
              <Text style={{ fontWeight: "bold", color: "#EA580C" }}>EXIT</Text>{" "}
              to confirm.
            </Text>
            <TextInput
              style={[
                styles.deleteInput,
                isDark && {
                  backgroundColor: "#0F172A",
                  borderColor: "#334155",
                  color: "#fff",
                },
              ]}
              placeholder="EXIT"
              placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
              value={leaveConfirmText}
              onChangeText={setLeaveConfirmText}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalBtnCancel,
                  isDark && { backgroundColor: "#334155" },
                ]}
                onPress={() => setLeaveModalVisible(false)}
                disabled={isLeaving}
              >
                <Text
                  style={[
                    styles.modalBtnCancelText,
                    isDark && { color: "#E2E8F0" },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalBtnDelete,
                  leaveConfirmText !== "EXIT" && {
                    backgroundColor: isDark ? "#431407" : "#FDBA74",
                  },
                ]}
                disabled={leaveConfirmText !== "EXIT" || isLeaving}
                onPress={executeLeaveTeam}
              >
                {isLeaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnDeleteText}>Leave</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={deleteModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              isDark && { backgroundColor: "#1E293B" },
            ]}
          >
            <View style={styles.modalHeader}>
              <MaterialCommunityIcons
                name="alert-circle"
                size={36}
                color="#DC2626"
              />
              <Text style={[styles.modalTitle, isDark && { color: "#F8FAFC" }]}>
                Remove Member?
              </Text>
            </View>
            <Text style={[styles.modalBody, isDark && { color: "#94A3B8" }]}>
              Remove{" "}
              <Text
                style={{
                  fontWeight: "700",
                  color: isDark ? "#fff" : "#0F172A",
                }}
              >
                {memberToDelete?.name}
              </Text>
              ?
            </Text>
            <Text style={[styles.modalSubBody, isDark && { color: "#64748B" }]}>
              Their fitness history will not be deleted.
            </Text>
            <Text
              style={[styles.modalInstruction, isDark && { color: "#94A3B8" }]}
            >
              Type{" "}
              <Text style={{ fontWeight: "bold", color: "#DC2626" }}>
                DELETE
              </Text>{" "}
              to confirm.
            </Text>
            <TextInput
              style={[
                styles.deleteInput,
                isDark && {
                  backgroundColor: "#0F172A",
                  borderColor: "#334155",
                  color: "#fff",
                },
              ]}
              placeholder="DELETE"
              placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalBtnCancel,
                  isDark && { backgroundColor: "#334155" },
                ]}
                onPress={() => setDeleteModalVisible(false)}
              >
                <Text
                  style={[
                    styles.modalBtnCancelText,
                    isDark && { color: "#E2E8F0" },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalBtnDelete,
                  deleteConfirmText !== "DELETE" && {
                    backgroundColor: isDark ? "#450A0A" : "#FCA5A5",
                  },
                ]}
                disabled={deleteConfirmText !== "DELETE" || isDeleting}
                onPress={executeDeleteMember}
              >
                {isDeleting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnDeleteText}>Remove</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={renameModalVisible} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalContent,
              isDark && { backgroundColor: "#1E293B" },
            ]}
          >
            <View style={styles.modalHeader}>
              <MaterialCommunityIcons
                name="pencil"
                size={36}
                color={isDark ? "#38BDF8" : "#0284C7"}
              />
              <Text style={[styles.modalTitle, isDark && { color: "#F8FAFC" }]}>
                Rename Team
              </Text>
            </View>
            <Text style={[styles.modalBody, isDark && { color: "#94A3B8" }]}>
              Give your team a new name.
            </Text>
            <TextInput
              style={[
                styles.renameInput,
                isDark && {
                  backgroundColor: "#0F172A",
                  borderColor: "#334155",
                  color: "#fff",
                },
              ]}
              placeholder="Team name"
              placeholderTextColor={isDark ? "#475569" : "#94A3B8"}
              value={renameValue}
              onChangeText={setRenameValue}
              maxLength={150}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[
                  styles.modalBtnCancel,
                  isDark && { backgroundColor: "#334155" },
                ]}
                onPress={() => setRenameModalVisible(false)}
                disabled={isRenaming}
              >
                <Text
                  style={[
                    styles.modalBtnCancelText,
                    isDark && { color: "#E2E8F0" },
                  ]}
                >
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalBtnSave,
                  (isRenaming || !renameValue.trim()) && {
                    backgroundColor: isDark ? "#0369A1" : "#7DD3FC",
                  },
                ]}
                onPress={executeRenameTeam}
                disabled={isRenaming || !renameValue.trim()}
              >
                {isRenaming ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.modalBtnSaveText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <StoryViewer
        visible={viewerOpen}
        groups={storyGroups}
        startGroup={viewerStart}
        onClose={() => setViewerOpen(false)}
        onChanged={loadStories}
      />
    </ScrollView>
  );
}

function createStyles(r: {
  s: (n: number) => number;
  vs: (n: number) => number;
  ms: (n: number, f?: number) => number;
}) {
  const { s, vs, ms } = r;
  const BTN = Math.max(30, s(30));

  return StyleSheet.create({
    winnerCard: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#FEF3C7",
      borderWidth: 1,
      borderColor: "#FCD34D",
      borderRadius: 16,
      padding: 16,
      marginBottom: 15,
    },
    /* ---------- Team header ---------- */
    teamHeader: { marginTop: 4, marginBottom: 4 },
    teamTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: s(10),
    },
    topLinksRow: {
      flexDirection: "row",
      gap: s(10),
      marginTop: 8,
    },
    topLink: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: s(6),
      paddingVertical: vs(10),
      borderRadius: s(20),
    },
    topLinkText: { color: "#fff", fontWeight: "700", fontSize: ms(14) },
    teamNameWrap: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      minWidth: 0,
    },
    teamActions: { flexDirection: "row", gap: s(10), marginTop: vs(12) },
    actionBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: s(6),
      paddingVertical: vs(10),
      borderRadius: s(12),
    },
    actionBtnText: { color: "#fff", fontWeight: "700", fontSize: ms(14) },
    codePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: s(6),
      paddingHorizontal: s(10),
      paddingVertical: vs(5),
      borderRadius: s(10),
      backgroundColor: "#FEF3C7",
      borderWidth: 1,
      borderColor: "#FCD34D",
    },
    codePillDark: { backgroundColor: "#422006", borderColor: "#B45309" },
    codeText: {
      fontSize: ms(12),
      fontWeight: "800",
      letterSpacing: 1,
      color: "#92400E",
    },
    chatsLink: {
      flexDirection: "row",
      alignSelf: "flex-start",
      alignItems: "center",
      backgroundColor: "#10B981",
      paddingHorizontal: s(14),
      paddingVertical: vs(8),
      borderRadius: s(20),
      marginTop: 8,
    },
    editNameBtn: { marginLeft: s(8), padding: 4 },

    /* ---------- Leaderboard row ---------- */
    row: {
      backgroundColor: "#fff",
      borderRadius: s(16),
      paddingVertical: vs(10),
      paddingLeft: s(10),
      paddingRight: s(8),
      marginBottom: vs(10),
      borderWidth: 1,
      borderColor: "#E2E8F0",
    },
    rowMe: { borderColor: "#4F46E5", borderWidth: 2 },
    rowTop: { flexDirection: "row", alignItems: "center" },
    rowBody: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      minWidth: 0,
    },
    avatar: {
      width: s(46),
      height: s(46),
      borderRadius: s(23),
      backgroundColor: "#4F46E5",
      justifyContent: "center",
      alignItems: "center",
      marginRight: s(12),
    },
    avatarText: { color: "#FFFFFF", fontSize: ms(20), fontWeight: "700" },
    rowText: { flex: 1, minWidth: 0, gap: 4 },
    nameRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: s(6),
    },
    memberName: {
      fontSize: ms(16),
      fontWeight: "700",
      color: "#0F172A",
      flexShrink: 1,
    },
    memberStatus: { fontSize: ms(12), color: "#64748B" },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: s(10),
      flexWrap: "wrap",
    },
    stepsWrap: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: s(6),
    },
    stepsInline: { flexDirection: "row", alignItems: "baseline" },
    stepsNumber: { fontSize: ms(18), fontWeight: "800", color: "#0F172A" },
    stepsLabel: { fontSize: ms(14), color: "#64748B" },

    userRankBadge: {
      paddingHorizontal: s(8),
      paddingVertical: 3,
      borderRadius: 7,
      borderWidth: 1,
    },
    userRankText: { fontSize: ms(11), fontWeight: "800", color: "#3730A3" },
    adminLabel: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#FEF3C7",
      paddingHorizontal: s(6),
      paddingVertical: 2,
      borderRadius: 6,
      gap: 3,
    },
    adminLabelText: { fontSize: ms(10), fontWeight: "800", color: "#92400E" },
    youLabel: {
      backgroundColor: "#DCFCE7",
      paddingHorizontal: s(7),
      paddingVertical: 2,
      borderRadius: 6,
    },
    youLabelText: { fontSize: ms(10), fontWeight: "800", color: "#15803D" },

    /* ---------- Row actions ---------- */
    sideActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: s(8),
      marginRight: s(6),
    },
    actionColumn: {
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: vs(8),
    },
    actionsRow: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: s(8),
      marginTop: vs(10),
      paddingTop: vs(10),
      borderTopWidth: 1,
      borderTopColor: "#E2E8F0",
    },
    actionItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: s(6),
      paddingVertical: vs(9),
      paddingHorizontal: s(6),
      borderRadius: 10,
    },
    actionItemText: { fontSize: ms(12), fontWeight: "700", flexShrink: 1 },
    dmBtn: { backgroundColor: "#D1FAE5" },
    exitBtn: { backgroundColor: "#FFEDD5" },
    trashBtn: { backgroundColor: "#FEE2E2" },
    makeAdminBtn: { backgroundColor: "#E0F2FE" },

    /* ---------- Team pills / stats ---------- */
    teamPillRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
      marginTop: 6,
    },
    teamStatusPill: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#F1F5F9",
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "#E2E8F0",
      gap: 5,
    },
    teamStatusDot: { width: 6, height: 6, borderRadius: 3 },
    teamStatusPillText: {
      fontSize: ms(11),
      fontWeight: "700",
      letterSpacing: 0.2,
    },
    teamStatsCard: {
      backgroundColor: "#fff",
      borderRadius: s(14),
      borderWidth: 1,
      borderColor: "#E2E8F0",
      paddingVertical: vs(10),
      paddingHorizontal: 6,
      marginBottom: 10,
      gap: 10,
    },
    teamStatsRowInner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    teamStatItem: { flex: 1, alignItems: "center", gap: 2 },
    teamStatValue: { fontSize: ms(15), fontWeight: "800", color: "#0F172A" },
    teamStatLabel: { fontSize: ms(10), fontWeight: "600", color: "#64748B" },
    teamStatDivider: { width: 1, height: 28, backgroundColor: "#E2E8F0" },

    /* ---------- Screen / generic ---------- */
    container: {
      flex: 1,
      paddingHorizontal: s(20),
      backgroundColor: "#F8FAFC",
    },
    title: {
      fontSize: ms(18),
      fontWeight: "800",
      color: "#0F172A",
      flexShrink: 1,
    },
    subtitle: {
      fontSize: ms(16),
      fontWeight: "700",
      color: "#64748B",
      marginVertical: 15,
    },
    switcherContainer: { marginBottom: 10, marginTop: 5 },
    switcherScroll: { gap: 10, paddingVertical: 10 },
    teamPill: {
      paddingHorizontal: s(16),
      paddingVertical: vs(8),
      borderRadius: 20,
      backgroundColor: "#E2E8F0",
    },
    teamPillActive: { backgroundColor: "#4F46E5" },
    teamPillText: { fontSize: ms(14), fontWeight: "600", color: "#475569" },
    teamPillTextActive: { color: "#fff" },
    addTeamPill: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: s(16),
      paddingVertical: vs(8),
      borderRadius: 20,
      backgroundColor: "#EEF2FF",
      borderWidth: 1,
      borderColor: "#C7D2FE",
    },
    addTeamPillActive: { backgroundColor: "#4F46E5", borderColor: "#4F46E5" },
    addTeamPillText: {
      fontSize: ms(14),
      fontWeight: "600",
      color: "#4F46E5",
      marginLeft: 4,
    },
    card: {
      backgroundColor: "#fff",
      padding: s(20),
      borderRadius: 16,
      marginBottom: 20,
      borderWidth: 1,
      borderColor: "#E2E8F0",
    },
    cardTitle: {
      fontSize: ms(18),
      fontWeight: "700",
      marginBottom: 10,
      color: "#0F172A",
    },
    input: {
      backgroundColor: "#F8FAFC",
      borderWidth: 1,
      borderColor: "#CBD5E1",
      borderRadius: 10,
      padding: 12,
      marginBottom: 12,
    },
    btnPrimary: {
      backgroundColor: "#16A34A",
      padding: 14,
      borderRadius: 10,
      alignItems: "center",
    },
    btnSecondary: {
      backgroundColor: "#0284C7",
      padding: 14,
      borderRadius: 10,
      alignItems: "center",
    },
    btnText: { color: "#fff", fontWeight: "bold", fontSize: ms(16) },
    btnTextCompact: { color: "#fff", fontWeight: "bold", fontSize: ms(14) },
    limitCard: {
      backgroundColor: "#FEF2F2",
      padding: 24,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: "#FECACA",
      marginBottom: 20,
    },
    limitTitle: {
      fontSize: ms(18),
      fontWeight: "800",
      color: "#991B1B",
      textAlign: "center",
      marginBottom: 8,
    },
    limitText: {
      fontSize: ms(14),
      color: "#7F1D1D",
      textAlign: "center",
      lineHeight: ms(20),
    },
    deleteTeamBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#FEE2E2",
      borderWidth: 1,
      borderColor: "#FCA5A5",
      paddingVertical: 14,
      borderRadius: 12,
      marginTop: 8,
      marginBottom: 4,
    },
    deleteTeamBtnText: {
      color: "#DC2626",
      fontWeight: "800",
      fontSize: ms(15),
    },

    /* ---------- Modals ---------- */
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(15, 23, 42, 0.6)",
      justifyContent: "center",
      alignItems: "center",
      padding: 20,
    },
    modalContent: {
      width: "100%",
      maxWidth: 400,
      backgroundColor: "#FFFFFF",
      borderRadius: 20,
      padding: s(24),
      elevation: 10,
    },
    modalHeader: { alignItems: "center", marginBottom: 16 },
    modalTitle: {
      fontSize: ms(22),
      fontWeight: "800",
      color: "#0F172A",
      marginTop: 8,
    },
    modalBody: {
      fontSize: ms(15),
      color: "#475569",
      textAlign: "center",
      lineHeight: ms(22),
      marginBottom: 4,
    },
    modalSubBody: {
      fontSize: ms(13),
      color: "#64748B",
      textAlign: "center",
      marginBottom: 20,
    },
    modalInstruction: {
      fontSize: ms(14),
      color: "#475569",
      textAlign: "center",
      marginBottom: 12,
    },
    modalActions: { flexDirection: "row", gap: 12 },
    modalBtnCancel: {
      flex: 1,
      padding: 14,
      borderRadius: 12,
      backgroundColor: "#F1F5F9",
      alignItems: "center",
    },
    modalBtnCancelText: {
      color: "#64748B",
      fontWeight: "700",
      fontSize: ms(15),
    },
    deleteInput: {
      backgroundColor: "#F8FAFC",
      borderWidth: 1,
      borderColor: "#E2E8F0",
      borderRadius: 10,
      padding: 15,
      fontSize: ms(18),
      textAlign: "center",
      fontWeight: "700",
      letterSpacing: 2,
      color: "#0F172A",
      marginBottom: 24,
    },
    modalBtnDelete: {
      flex: 1,
      padding: 14,
      borderRadius: 12,
      backgroundColor: "#DC2626",
      alignItems: "center",
    },
    modalBtnDeleteText: {
      color: "#FFFFFF",
      fontWeight: "700",
      fontSize: ms(15),
    },
    renameInput: {
      backgroundColor: "#F8FAFC",
      borderWidth: 1,
      borderColor: "#E2E8F0",
      borderRadius: 10,
      padding: 15,
      fontSize: ms(16),
      color: "#0F172A",
      marginBottom: 20,
    },
    modalBtnSave: {
      flex: 1,
      padding: 14,
      borderRadius: 12,
      backgroundColor: "#0284C7",
      alignItems: "center",
    },
    modalBtnSaveText: { color: "#FFFFFF", fontWeight: "700", fontSize: ms(15) },

    /* ---------- Your Teams list ---------- */
    teamListItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: "#fff",
      borderRadius: 12,
      borderWidth: 1,
      borderColor: "#E2E8F0",
      paddingVertical: vs(12),
      paddingHorizontal: s(14),
      marginBottom: 8,
    },
    teamListLeft: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
      gap: s(12),
    },
    teamListBadge: {
      width: s(32),
      height: s(32),
      borderRadius: s(16),
      alignItems: "center",
      justifyContent: "center",
    },
    teamListName: { fontSize: ms(15), fontWeight: "700", color: "#0F172A" },
    teamListRole: { fontSize: ms(12), color: "#64748B", marginTop: 2 },

    /* ---------- Create / Join cards ---------- */
    twoColumnRow: { flexDirection: "row", gap: 10, marginBottom: 20 },
    halfCard: {
      flex: 1,
      backgroundColor: "#fff",
      borderRadius: 14,
      borderWidth: 1,
      borderColor: "#E2E8F0",
      padding: s(12),
    },
    halfCardTitle: {
      fontSize: ms(14),
      fontWeight: "800",
      color: "#0F172A",
      marginBottom: 8,
    },
    compactInput: {
      backgroundColor: "#F8FAFC",
      borderWidth: 1,
      borderColor: "#CBD5E1",
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      fontSize: ms(13),
      color: "#0F172A",
      marginBottom: 8,
    },
    btnPrimaryCompact: {
      backgroundColor: "#16A34A",
      paddingVertical: 10,
      borderRadius: 8,
      alignItems: "center",
    },
    btnSecondaryCompact: {
      backgroundColor: "#0284C7",
      paddingVertical: 10,
      borderRadius: 8,
      alignItems: "center",
    },
  });
}
