import { useFonts } from "expo-font";
import { Platform, StatusBar, StyleSheet, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { enableAppSwitcherProtectionAsync, preventScreenCaptureAsync } from "expo-screen-capture";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors } from "./tokens";
import { VaultScreen } from "./VaultScreen";

export default function App() {
  const [loaded, fontError] = useFonts({
    Fraunces: require("../assets/fonts/Fraunces-Semibold.ttf"),
    Figtree: require("../assets/fonts/Figtree-Regular.ttf"),
  });
  const [protection, setProtection] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    let mounted = true;
    const protect = async () => {
      await preventScreenCaptureAsync("bearing-vault");
      if (Platform.OS === "ios") await enableAppSwitcherProtectionAsync(1);
    };
    const ready = protect();
    void ready.then(() => { if (mounted) setProtection("ready"); })
      .catch(() => { if (mounted) setProtection("error"); });
    return () => { mounted = false; };
  }, []);

  return <SafeAreaProvider>
    <StatusBar barStyle="dark-content" />
    <SafeAreaView style={styles.page}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={[styles.heading, loaded && styles.fraunces]}>Bearing</Text>
        <Text style={[styles.body, loaded && styles.figtree]}>
          For fictional testing · Education and record keeping
        </Text>
        {fontError && <Text style={styles.body}>Using device fonts.</Text>}
      </View>
      {protection === "ready" ? <VaultScreen /> : <Text accessibilityLiveRegion="polite" style={styles.status}>
        {protection === "error" ? "Screen privacy protection is unavailable. Restart Bearing to retry." : "Preparing the private workspace…"}
      </Text>}
    </SafeAreaView>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: 20, paddingVertical: 12, gap: 4 },
  heading: { color: colors.ink, fontSize: 36 },
  body: { color: colors.muted, fontSize: 14 },
  status: { margin: 20, color: colors.ink, fontSize: 16 },
  fraunces: { fontFamily: "Fraunces" },
  figtree: { fontFamily: "Figtree" },
});
