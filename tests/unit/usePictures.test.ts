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

vi.mock("../../apps/web/src/firebase", () => ({
  getServices: () => ({ db: {} }),
}));

import {
  clearPictureCache,
  ensurePicturesSubscribed,
  readPictures,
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
    subscriptions.length = 0;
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
});
