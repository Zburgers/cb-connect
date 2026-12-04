import React from "react";
import { StyleSheet, View, type ColorValue } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

/** Two overlapping rings, the CB Connect mark, used for the Us tab. */
export function UsIcon({ color, size = 22 }: { color: ColorValue; size?: number }): React.JSX.Element {
  const ring = Math.round(size * 0.66);
  return <View style={{ width: size + 2, height: size, alignItems: "center", justifyContent: "center" }}>
    <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderColor: color, left: 1 }]} />
    <View style={[styles.ring, { width: ring, height: ring, borderRadius: ring / 2, borderColor: color, right: 1 }]} />
  </View>;
}

/** Heart with a small plus: "check in" for the person tracking. */
export function CheckInIcon({ color, size = 25 }: { color: ColorValue; size?: number }): React.JSX.Element {
  return <View style={{ width: size + 4, height: size + 2 }}>
    <Ionicons name="heart-outline" size={size} color={color} />
    <View style={[styles.plus, { backgroundColor: color }]}><Ionicons name="add" size={11} color="#FFFFFF" /></View>
  </View>;
}

const styles = StyleSheet.create({
  ring: { position: "absolute", borderWidth: 1.7 },
  plus: { position: "absolute", right: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, alignItems: "center", justifyContent: "center" },
});
