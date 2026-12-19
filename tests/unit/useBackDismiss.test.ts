import { describe, expect, it, vi } from "vitest";
import {
  OVERLAY_STATE_KEY,
  createBackDismissController,
  type BackDismissWindow,
} from "../../apps/web/src/common/useBackDismiss";

interface HistoryEntry {
  state: unknown;
  url: string;
}

function createFakeWindow(initialState: unknown = { idx: 1, key: "page-1" }) {
  const entries: HistoryEntry[] = [{ state: initialState, url: "https://billmates.test/app/home" }];
  let index = 0;
  const listeners = new Map<string, Set<(event: PopStateEvent) => void>>();
  let timerId = 0;
  const timers = new Map<number, () => void>();
  const goSpy = vi.fn((delta: number) => {
    const nextIndex = Math.max(0, Math.min(entries.length - 1, index + delta));
    if (nextIndex === index) return;
    index = nextIndex;
    dispatch("popstate", { state: entries[index]?.state } as PopStateEvent);
  });

  function dispatch(type: string, event: PopStateEvent) {
    for (const listener of listeners.get(type) ?? []) {
      listener(event);
    }
  }

  const win: BackDismissWindow = {
    history: {
      get state() {
        return entries[index]?.state;
      },
      pushState(state: unknown, _title: string, url?: string | URL | null) {
        entries.splice(index + 1);
        entries.push({ state, url: url ? String(url) : (entries[index]?.url ?? "") });
        index = entries.length - 1;
      },
      go: goSpy,
    },
    location: {
      get href() {
        return entries[index]?.url ?? "";
      },
    },
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    setTimeout(callback) {
      timerId += 1;
      timers.set(timerId, callback);
      return timerId;
    },
    clearTimeout(id) {
      timers.delete(id as number);
    },
  };

  function runTimers() {
    const pending = [...timers.entries()];
    timers.clear();
    for (const [, fn] of pending) fn();
  }

  function simulateUserBack() {
    if (index === 0) return;
    index -= 1;
    dispatch("popstate", { state: entries[index]?.state } as PopStateEvent);
  }

  return {
    win,
    entries,
    getIndex: () => index,
    goSpy,
    runTimers,
    simulateUserBack,
    pushExternalRoute(state: unknown, url: string) {
      entries.splice(index + 1);
      entries.push({ state, url });
      index = entries.length - 1;
    },
  };
}

describe("createBackDismissController", () => {
  it("pushes a history entry preserving router state and dismisses on user back", () => {
    const fake = createFakeWindow({ idx: 2, key: "group-page" });
    const controller = createBackDismissController(fake.win);
    const onClose = vi.fn();

    controller.acquire("sheet-1", onClose, () => true);

    expect(fake.getIndex()).toBe(1);
    expect(fake.win.history.state).toMatchObject({ idx: 2, key: "group-page" });
    expect((fake.win.history.state as Record<string, unknown>)[OVERLAY_STATE_KEY]).toBeTruthy();

    fake.simulateUserBack();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fake.getIndex()).toBe(0);
    expect(fake.win.history.state).toEqual({ idx: 2, key: "group-page" });
    expect(controller.getStackLength()).toBe(0);
    controller.destroy();
  });

  it("dismisses stacked overlays in LIFO order", () => {
    const fake = createFakeWindow();
    const controller = createBackDismissController(fake.win);
    const closeSheet = vi.fn();
    const closeSplit = vi.fn();
    const closeMethod = vi.fn();

    controller.acquire("sheet", closeSheet, () => true);
    controller.acquire("split", closeSplit, () => true);
    controller.acquire("method", closeMethod, () => true);
    expect(fake.getIndex()).toBe(3);

    fake.simulateUserBack();
    expect(closeMethod).toHaveBeenCalledTimes(1);
    expect(closeSplit).not.toHaveBeenCalled();
    expect(closeSheet).not.toHaveBeenCalled();

    fake.simulateUserBack();
    expect(closeSplit).toHaveBeenCalledTimes(1);
    expect(closeSheet).not.toHaveBeenCalled();

    fake.simulateUserBack();
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(fake.getIndex()).toBe(0);
    controller.destroy();
  });

  it("cleans up multiple overlays closed together with a single history.go(-n)", () => {
    const fake = createFakeWindow();
    const controller = createBackDismissController(fake.win);
    const closeSheet = vi.fn();
    const closeSplit = vi.fn();
    const closeMethod = vi.fn();

    controller.acquire("sheet", closeSheet, () => true);
    controller.acquire("split", closeSplit, () => true);
    controller.acquire("method", closeMethod, () => true);

    controller.release("method");
    controller.release("split");
    controller.release("sheet");
    fake.runTimers();

    expect(fake.goSpy).toHaveBeenCalledTimes(1);
    expect(fake.goSpy).toHaveBeenCalledWith(-3);
    expect(fake.getIndex()).toBe(0);
    expect(closeSheet).not.toHaveBeenCalled();
    expect(closeSplit).not.toHaveBeenCalled();
    expect(closeMethod).not.toHaveBeenCalled();
    expect(controller.getStackLength()).toBe(0);
    controller.destroy();
  });

  it("handles React StrictMode acquire -> release -> acquire without extra entries", () => {
    const fake = createFakeWindow();
    const controller = createBackDismissController(fake.win);
    const onClose = vi.fn();

    controller.acquire("sheet-1", onClose, () => true);
    controller.release("sheet-1");
    controller.acquire("sheet-1", onClose, () => true);
    fake.runTimers();

    expect(fake.getIndex()).toBe(1);
    expect(fake.goSpy).not.toHaveBeenCalled();
    expect(controller.getStackLength()).toBe(1);

    fake.simulateUserBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fake.getIndex()).toBe(0);
    controller.destroy();
  });

  it("does not undo an external route navigation when releasing an overlay", () => {
    const fake = createFakeWindow({ idx: 0, key: "groups" });
    const controller = createBackDismissController(fake.win);

    controller.acquire("sheet-1", vi.fn(), () => true);
    fake.pushExternalRoute({ idx: 1, key: "new-group" }, "https://billmates.test/app/groups/g2");
    controller.release("sheet-1");
    fake.runTimers();

    expect(fake.goSpy).not.toHaveBeenCalled();
    expect(fake.win.history.state).toEqual({ idx: 1, key: "new-group" });
    expect(controller.getStackLength()).toBe(0);
    controller.destroy();
  });

  it("blocks back dismissal and re-pushes overlay state while busy", () => {
    const fake = createFakeWindow();
    const controller = createBackDismissController(fake.win);
    const onClose = vi.fn();
    let busy = true;

    controller.acquire("confirm", onClose, () => !busy);
    expect(fake.getIndex()).toBe(1);

    fake.simulateUserBack();
    expect(onClose).not.toHaveBeenCalled();
    expect(fake.getIndex()).toBe(1);

    busy = false;
    fake.simulateUserBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fake.getIndex()).toBe(0);
    controller.destroy();
  });
});
