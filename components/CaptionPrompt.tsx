import { useCallback, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

type Ask = (info: {
  kind: "image" | "video";
  sizeMB?: string;
}) => Promise<string | null>;

const QUICK_CAPTIONS = [
  "🔥 On fire!",
  "💪 Crushing it",
  "✨ New day, new goals",
  "🏃‍♂️ Keep moving",
  "😊 Feeling great",
  "🎯 Focused",
  "🌅 Morning vibes",
  "💯 Progress",
  "🙌 Let's go",
  "🧘‍♀️ Peace",
];

/** ask() resolves with the caption ("" = none) or null if the user cancels. */
export function useCaptionPrompt(): { ask: Ask; node: React.ReactNode } {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [info, setInfo] = useState<{ kind: string; sizeMB?: string }>({
    kind: "image",
  });
  const resolver = useRef<((v: string | null) => void) | null>(null);
  const inputRef = useRef<TextInput>(null);
  const selectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });

  const ask: Ask = useCallback((i) => {
    setInfo(i);
    setText("");
    setOpen(true);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (v: string | null) => {
    setOpen(false);
    resolver.current?.(v);
    resolver.current = null;
  };

  const insertQuickCaption = (caption: string) => {
    const { start, end } = selectionRef.current;
    const before = text.slice(0, start);
    const after = text.slice(end);
    // Add a space if the inserted text would otherwise glue onto existing words.
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const insert = (needsLeadingSpace ? " " : "") + caption;
    const next = (before + insert + after).slice(0, 200);
    setText(next);

    // Move the cursor to the end of the inserted text.
    const cursor = Math.min(before.length + insert.length, 200);
    selectionRef.current = { start: cursor, end: cursor };
    // Restore focus + selection on the next frame so the TextInput keeps focus.
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setNativeProps?.({
        selection: { start: cursor, end: cursor },
      });
    });
  };

  const node = (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => finish(null)}
    >
      <KeyboardAvoidingView
        style={s.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={s.box}>
          <Text style={s.title}>Add a caption</Text>
          <Text style={s.sub}>
            {info.kind === "video" && info.sizeMB
              ? `Video · ${info.sizeMB} MB. `
              : ""}
            Text, emoji or both. Optional.
          </Text>

          {/* Quick-insert chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.chipsRow}
            style={s.chipsScroll}
          >
            {QUICK_CAPTIONS.map((c) => (
              <TouchableOpacity
                key={c}
                style={s.chip}
                onPress={() => insertQuickCaption(c)}
                activeOpacity={0.7}
              >
                <Text style={s.chipText}>{c}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TextInput
            ref={inputRef}
            style={s.input}
            value={text}
            onChangeText={setText}
            onSelectionChange={(e) => {
              selectionRef.current = e.nativeEvent.selection;
            }}
            placeholder="Write a caption… 😊"
            placeholderTextColor="#94A3B8"
            maxLength={200}
            multiline
            autoFocus
          />
          <Text style={s.count}>{text.length}/200</Text>
          <View style={s.row}>
            <TouchableOpacity
              style={[s.btn, s.cancel]}
              onPress={() => finish(null)}
            >
              <Text style={s.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.btn, s.ok]}
              onPress={() => finish(text.trim())}
            >
              <Text style={s.okText}>Upload story</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );

  return { ask, node };
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    padding: 24,
  },
  box: { backgroundColor: "#1E293B", borderRadius: 18, padding: 20 },
  title: { color: "#fff", fontSize: 18, fontWeight: "800" },
  sub: { color: "#94A3B8", fontSize: 13, marginTop: 4, marginBottom: 12 },
  chipsScroll: { marginBottom: 10 },
  chipsRow: { gap: 8, paddingRight: 4 },
  chip: {
    backgroundColor: "#334155",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#475569",
  },
  chipText: { color: "#E2E8F0", fontSize: 13, fontWeight: "600" },
  input: {
    color: "#fff",
    fontSize: 16,
    minHeight: 70,
    maxHeight: 140,
    backgroundColor: "#0F172A",
    borderRadius: 12,
    padding: 12,
    textAlignVertical: "top",
  },
  count: { color: "#64748B", fontSize: 11, textAlign: "right", marginTop: 4 },
  row: { flexDirection: "row", gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center" },
  cancel: { backgroundColor: "#334155" },
  cancelText: { color: "#E2E8F0", fontWeight: "700" },
  ok: { backgroundColor: "#4F46E5" },
  okText: { color: "#fff", fontWeight: "800" },
});
