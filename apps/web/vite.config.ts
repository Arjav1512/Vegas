import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const API_TARGET = process.env.VEGAS_SERVER ?? "http://127.0.0.1:8787";

// host: true binds to every interface so a phone on the same Wi-Fi can open the LAN URL Vite prints.
// /api and /ws are proxied to the game server, so one origin serves everything and invite links work on the LAN.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // Playwright writes reports and traces here; watching them would reload every open tab during a test run.
    watch: { ignored: ["**/e2e-results/**", "**/e2e-report/**"] },
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: false },
      "/ws": { target: API_TARGET, ws: true, changeOrigin: false },
    },
  },
});
