import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const API_TARGET = process.env.VEGAS_SERVER ?? "http://127.0.0.1:8787";

/**
 * Dev only: /dev/gallery serves the Counter component gallery (dev-gallery.html) and /dev/screen/<Screen> the screen
 * fixtures (dev-screens.html). Neither is a build input, so they never ship; `vite build` only bundles index.html.
 */
function devGallery(): Plugin {
  return {
    name: "vegas-dev-gallery",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === "/dev/gallery" || req.url?.startsWith("/dev/gallery?") || req.url === "/dev/gallery/") req.url = "/dev-gallery.html";
        // Screen fixtures keep their path (the harness reads it), served from dev-screens.html.
        else if (req.url?.startsWith("/dev/screen")) req.url = "/dev-screens.html";
        next();
      });
    },
  };
}

// host: true binds to every interface so a phone on the same Wi-Fi can open the LAN URL Vite prints.
// /api and /ws are proxied to the game server, so one origin serves everything and invite links work on the LAN.
export default defineConfig({
  plugins: [react(), devGallery()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // Playwright writes reports and traces here; watching them would reload every open tab during a test run.
    watch: { ignored: ["**/e2e-results/**", "**/e2e-report/**", "**/e2e-dist/**"] },
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: false },
      "/ws": { target: API_TARGET, ws: true, changeOrigin: false },
    },
  },
  // `vite preview` serves a production build; the Playwright production-build tests use it with the same proxy.
  preview: {
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: false },
      "/ws": { target: API_TARGET, ws: true, changeOrigin: false },
    },
  },
});
