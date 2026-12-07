import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { gameServerUrl, supabaseOrigin } from "./src/lib/server.ts";

/** One .env for the whole repository (see .env.example); Vite exposes only its VITE_ variables to the app. */
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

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

/**
 * With a game server URL, the built page gets a Content-Security-Policy meta tag allowing connections to that one
 * server: Vercel's header policy (vercel.json) cannot know the exact host, so it allows *.onrender.com, and the
 * browser enforces both.
 */
function gameServerCsp(server: string | null, supabase: string | null): Plugin {
  return {
    name: "vegas-game-server-csp",
    apply: "build",
    transformIndexHtml() {
      if (!server) return [];
      const ws = server.replace(/^http/, "ws");
      // Sign-in (P3) talks to the Supabase project's Auth service, and to nothing else there.
      const auth = supabase ? ` ${supabase}` : "";
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: `connect-src 'self' ${server} ${ws}${auth}` }, injectTo: "head-prepend" }];
    },
  };
}

// host: true binds to every interface so a phone on the same Wi-Fi can open the LAN URL Vite prints.
// /api and /ws are proxied to the game server, so one origin serves everything and invite links work on the LAN.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, ROOT, "VITE_");
  const server = command === "build" ? gameServerUrl(env.VITE_SERVER_URL, process.env.VERCEL_ENV) : null;
  const supabase = command === "build" ? supabaseOrigin(env.VITE_SUPABASE_URL) : null;
  return {
    envDir: ROOT,
    plugins: [react(), devGallery(), gameServerCsp(server, supabase)],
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
  };
});
