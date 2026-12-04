import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installPrefsOnRoot } from "./lib/prefs";
import { installAudioUnlock } from "./lib/sound";
import "./styles/tokens.css";
import "./styles/base.css";
// Pre-Counter styles, replaced screen by screen on feat/counter-ui (scripts/check-colours.mjs LEGACY_FILES).
import "./styles.css";

installPrefsOnRoot();
installAudioUnlock();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
