import { useEffect, useId, useRef } from "react";

export const OVERLAY_STATE_KEY = "__bmOverlayId";

export interface BackDismissWindow {
  history: Pick<History, "state" | "pushState" | "go">;
  location: Pick<Location, "href">;
  addEventListener: (type: string, listener: (event: PopStateEvent) => void) => void;
  removeEventListener: (type: string, listener: (event: PopStateEvent) => void) => void;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

interface OverlayEntry {
  id: string;
  ownerId: string;
  active: boolean;
  onDismiss: () => void;
  canDismiss: () => boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getOverlayId(state: unknown): string | null {
  if (!isRecord(state)) return null;
  const value = state[OVERLAY_STATE_KEY];
  return typeof value === "string" ? value : null;
}

function buildOverlayState(currentState: unknown, id: string): Record<string, unknown> {
  return {
    ...(isRecord(currentState) ? currentState : {}),
    [OVERLAY_STATE_KEY]: id,
  };
}

export function createBackDismissController(win: BackDismissWindow) {
  const stack: OverlayEntry[] = [];
  let seq = 0;
  let ignorePopCount = 0;
  let listening = false;
  let flushTimer: unknown = null;

  const onPopState = (event: PopStateEvent) => {
    if (ignorePopCount > 0) {
      ignorePopCount -= 1;
      return;
    }
    if (stack.length === 0) return;

    const stateId = getOverlayId(event.state ?? win.history.state);
    const top = stack[stack.length - 1];
    if (!top || top.id === stateId) return;

    // A back gesture occurred while an overlay owns the top history entry.
    if (!top.active) {
      stack.pop();
      return;
    }

    if (!top.canDismiss()) {
      win.history.pushState(
        buildOverlayState(win.history.state, top.id),
        "",
        win.location.href,
      );
      return;
    }

    stack.pop();
    top.onDismiss();
  };

  function ensureListening() {
    if (listening) return;
    win.addEventListener("popstate", onPopState);
    listening = true;
  }

  function flush() {
    flushTimer = null;
    if (stack.length === 0) return;

    const currentId = getOverlayId(win.history.state);
    const top = stack[stack.length - 1];
    if (!top || top.id !== currentId) {
      // Another navigation changed the history entry; drop stale inactive entries
      // without issuing history.go() so we never undo that navigation.
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        const entry = stack[i];
        if (entry && !entry.active) {
          stack.splice(i, 1);
        }
      }
      return;
    }

    let popCount = 0;
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      const entry = stack[i];
      if (entry && !entry.active) popCount += 1;
      else break;
    }
    if (popCount === 0) return;

    stack.splice(stack.length - popCount, popCount);
    ignorePopCount += 1;
    win.history.go(-popCount);
  }

  function scheduleFlush() {
    if (flushTimer !== null) return;
    flushTimer = win.setTimeout(flush, 0);
  }

  return {
    acquire(
      ownerId: string,
      onDismiss: () => void,
      canDismiss: () => boolean,
    ) {
      ensureListening();
      const existing = stack.find((entry) => entry.ownerId === ownerId);
      if (existing) {
        existing.active = true;
        existing.onDismiss = onDismiss;
        existing.canDismiss = canDismiss;
        return;
      }

      seq += 1;
      const id = `${ownerId}:${seq}`;
      stack.push({
        id,
        ownerId,
        active: true,
        onDismiss,
        canDismiss,
      });
      win.history.pushState(
        buildOverlayState(win.history.state, id),
        "",
        win.location.href,
      );
    },

    release(ownerId: string) {
      const entry = stack.find((item) => item.ownerId === ownerId);
      if (!entry) return;
      entry.active = false;
      scheduleFlush();
    },

    destroy() {
      if (flushTimer !== null) {
        win.clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (listening) {
        win.removeEventListener("popstate", onPopState);
        listening = false;
      }
      stack.length = 0;
      ignorePopCount = 0;
    },

    getStackLength() {
      return stack.length;
    },
  };
}

let sharedController: ReturnType<typeof createBackDismissController> | null = null;

function getSharedController() {
  if (!sharedController) {
    sharedController = createBackDismissController({
      history: window.history,
      location: window.location,
      addEventListener: (type, listener) =>
        window.addEventListener(type, listener as EventListener),
      removeEventListener: (type, listener) =>
        window.removeEventListener(type, listener as EventListener),
      setTimeout: (callback, ms) => window.setTimeout(callback, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
    });
  }
  return sharedController;
}

/**
 * Intercepts browser/mobile back navigation (e.g., Android edge swipe or back button)
 * to dismiss an open bottom sheet, modal, or sub-panel instead of navigating behind it.
 */
export function useBackDismiss(
  open: boolean,
  onDismiss: () => void,
  canDismiss: boolean = true,
): void {
  const ownerId = useId();
  const onDismissRef = useRef(onDismiss);
  const canDismissRef = useRef(canDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
    canDismissRef.current = canDismiss;
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const controller = getSharedController();
    controller.acquire(
      ownerId,
      () => onDismissRef.current(),
      () => canDismissRef.current,
    );
    return () => {
      controller.release(ownerId);
    };
  }, [open, ownerId]);
}
