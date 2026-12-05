// Toasts (docs/design-system/screens/E3Toasts.md, components/toast.md): desktop stacks up to 3 at the table's top
// left, newest on top; the phone shows one at a time in the header slot. Success, info and warning toasts hide after
// the toast hold (4 s); errors stay until dismissed, with an optional action such as Retry.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { MOTION } from "../styles/tokens";
import { Toast, type ToastKind } from "../ui/panels";

export interface ToastItem {
  readonly id: number;
  readonly kind: ToastKind;
  readonly text: string;
  readonly action?: { readonly label: string; readonly onClick: () => void } | undefined;
}
export type PushToast = (t: Omit<ToastItem, "id">) => void;

const MAX = 3;
const ToastContext = createContext<PushToast | null>(null);
export const ToastProvider = ToastContext.Provider;

/** Show a toast from anywhere under the table; a no-op outside it (the dev harness). */
export function usePushToast(): PushToast {
  return useContext(ToastContext) ?? noop;
}
const noop: PushToast = () => undefined;

/** The newest first; the same text again replaces the older copy instead of stacking. */
export function addToast(list: readonly ToastItem[], t: ToastItem): ToastItem[] {
  return [t, ...list.filter((x) => x.text !== t.text)].slice(0, MAX);
}

export function useToastStack(initial: readonly ToastItem[] = []) {
  const [toasts, setToasts] = useState<readonly ToastItem[]>(initial);
  const next = useRef(initial.length + 1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((x) => x.id !== id));
  }, []);
  const push = useCallback<PushToast>(
    (t) => {
      const item = { ...t, id: next.current++ };
      setToasts((list) => addToast(list, item));
      if (t.kind !== "error") timers.current.set(item.id, setTimeout(() => dismiss(item.id), MOTION.duration.toastHold));
    },
    [dismiss],
  );
  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((id) => clearTimeout(id));
  }, []);
  return { toasts, push, dismiss };
}

function ToastView({ t, phone, onDismiss }: { t: ToastItem; phone: boolean; onDismiss: (id: number) => void }) {
  return (
    <Toast
      kind={t.kind}
      phone={phone}
      action={t.action ? { label: t.action.label, onClick: () => (onDismiss(t.id), t.action!.onClick()) } : undefined}
      onDismiss={t.kind === "error" ? () => onDismiss(t.id) : undefined}
    >
      {t.text}
    </Toast>
  );
}

/** Desktop: the stack at left 28, top 72. */
export function ToastStack({ toasts, onDismiss }: { toasts: readonly ToastItem[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="t-toasts">
      {toasts.map((t) => (
        <ToastView key={t.id} t={t} phone={false} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

/** Phone: the newest toast, for the header slot. */
export function PhoneToast({ toasts, onDismiss }: { toasts: readonly ToastItem[]; onDismiss: (id: number) => void }) {
  const t = toasts[0];
  return t ? <ToastView t={t} phone onDismiss={onDismiss} /> : null;
}
