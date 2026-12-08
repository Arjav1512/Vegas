// Browser tests only (apps/web/playwright.config.ts): a fake Supabase Auth on a fixed port with two test users, and
// any address at walk.example.com (password "walk-test-password") for tests that need accounts of their own.
// Started with tsx; never part of the game server.
import { fakeSupabase } from "./auth-support";

const port = Number(process.env.FAKE_SUPABASE_PORT ?? 54399);
const supa = await fakeSupabase({ port, users: { "maya@example.com": "maya-test-password", "ben@example.com": "ben-test-password" }, anyUser: { domain: "walk.example.com", password: "walk-test-password" } });
console.log(`fake supabase on ${supa.url}`);
