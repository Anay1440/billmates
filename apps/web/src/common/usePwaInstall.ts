import { useCallback, useSyncExternalStore } from "react";
import { isStandaloneDisplayMode } from "./sessionHint";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface PwaInstallState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
}

const listeners = new Set<() => void>();
let initialized = false;
let state: PwaInstallState = {
  deferredPrompt: null,
  isInstalled: isStandaloneDisplayMode(),
};

function emit() {
  for (const listener of listeners) listener();
}

export function initPwaInstallListener(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  state = { ...state, isInstalled: isStandaloneDisplayMode() };
  window.addEventListener("beforeinstallprompt", (event: Event) => {
    event.preventDefault();
    state = {
      ...state,
      deferredPrompt: event as BeforeInstallPromptEvent,
    };
    emit();
  });
  window.addEventListener("appinstalled", () => {
    state = { deferredPrompt: null, isInstalled: true };
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  initPwaInstallListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PwaInstallState {
  return state;
}

export function usePwaInstall() {
  const { deferredPrompt, isInstalled } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );

  const promptInstall = useCallback(async (): Promise<boolean> => {
    const prompt = state.deferredPrompt;
    if (!prompt) return false;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") {
      state = { deferredPrompt: null, isInstalled: true };
      emit();
      return true;
    }
    state = { ...state, deferredPrompt: null };
    emit();
    return false;
  }, []);

  return {
    canInstall: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    promptInstall,
  };
}
