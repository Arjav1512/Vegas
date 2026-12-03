import { useEffect, useId, type ReactNode } from "react";

/**
 * A side sheet over the table (right side on wide screens, full screen on phones) for the ledger, players, chat,
 * live log and settings. Esc or the × closes it. Presentation only.
 */
export function Sheet<T extends string>({
  title,
  onClose,
  tabs,
  tab,
  onTab,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  tabs?: readonly { id: T; label: string }[];
  tab?: T;
  onTab?: (t: T) => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className={`sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        {tabs && (
          <div className="sheet-tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => onTab?.(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </section>
    </div>
  );
}
