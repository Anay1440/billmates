import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup(waiting = false) {
  vi.useFakeTimers();
  const worker = { postMessage: vi.fn() };
  const registration = Object.assign(new EventTarget(), {
    active: {},
    waiting: waiting ? worker : null,
    update: vi.fn().mockResolvedValue(undefined),
  });
  const serviceWorker = Object.assign(new EventTarget(), {
    controller: registration.active,
    register: vi.fn().mockResolvedValue(registration),
  });
  const reload = vi.fn();
  const win = Object.assign(new EventTarget(), {
    location: { reload },
    setTimeout,
    clearTimeout,
    setInterval,
  });
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: vi.fn(),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { serviceWorker, onLine: true });
  const updates = await import("../../apps/web/src/pwa/updates");
  updates.startUpdates();
  await vi.advanceTimersByTimeAsync(0);
  function activate() {
    serviceWorker.controller = {};
    serviceWorker.dispatchEvent(new Event("controllerchange"));
  }
  return { ...updates, worker, registration, reload, win, doc, activate };
}

test("foreground checks are throttled, manual checks, reconnects and hourly checks run", async () => {
  const { doc, win, registration, checkForUpdates } = await setup();
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(registration.update).not.toHaveBeenCalled();
  await checkForUpdates();
  await vi.advanceTimersByTimeAsync(15 * 60_000);
  doc.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  win.dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(45 * 60_000);
  expect(registration.update).toHaveBeenCalledTimes(4);
});

test("only a user request activates a waiting release and reloads once", async () => {
  const { applyUpdate, activate, worker, reload } = await setup(true);
  expect(worker.postMessage).not.toHaveBeenCalled();
  applyUpdate();
  applyUpdate();
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({
    type: "SKIP_WAITING",
  });
  expect(reload).not.toHaveBeenCalled();
  activate();
  activate();
  expect(reload).toHaveBeenCalledTimes(1);
});

test("a different tab activating does not interrupt editing", async () => {
  const { applyUpdate, activate, reload, doc } = await setup(true);
  activate();
  expect(reload).not.toHaveBeenCalled();
  doc.querySelector.mockReturnValueOnce({});
  applyUpdate();
  expect(reload).not.toHaveBeenCalled();
  applyUpdate();
  expect(reload).toHaveBeenCalledOnce();
});

test("a slow update survives reconnects and reloads once when activated", async () => {
  const { applyUpdate, activate, worker, reload, win } = await setup(true);
  applyUpdate();
  await vi.advanceTimersByTimeAsync(19_000);
  win.dispatchEvent(new Event("online"));
  applyUpdate();
  expect(worker.postMessage).toHaveBeenCalledOnce();
  activate();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reload).toHaveBeenCalledOnce();
  expect(worker.postMessage).toHaveBeenCalledOnce();
});

test("a slow update waits for an editor opened during activation", async () => {
  const { applyUpdate, activate, doc, reload } = await setup(true);
  applyUpdate();
  await vi.advanceTimersByTimeAsync(20_000);
  doc.querySelector.mockReturnValueOnce({});
  activate();
  expect(reload).not.toHaveBeenCalled();
  applyUpdate();
  expect(reload).toHaveBeenCalledOnce();
});

test("a failed activation message can be retried immediately", async () => {
  const { applyUpdate, activate, worker, reload } = await setup(true);
  worker.postMessage.mockImplementationOnce(() => {
    throw new Error("unavailable");
  });
  applyUpdate();
  applyUpdate();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  activate();
  expect(reload).toHaveBeenCalledOnce();
});

test("a stalled activation can be retried without a delayed forced reload", async () => {
  const { applyUpdate, activate, worker, reload } = await setup(true);
  applyUpdate();
  await vi.advanceTimersByTimeAsync(60_000);
  applyUpdate();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(60_000);
  activate();
  expect(reload).not.toHaveBeenCalled();
});
