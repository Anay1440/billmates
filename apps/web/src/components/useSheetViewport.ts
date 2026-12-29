import { useRef, useEffect } from "react";
export function useSheetViewport(open: boolean) {
  const overlayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const overlay = overlayRef.current;
    if (!open || !viewport || !overlay) return;
    // WebKit can shrink only the visual viewport when the keyboard opens.
    function fitSheet() {
      if (!overlay || !viewport || viewport.scale !== 1) return;
      overlay.style.height = viewport.height + "px";
      overlay.style.top = viewport.offsetTop + "px";
    }
    fitSheet();
    viewport.addEventListener("resize", fitSheet);
    viewport.addEventListener("scroll", fitSheet);
    return () => {
      viewport.removeEventListener("resize", fitSheet);
      viewport.removeEventListener("scroll", fitSheet);
    };
  }, [open]);
  return overlayRef;
}
