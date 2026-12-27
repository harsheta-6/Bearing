import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";
import { useState } from "react";
import { colors } from "./tokens";

export function Action({ label, run, disabled = false, selected, expanded, role = "button", icon }: {
  label: string; run: () => void; disabled?: boolean; selected?: boolean; expanded?: boolean;
  role?: "button" | "link" | "tab"; icon?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole={role} accessibilityLabel={label} accessibilityState={{ disabled, selected, expanded }} disabled={disabled}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={run}
    style={[styles.button, icon && styles.tab, selected === false && styles.inactive, disabled && styles.disabled, focused && styles.focused]}>
    {icon && <Text accessible={false} maxFontSizeMultiplier={1.2}
      style={[styles.buttonText, styles.tabIcon, selected === false && styles.inactiveText]}>{icon}</Text>}
    <Text numberOfLines={icon ? 1 : undefined} maxFontSizeMultiplier={icon ? 1.2 : undefined}
      style={[styles.buttonText, icon && styles.tabLabel, selected === false && styles.inactiveText]}>{label}</Text>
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

export function IconAction({ label, icon, run, disabled, expanded }: {
  label: string; icon: "edit" | "history"; run: () => void; disabled: boolean; expanded?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, expanded }}
    disabled={disabled} onPress={run} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={[styles.iconTarget, disabled && styles.disabled, focused && styles.focused]}>
    <View accessible={false} style={styles.iconFrame}>
      {icon === "edit" ? <View style={styles.pencil}><View style={styles.pencilTip} /></View>
        : <View style={styles.clock}><View style={styles.clockHands} /></View>}
    </View>
  </Pressable>;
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
  tab: { flex: 1, minWidth: 48, alignItems: "center", paddingHorizontal: 0, paddingVertical: 2 },
  tabIcon: { fontFamily: undefined, fontSize: 20, lineHeight: 22 },
  tabLabel: { fontSize: 13 },
  inactiveText: { color: colors.ink },
  focused: { outlineColor: colors.ink, outlineWidth: 3, outlineOffset: 3, outlineStyle: "solid" },
  iconTarget: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  iconFrame: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  pencil: { width: 20, height: 7, borderWidth: 2, borderColor: colors.ink, borderRadius: 2, transform: [{ rotate: "-45deg" }] },
  pencilTip: { width: 4, height: 4, borderLeftWidth: 2, borderColor: colors.ink },
  clock: { width: 20, height: 20, borderWidth: 2, borderRadius: 10, borderColor: colors.ink, alignItems: "center", justifyContent: "center" },
  clockHands: { width: 5, height: 6, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: colors.ink, marginLeft: 4, marginBottom: 4 },
});
