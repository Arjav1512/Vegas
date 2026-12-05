import { useEffect, useState } from "react";

/** Entry pages (E1, E2): below 1000 px they take the phone layout. */
export function useNarrow(): boolean {
  const q = "(max-width: 999px)";
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}
