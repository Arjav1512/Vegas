// Interface icons from docs/design-system/foundations.md §5: 24x24, stroke currentColor 1.7, round caps and joins.
// Generated once from the spec table; keep in sync by hand if the spec changes.
import type { ReactElement } from "react";

const PATHS = {
  ledger: <><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
  log: <><path d="M4 6h16M4 12h16M4 18h10"/></>,
  chat: <><path d="M4 5h16v11H9l-5 4z"/></>,
  more: <><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  check: <><path d="M5 12.5l4.5 4.5L19 7.5"/></>,
  x: <><path d="M6 6l12 12M18 6L6 18"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/></>,
  link: <><path d="M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1"/></>,
  clock: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 2"/></>,
  pause: <><path d="M9 6v12M15 6v12"/></>,
  play: <><path d="M8 5.5v13l10.5-6.5z"/></>,
  shuffle: <><path d="M4 7h3.5c2 0 3 1 4.5 3.5S15 15 17 15h3M4 17h3.5c1.4 0 2.3-.5 3.1-1.5M14.4 8.5C15.2 7.5 16 7 17 7h3M17.5 4.5L20 7l-2.5 2.5M17.5 12.5L20 15l-2.5 2.5"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/></>,
  wifi: <><path d="M4 9.5a12 12 0 0116 0M7 13a7.5 7.5 0 0110 0M10 16.5a3 3 0 014 0"/><circle cx="12" cy="19.5" r=".8"/></>,
  user: <><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/></>,
  door: <><path d="M14 4h4v16h-4M10 8l-4 4 4 4M6 12h9"/></>,
  chevdown: <><path d="M6 9.5l6 6 6-6"/></>,
  chevup: <><path d="M6 14.5l6-6 6 6"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></>,
  bomb: <><circle cx="11" cy="14" r="6.5"/><path d="M15.5 9.5l2-2M17.5 4v1.5M20 6.5h-1.5"/></>,
  trophy: <><path d="M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20h7M10 17h4"/></>,
  shield: <><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></>,
  power: <><path d="M12 3v8"/><path d="M6.5 7a7.5 7.5 0 1011 0"/></>,
  send: <><path d="M4.5 12L20 4.5 15 20l-3.2-6.3z"/><path d="M11.8 13.7L20 4.5"/></>,
  smile: <><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2"/><circle cx="9.5" cy="10" r=".9" fill="currentColor"/><circle cx="14.5" cy="10" r=".9" fill="currentColor"/></>,
  download: <><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></>,
  mute: <><path d="M4 5h16v11H9l-5 4z"/><path d="M3 3l18 18"/></>,
  crown: <><path d="M4 18h16M5 15l-1-8 5 4 3-6 3 6 5-4-1 8z"/></>,
  trash: <><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></>,
  spark: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></>,
  // SPEC-GAP: no minus icon in foundations §5; the raise −/+ buttons need one. Drawn as the plus icon's horizontal stroke.
  minus: <><path d="M5 12h14"/></>,
} as const satisfies Record<string, ReactElement>;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps {
  readonly name: IconName;
  /** Rendered size in px (foundations: 13, 15, 16, 18, 20 default, 22, 24, 26). */
  readonly size?: number | undefined;
  /** Stroke width; 1.7 by default (2-3 inside small filled discs). */
  readonly stroke?: number | undefined;
  readonly className?: string | undefined;
  /** Accessible name; icons are decorative (aria-hidden) without one. */
  readonly label?: string | undefined;
}

export function Icon({ name, size = 20, stroke, className, label }: IconProps) {
  return (
    <svg
      className={className ? `c-icon ${className}` : "c-icon"}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      style={stroke === undefined ? undefined : { strokeWidth: stroke }}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
