import { useFonts } from "expo-font";
import { ScrollView, StatusBar, StyleSheet, Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors } from "./tokens";
import { VaultScreen } from "./VaultScreen";

export default function App() {
  const [loaded, fontError] = useFonts({
    Fraunces: require("../assets/fonts/Fraunces-Semibold.ttf"),
    Figtree: require("../assets/fonts/Figtree-Regular.ttf"),
  });

  return <SafeAreaProvider>
    <StatusBar barStyle="dark-content" />
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.heading, loaded && styles.fraunces]}>Bearing</Text>
        <Text style={[styles.body, loaded && styles.figtree]}>
          Mobile vault preview for fictional testing.
        </Text>
        {fontError && <Text style={styles.body}>Using device fonts.</Text>}
        <VaultScreen />
      </ScrollView>
    </SafeAreaView>
  </SafeAreaProvider>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { padding: 24, gap: 16 },
  heading: { color: colors.ink, fontSize: 42 },
  body: { color: colors.muted, fontSize: 17 },
  fraunces: { fontFamily: "Fraunces" },
  figtree: { fontFamily: "Figtree" },
});
