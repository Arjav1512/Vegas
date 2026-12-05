// A link that leads nowhere (docs/design-system/screens/E5LinkInvalid.md): an unknown or ended invite, a table link
// this browser is not seated at, or a page that does not exist. Explanation, paste another link, Create your own
// table, and the attempted URL in mono. The same layout carries "You were removed" (SPEC-GAP: not drawn).
import type { ReactNode } from "react";
import { navigate } from "../lib/router";
import { Button } from "../ui/controls";
import { Icon, type IconName } from "../ui/Icon";
import { EntryHeader } from "./EntryHeader";
import { JoinForm } from "./Landing";
import "./entry.css";

export function EntryNotice({ icon, title, children, attempted, join = true }: { icon: IconName; title: string; children: ReactNode; attempted?: string | undefined; join?: boolean }) {
  return (
    <div className="t-entry">
      <EntryHeader create />
      <main className="t-notice-page">
        <span className="t-notice-page__icon" aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
        <h1 className="t-notice-page__title">{title}</h1>
        <p className="t-notice-page__text">{children}</p>
        {join && (
          <>
            <JoinForm />
            <p className="t-notice-page__or">
              <span>or</span>
            </p>
          </>
        )}
        <Button variant="primary" size="l" block onClick={() => navigate("/new")}>
          Create your own table
        </Button>
        {attempted && <p className="t-notice-page__url">{attempted}</p>}
      </main>
    </div>
  );
}

/** The address as the visitor typed it, without the scheme: "vegas.gg/t/fridy-night". */
export function shownUrl(href: string): string {
  try {
    const u = new URL(href);
    return `${u.host}${u.pathname}`.replace(/\/$/, "");
  } catch {
    return href;
  }
}

export function LinkInvalid({ attempted }: { attempted?: string | undefined }) {
  return (
    <EntryNotice icon="link" title="This table link doesn't work" attempted={attempted ?? shownUrl(location.href)}>
      The session may have ended, or the link has a typo. Ask the host for a fresh link.
    </EntryNotice>
  );
}
