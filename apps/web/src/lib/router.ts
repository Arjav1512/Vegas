import { useEffect, useState } from "react";

/** Tiny History-API router (no dependency). */
export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export type Route = { name: "home" } | { name: "new" } | { name: "ledger" } | { name: "privacy" } | { name: "terms" } | { name: "join"; token: string } | { name: "table"; tableId: string } | { name: "notFound" };

export function matchRoute(path: string): Route {
  if (path === "/" || path === "") return { name: "home" };
  if (path === "/new" || path === "/new/") return { name: "new" };
  if (path === "/ledger" || path === "/ledger/") return { name: "ledger" };
  if (path === "/privacy" || path === "/privacy/") return { name: "privacy" };
  if (path === "/terms" || path === "/terms/") return { name: "terms" };
  const join = /^\/join\/([A-Za-z0-9_-]{16,128})\/?$/.exec(path);
  if (join) return { name: "join", token: join[1]! };
  const table = /^\/t\/(tbl_[A-Za-z0-9_-]+)\/?$/.exec(path);
  if (table) return { name: "table", tableId: table[1]! };
  return { name: "notFound" };
}
