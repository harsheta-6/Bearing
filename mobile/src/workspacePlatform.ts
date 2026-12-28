import { Alert } from "react-native";
import { randomUUID } from "expo-crypto";
import { printToFileAsync } from "expo-print";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { Run } from "./MobileWorkspace";

export { randomUUID };

export function shareSummary(html: string, run: Run, systemDialog: <T>(show: () => Promise<T>) => Promise<T>) {
  Alert.alert("Share a PDF summary?", "The exported PDF is unencrypted. Choose where to share it.",
    [{ text: "Cancel", style: "cancel" }, { text: "Generate PDF", onPress: () => run(async mayReveal => {
        if (!await Sharing.isAvailableAsync()) throw new Error("Sharing is unavailable on this device.");
        if (!mayReveal()) return;
        const { uri } = await printToFileAsync({ html });
        const file = new File(uri);
        try {
          if (mayReveal()) {
            const directory = new Directory(Paths.cache, "bearing-pdf");
            directory.create({ idempotent: true });
            file.move(new File(directory, "bearing-" + Date.now() + ".pdf"));
            await systemDialog(() => Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" }));
          }
        } finally { if (file.exists) file.delete(); }
    }) }]);
}
