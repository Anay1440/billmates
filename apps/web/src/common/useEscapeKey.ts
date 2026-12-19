import { useEffect } from "react";

export function useEscapeKey(
  enabled: boolean,
  onEscape: () => void,
  shouldIgnore?: (event: KeyboardEvent) => boolean,
): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented || shouldIgnore?.(event)) return;
      event.preventDefault();
      onEscape();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onEscape, shouldIgnore]);
}
