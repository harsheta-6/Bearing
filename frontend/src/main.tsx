import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/figtree/wght.css";
import "./styles/tokens.css";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Bearing app root is missing");
}

if (import.meta.env.MODE === "trial" || new URLSearchParams(location.search).has("mobile")) {
  void import("./preview.jsx").then(({ Preview }) => createRoot(root).render(<Preview />));
} else createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
