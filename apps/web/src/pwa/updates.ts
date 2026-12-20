import { useSyncExternalStore } from "react";

type Status =
  | "unsupported"
  | "checking"
  | "current"
  | "offline"
  | "failed"
  | "ready"
  | "applying"
  | "retry"
  | "reload";
const listeners = new Set<() => void>();
let status: Status = "unsupported";
let registration: ServiceWorkerRegistration | undefined;
let lastCheck = 0;
let activationTimer: number | undefined;

function publish(next: Status) {
  status = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUpdateStatus() {
  return useSyncExternalStore(subscribe, () => status);
}

function inspect() {
  if (!registration || status === "applying" || status === "reload") return;
  if (registration.waiting && registration.active) publish("ready");
  else if (registration.installing) publish("checking");
  else publish(navigator.onLine ? "current" : "offline");
}

function watchInstall() {
  const worker = registration?.installing;
  if (!worker) return;
  inspect();
  worker.addEventListener("statechange", () => {
    if (worker.state === "redundant") {
      if (status === "checking") publish("failed");
      return;
    }
    inspect();
  });
}

export async function checkForUpdates() {
  if (["checking", "applying", "reload"].includes(status)) return;
  if (registration?.waiting && registration.active) return inspect();
  if (registration && !navigator.onLine) return publish("offline");
  lastCheck = Date.now();
  publish("checking");
  try {
    if (!registration) {
      // Registration also checks for a changed script on subsequent launches.
      registration = navigator.onLine
        ? await navigator.serviceWorker.register("/sw.js")
        : await navigator.serviceWorker.getRegistration();
      if (!registration) return publish("offline");
      registration.addEventListener("updatefound", watchInstall);
      watchInstall();
    } else {
      await registration.update();
    }
    if (status === "checking") inspect();
  } catch {
    if (status === "checking") publish(navigator.onLine ? "failed" : "offline");
  }
}

function editorOpen() {
  return document.querySelector('[aria-modal="true"], dialog[open]');
}

export function applyUpdate() {
  if (editorOpen()) return;
  if (status === "reload") return window.location.reload();
  if (status !== "ready" && status !== "retry") return;
  const waiting = registration?.waiting;
  if (!waiting) return inspect();
  publish("applying");
  try {
    waiting.postMessage({ type: "SKIP_WAITING" });
    activationTimer = window.setTimeout(() => {
      if (status === "applying") publish("retry");
    }, 15000);
  } catch {
    publish("retry");
  }
}

export function startUpdates() {
  if (!("serviceWorker" in navigator)) return;
  let controller = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const previous = controller;
    controller = navigator.serviceWorker.controller;
    if (!controller || previous === controller) return;
    if (!previous && status !== "applying") return inspect();
    // Another tab can activate the worker. Only reload the consenting tab.
    window.clearTimeout(activationTimer);
    const requested = status === "applying";
    publish("reload");
    if (requested && !editorOpen()) window.location.reload();
  });
  void checkForUpdates();
  window.addEventListener("online", checkForUpdates);
  window.addEventListener("offline", () => {
    if (status === "current" || status === "failed") publish("offline");
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastCheck >= 15 * 60_000)
      void checkForUpdates();
  });
  window.setInterval(checkForUpdates, 60 * 60_000);
}
