// Where the web app finds the game server (lib/server.ts, decision D5): same-origin in development, the configured
// Render URL in production, and the build refuses a bad or missing production URL.
import { describe, expect, it } from "vitest";
import { avatarName } from "../src/account/auth";
import { apiUrl, gameServerUrl, serverBase, supabaseOrigin, wsUrl } from "../src/lib/server";

describe("game server URL", () => {
  it("same-origin without VITE_SERVER_URL (dev, e2e, previews)", () => {
    expect(serverBase(undefined)).toBe("");
    expect(apiUrl("/api/tables", "")).toBe("/api/tables");
    expect(wsUrl("", { protocol: "http:", host: "192.168.1.20:5173" })).toBe("ws://192.168.1.20:5173/ws");
    expect(wsUrl("", { protocol: "https:", host: "vegas.vercel.app" })).toBe("wss://vegas.vercel.app/ws");
  });

  it("the Render server in production, WebSocket derived from it", () => {
    const base = serverBase(" https://vegas-server.onrender.com/ ");
    expect(base).toBe("https://vegas-server.onrender.com");
    expect(apiUrl("/api/invites/x", base)).toBe("https://vegas-server.onrender.com/api/invites/x");
    expect(wsUrl(base)).toBe("wss://vegas-server.onrender.com/ws");
    expect(wsUrl("http://127.0.0.1:8787")).toBe("ws://127.0.0.1:8787/ws");
  });

  it("the build checks the URL: required in Vercel production, https origin only", () => {
    expect(gameServerUrl(undefined, undefined)).toBeNull();
    expect(gameServerUrl("", "preview")).toBeNull(); // previews never reach the production server (D15)
    expect(() => gameServerUrl(undefined, "production")).toThrow("must be set for the production deployment");
    expect(gameServerUrl("https://vegas-server.onrender.com/", "production")).toBe("https://vegas-server.onrender.com");
    expect(gameServerUrl("http://127.0.0.1:8787", undefined)).toBe("http://127.0.0.1:8787");
    expect(() => gameServerUrl("http://vegas-server.onrender.com", "production")).toThrow("must use https");
    expect(() => gameServerUrl("https://vegas-server.onrender.com/api", "production")).toThrow("origin only");
    expect(() => gameServerUrl("vegas-server.onrender.com", "production")).toThrow();
  });
});

describe("sign-in configuration (P3)", () => {
  it("the Supabase URL is checked at build time: the project's https origin", () => {
    expect(supabaseOrigin(undefined)).toBeNull();
    expect(supabaseOrigin("https://abcdefgh.supabase.co/")).toBe("https://abcdefgh.supabase.co");
    expect(supabaseOrigin("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(() => supabaseOrigin("http://abcdefgh.supabase.co")).toThrow("https URL");
    expect(() => supabaseOrigin("https://abcdefgh.supabase.co/auth/v1")).toThrow("https URL");
  });

  it("the account's initials come from the email before the @ (A2)", () => {
    expect(avatarName("maya@example.com")).toBe("maya");
    expect(avatarName("maya.patel@example.com")).toBe("maya patel");
    expect(avatarName("ben_k+vegas@example.com")).toBe("ben k vegas");
  });
});

