import { beforeEach, describe, expect, it, vi } from "vitest";

type MockSnapshot = {
  docs: Array<{ id: string; get: (field: string) => unknown }>;
};

const subscriptions: Array<{
  batch: string[];
  onNext: (snapshot: MockSnapshot) => void;
  onError: () => void;
  unsubscribe: ReturnType<typeof vi.fn>;
}> = [];

vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, name: string) => ({ name }),
  documentId: () => "__name__",
  where: (_field: string, _op: string, values: string[]) => ({ values }),
  query: (_col: unknown, filter: { values: string[] }) => ({
    values: filter.values,
  }),
  onSnapshot: (
    q: { values: string[] },
    onNext: (snapshot: MockSnapshot) => void,
    onError: () => void,
  ) => {
    const unsubscribe = vi.fn();
    subscriptions.push({ batch: q.values, onNext, onError, unsubscribe });
    return unsubscribe;
  },
}));

const loadUserSnapshot = vi.fn<() => Promise<{ data: Record<string, string>; updatedAt: string } | null>>(
  async () => null,
);
const saveUserSnapshot = vi.fn(async () => "2027-01-01T00:00:00.000Z");

vi.mock("../../apps/web/src/firebase", () => ({
  getServices: () => ({ db: {} }),
}));

vi.mock("../../apps/web/src/offline/db", () => ({
  loadUserSnapshot: (...args: unknown[]) => loadUserSnapshot(...(args as [])),
  saveUserSnapshot: (...args: unknown[]) => saveUserSnapshot(...(args as [])),
}));

import {
  clearPictureCache,
  ensurePicturesSubscribed,
  hydratePictureCache,
  readPictures,
  resetPictureSnapshot,
  seedPictureCache,
} from "../../apps/web/src/common/usePictures";

function makeDoc(id: string, avatarUrl: string | null) {
  return {
    id,
    get: (field: string) => (field === "avatarUrl" ? avatarUrl : undefined),
  };
}

describe("usePictures cache", () => {
  beforeEach(() => {
    vi.useRealTimers();
    subscriptions.length = 0;
    loadUserSnapshot.mockReset().mockResolvedValue(null);
    saveUserSnapshot.mockReset().mockResolvedValue("2027-01-01T00:00:00.000Z");
    clearPictureCache();
  });

  it("subscribes once per user and reuses cached photos across requests", () => {
    ensurePicturesSubscribed(["u1", "u2"]);
    expect(subscriptions).toHaveLength(1);
    expect(subscriptions[0]?.batch).toEqual(["u1", "u2"]);

    subscriptions[0]?.onNext({
      docs: [makeDoc("u1", "data:image/jpeg;base64,AAA"), makeDoc("u2", null)],
    });

    expect(readPictures(["u1", "u2"]).get("u1")).toBe("data:image/jpeg;base64,AAA");
    expect(readPictures(["u1", "u2"]).has("u2")).toBe(false);

    // Repeating or reordering the same IDs must not open a new listener.
    ensurePicturesSubscribed(["u2", "u1"]);
    ensurePicturesSubscribed(["u1"]);
    expect(subscriptions).toHaveLength(1);

    // Requesting a new user only subscribes the missing user.
    ensurePicturesSubscribed(["u1", "u2", "u3"]);
    expect(subscriptions).toHaveLength(2);
    expect(subscriptions[1]?.batch).toEqual(["u3"]);
  });

  it("updates and removes cached photos on live snapshots without reloading", () => {
    ensurePicturesSubscribed(["u1"]);
    subscriptions[0]?.onNext({ docs: [makeDoc("u1", "data:image/jpeg;base64,OLD")] });
    expect(readPictures(["u1"]).get("u1")).toBe("data:image/jpeg;base64,OLD");

    subscriptions[0]?.onNext({ docs: [makeDoc("u1", null)] });
    expect(readPictures(["u1"]).has("u1")).toBe(false);
  });

  it("seeds the signed-in user without creating a profiles subscription", () => {
    seedPictureCache("self", "data:image/jpeg;base64,SELF");
    ensurePicturesSubscribed(["self", "u2"]);

    expect(readPictures(["self"]).get("self")).toBe("data:image/jpeg;base64,SELF");
    expect(subscriptions).toHaveLength(1);
    expect(subscriptions[0]?.batch).toEqual(["u2"]);

    seedPictureCache("self", null);
    expect(readPictures(["self"]).has("self")).toBe(false);
  });

  it("ignores guest, deleted, and path-like identifiers", () => {
    ensurePicturesSubscribed(["guest_1", "deleted_2", "a/b", ""]);
    expect(subscriptions).toHaveLength(0);
  });

  it("unsubscribes and resets state on clearPictureCache", () => {
    ensurePicturesSubscribed(["u1"]);
    subscriptions[0]?.onNext({ docs: [makeDoc("u1", "data:image/jpeg;base64,AAA")] });

    clearPictureCache();
    expect(subscriptions[0]?.unsubscribe).toHaveBeenCalledTimes(1);
    expect(readPictures(["u1"]).size).toBe(0);

    ensurePicturesSubscribed(["u1"]);
    expect(subscriptions).toHaveLength(2);
  });

  it("retries failed batches on subsequent requests", () => {
    ensurePicturesSubscribed(["u1"]);
    subscriptions[0]?.onError();
    expect(subscriptions[0]?.unsubscribe).toHaveBeenCalledTimes(1);

    ensurePicturesSubscribed(["u1"]);
    expect(subscriptions).toHaveLength(2);
  });

  it("batches new subscriptions in chunks of 30", () => {
    const ids = Array.from({ length: 35 }, (_, i) => `u${String(i).padStart(2, "0")}`);
    ensurePicturesSubscribed(ids);
    expect(subscriptions).toHaveLength(2);
    expect(subscriptions[0]?.batch).toHaveLength(30);
    expect(subscriptions[1]?.batch).toHaveLength(5);
  });

  it("hydrates persisted URLs for offline launch without overwriting live snapshots", async () => {
    let resolveLoad!: (value: { data: Record<string, string>; updatedAt: string } | null) => void;
    loadUserSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLoad = resolve; }),
    );
    const hydrating = hydratePictureCache("owner");
    ensurePicturesSubscribed(["u1"]);
    subscriptions[0]?.onNext({ docs: [makeDoc("u1", "https://example.test/live.jpg")] });

    resolveLoad({
      data: {
        u1: "https://example.test/stale.jpg",
        u2: "https://example.test/cached.jpg",
      },
      updatedAt: "2027-01-01T00:00:00.000Z",
    });
    await hydrating;

    expect(readPictures(["u1", "u2"]).get("u1")).toBe("https://example.test/live.jpg");
    expect(readPictures(["u1", "u2"]).get("u2")).toBe("https://example.test/cached.jpg");
  });

  it("persists live picture updates and cancels pending writes on resetPictureSnapshot", async () => {
    vi.useFakeTimers();
    await hydratePictureCache("owner");
    seedPictureCache("owner", "https://example.test/self.jpg");
    ensurePicturesSubscribed(["u1"]);
    subscriptions[0]?.onNext({ docs: [makeDoc("u1", "https://example.test/u1.jpg")] });

    await vi.advanceTimersByTimeAsync(250);
    expect(saveUserSnapshot).toHaveBeenCalledTimes(1);
    expect(saveUserSnapshot).toHaveBeenCalledWith("owner", "profile_pictures", {
      u1: "https://example.test/u1.jpg",
    });

    subscriptions[0]?.onNext({ docs: [makeDoc("u1", "https://example.test/u1-v2.jpg")] });
    resetPictureSnapshot();
    await vi.advanceTimersByTimeAsync(300);
    expect(saveUserSnapshot).toHaveBeenCalledTimes(1);
  });
});
