const REDIRECT_PENDING_KEY = "billmates.authRedirectPending";

export function readRedirectPending(): boolean {
  try {
    return sessionStorage.getItem(REDIRECT_PENDING_KEY) === "1";
  } catch {
    return false;
  }
}

export function setRedirectPending(pending: boolean): void {
  try {
    if (pending) {
      sessionStorage.setItem(REDIRECT_PENDING_KEY, "1");
    } else {
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    // Ignore storage errors.
  }
}
