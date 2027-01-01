export const PUSH_PROMPT_DISMISSED_KEY = "billmates.pushPromptDismissed";

export interface PushPromptEligibility {
  isInstalled: boolean;
  isConfirmed: boolean;
  isOnline: boolean;
  configured: boolean;
  supported: boolean;
  permission: NotificationPermission | null;
  hasActiveWorker: boolean;
  pushEnabled: boolean;
  dismissed: boolean;
}

export function shouldShowPushPrompt(state: PushPromptEligibility): boolean {
  return (
    state.isInstalled &&
    state.isConfirmed &&
    state.isOnline &&
    state.configured &&
    state.supported &&
    state.permission === "default" &&
    state.hasActiveWorker &&
    !state.pushEnabled &&
    !state.dismissed
  );
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

export function getNotificationPermission(): NotificationPermission | null {
  if (typeof window === "undefined" || !("Notification" in window)) return null;
  return Notification.permission;
}

export function isPushPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PUSH_PROMPT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissPushPrompt(): void {
  try {
    localStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, "1");
  } catch {
    // Keep the in-memory dismissal when storage is unavailable.
  }
}
