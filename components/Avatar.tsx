import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

type Props = {
  uri?: string | null;
  cacheKey?: string | null;
  letter: string;
  size: number;
  bg: string;
  fontSize?: number;
  borderWidth?: number;
  borderColor?: string;
  onImageError?: () => void;
};

export default function Avatar({
  uri,
  cacheKey,
  letter,
  size,
  bg,
  fontSize,
  borderWidth = 0,
  borderColor,
  onImageError,
}: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderWidth,
        borderColor,
      }}
    >
      <Text
        style={{
          color: "#fff",
          fontSize: fontSize ?? size * 0.45,
          fontWeight: "700",
        }}
      >
        {letter}
      </Text>
      {!!uri && !failed && (
        <Image
          source={{ uri, cacheKey: cacheKey ?? undefined }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
          onError={() => {
            setFailed(true);
            onImageError?.();
          }}
        />
      )}
    </View>
  );
}
