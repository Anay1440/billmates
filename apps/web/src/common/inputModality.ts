type MatchMedia = (query: string) => { matches: boolean };

function defaultMatchMedia(): MatchMedia | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return undefined;
  }
  return (query) => window.matchMedia(query);
}

/**
 * True for mouse/trackpad-first devices, false for touch-first phones and tablets.
 * Used to skip autofocus where an on-screen keyboard would hide the sheet.
 */
export function hasFinePointer(matchMedia: MatchMedia | undefined = defaultMatchMedia()): boolean {
  if (!matchMedia) return true;
  return matchMedia("(hover: hover) and (pointer: fine)").matches;
}
