import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";
import { useState } from "react";
import { colors } from "./tokens";

export function Action({ label, run, disabled = false, selected, expanded, role = "button" }: {
  label: string; run: () => void; disabled?: boolean; selected?: boolean; expanded?: boolean;
  role?: "button" | "link" | "tab";
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole={role} accessibilityState={{ disabled, selected, expanded }} disabled={disabled}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={run}
    style={[styles.button, selected === false && styles.inactive, disabled && styles.disabled, focused && styles.focused]}>
    <Text style={[styles.buttonText, selected === false && styles.inactiveText]}>{label}</Text>
  </Pressable>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return <View style={styles.field}>
    <Text style={styles.body}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted}
      {...props} onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      style={[styles.input, props.multiline && styles.multiline, props.style, focused && styles.focused]} />
  </View>;
}

export function Heading({ children }: { children: string }) {
  return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
}

export const styles = StyleSheet.create({
  heading: { color: colors.ink, fontFamily: "Fraunces", fontSize: 28 },
  body: { color: colors.ink, fontFamily: "Figtree", fontSize: 16 },
  muted: { color: colors.muted, fontFamily: "Figtree", fontSize: 14 },
  panel: { gap: 12 },
  card: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.fog },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  field: { gap: 4 },
  input: { color: colors.ink, backgroundColor: colors.fog, borderColor: colors.muted, borderWidth: 1,
    borderRadius: 6, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  button: { minHeight: 48, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: colors.ink, borderRadius: 6, borderWidth: 1, borderColor: colors.ink },
  inactive: { backgroundColor: colors.page },
  disabled: { opacity: 0.55 },
  buttonText: { color: colors.page, fontFamily: "Figtree", fontSize: 16 },
  inactiveText: { color: colors.ink },
  focused: { outlineColor: colors.ink, outlineWidth: 3, outlineOffset: 3, outlineStyle: "solid" },
});
