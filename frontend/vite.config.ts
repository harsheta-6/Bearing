import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const localPath = (file: string) => decodeURIComponent(new URL(file, import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i, "");

export default defineConfig({
  tsconfig: localPath("./tsconfig.json"),
  resolve: {
    dedupe: ["react", "react-dom", "uuid"],
    alias: {
      "react-native": localPath("./node_modules/react-native-web/dist/index.js"),
      "bearing-core": localPath("../packages/bearing-core/src/index.ts"),
      "./workspacePlatform": "/src/workspacePlatform.ts",
    },
  },
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
  build: {
    outDir: "dist",
  },
});
