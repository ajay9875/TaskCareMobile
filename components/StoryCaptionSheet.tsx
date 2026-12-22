import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import {
    absoluteStreamUrl,
    fetchMusicTracks,
    MusicTrack,
} from "../utils/musicApi";

export type CaptionResult = { caption: string; trackId?: number } | null;

type Props = { visible: boolean; onDone: (result: CaptionResult) => void };

export default function StoryCaptionSheet({ visible, onDone }: Props) {
  const [caption, setCaption] = useState("");
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<MusicTrack | null>(null);

  // plays the selected song while the box is open
  const player = useAudioPlayer(
    selected ? { uri: absoluteStreamUrl(selected) } : null,
  );

  useEffect(() => {
    if (visible && selected) player.play();
    else player.pause();
  }, [player, visible, selected]);

  useEffect(() => {
    if (!visible) return;
    setCaption("");
    setSelected(null);
    setLoading(true);
    fetchMusicTracks()
      .then(setTracks)
      .catch(() => setTracks([]))
      .finally(() => setLoading(false));
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => onDone(null)}
    >
      <KeyboardAvoidingView
        style={s.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={s.sheet}>
          <TextInput
            style={s.input}
            value={caption}
            onChangeText={setCaption}
            placeholder="Add a caption"
            placeholderTextColor="#94A3B8"
            maxLength={200}
          />

          <Text style={s.title}>Add music (optional)</Text>
          {loading ? (
            <ActivityIndicator style={{ margin: 20 }} />
          ) : (
            <FlatList
              data={tracks}
              style={{ maxHeight: 240 }}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(t) => String(t.id)}
              ListEmptyComponent={<Text style={s.sub}>No songs found</Text>}
              renderItem={({ item }) => {
                const on = selected?.id === item.id;
                return (
                  <TouchableOpacity
                    style={s.row}
                    onPress={() => setSelected(on ? null : item)}
                  >
                    <Ionicons
                      name={on ? "checkmark-circle" : "musical-note"}
                      size={24}
                      color="#4F46E5"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={s.name} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={s.sub} numberOfLines={1}>
                        {item.artist}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}

          <View style={s.actions}>
            <TouchableOpacity style={s.btn} onPress={() => onDone(null)}>
              <Text style={s.name}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.btn, s.primary]}
              onPress={() =>
                onDone({ caption: caption.trim(), trackId: selected?.id })
              }
            >
              <Text style={s.primaryText}>Upload story</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 32,
  },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    padding: 12,
    color: "#0F172A",
  },
  title: { marginVertical: 12, fontWeight: "800", color: "#0F172A" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  name: { fontWeight: "700", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B" },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  btn: {
    flex: 1,
    alignItems: "center",
    padding: 13,
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
  },
  primary: { backgroundColor: "#4F46E5" },
  primaryText: { color: "#fff", fontWeight: "700" },
});
