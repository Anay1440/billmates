import { describe, expect, it } from "vitest";
import type { GroupSummary, UserAccount } from "../../packages/schemas/src";
import type { CurrencySignedAmount } from "../../apps/web/src/common/currencyGroups";
import {
  buildGroupDirectorySections,
  canDeleteGroup,
  filterGroupsByQuery,
  filterGroupsByStatus,
  getGroupEmptyMessage,
  isActiveGroupMember,
  isGroupUnsettled,
  matchesGroupQuery,
} from "../../apps/web/src/common/groupFilters";
import {
  buildPersonalGroup,
  formatGroupSubtitle,
  isPersonalGroupId,
  personalGroupId,
  withPersonalGroup,
} from "../../apps/web/src/common/personalGroup";
import { resolveGroupView } from "../../apps/web/src/utils/groupView";

describe("group navigation", () => {
  const groups = [{ groupId: "first" }, { groupId: "second" }];
  it("keeps the directory and unavailable links free of unrelated ledgers", () => {
    for (const id of [undefined, "unknown"]) {
      expect(resolveGroupView(groups, id, null)).toEqual({
        createOpen: false,
        selectedGroup: null,
      });
    }
  });
  it("opens creation only from the directory, including Home shortcuts", () => {
    expect(resolveGroupView(groups, undefined, "1")).toEqual({
      createOpen: true,
      selectedGroup: null,
    });
    expect(resolveGroupView(groups, "second", "1")).toEqual({
      createOpen: false,
      selectedGroup: groups[1],
    });
  });
});

describe("personal group", () => {
  const account: UserAccount = {
    uid: "user_1",
    email: "user@example.com",
    displayName: "Alex",
    username: "alex",
    defaultCurrency: "INR",
    themeAccent: "Graphite",
    appearanceMode: "system",
    avatarUrl: null,
    personalGroupAvatarUrl: "data:image/jpeg;base64,/9j/abc=",
    onboardingCompleted: true,
    accountStatus: "active",
    pushOptIn: false,
    guestClaimedAt: null,
    customCategories: [],
    claimedGuestIds: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };

  const sharedGroup: GroupSummary = {
    groupId: "grp_1",
    name: "Goa trip",
    defaultCurrency: "INR",
    simplifyDebts: true,
    archived: false,
    memberUids: ["user_1", "user_2"],
    activeMemberUids: ["user_1", "user_2"],
    memberCount: 2,
    createdBy: "user_1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };

  it("only offers deletion to the sole active member of a shared, unarchived group", () => {
    const solo = { ...sharedGroup, activeMemberUids: [account.uid], memberCount: 1 };
    expect(canDeleteGroup(solo, account.uid)).toBe(true);
    expect(canDeleteGroup(solo, "user_2")).toBe(false);
    expect(canDeleteGroup({ ...solo, memberCount: 2 }, account.uid)).toBe(false);
    expect(canDeleteGroup({ ...solo, archived: true }, account.uid)).toBe(false);
    expect(canDeleteGroup(buildPersonalGroup(account), account.uid)).toBe(false);
  });

  it("identifies personal group ids accurately", () => {
    const id = personalGroupId("user_1");
    expect(id).toBe("personal_user_1");
    expect(isPersonalGroupId(id)).toBe(true);
    expect(isPersonalGroupId("personal_")).toBe(false);
    expect(isPersonalGroupId("grp_1")).toBe(false);
    expect(isPersonalGroupId(null)).toBe(false);
  });

  it("places Personal first by default even when there are no shared groups", () => {
    const onlyPersonal = withPersonalGroup(account, []);
    expect(onlyPersonal).toHaveLength(1);
    expect(onlyPersonal[0]).toMatchObject({
      groupId: "personal_user_1",
      name: "Personal",
      avatarUrl: "data:image/jpeg;base64,/9j/abc=",
      memberCount: 1,
      archived: false,
    });

    const combined = withPersonalGroup(account, [sharedGroup]);
    expect(combined.map((g) => g.groupId)).toEqual(["personal_user_1", "grp_1"]);
  });

  it("formats subtitles cleanly for personal and shared groups", () => {
    const personal = buildPersonalGroup(account);
    expect(formatGroupSubtitle(personal)).toBe("Only you · INR");
    expect(formatGroupSubtitle(personal, true)).toBe("Only you · INR · Private");
    expect(formatGroupSubtitle(sharedGroup)).toBe("2 members · INR");
    expect(formatGroupSubtitle(sharedGroup, true)).toBe("2 members · INR · Simplified debts");
  });
});

describe("group status filters", () => {
  const base = {
    defaultCurrency: "INR" as const,
    simplifyDebts: true,
    memberUids: ["user_1", "user_2"],
    memberCount: 2,
    createdBy: "user_1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  const activeGroup: GroupSummary = {
    ...base,
    groupId: "active",
    name: "Active Trip",
    archived: false,
    activeMemberUids: ["user_1", "user_2"],
  };
  const archivedGroup: GroupSummary = {
    ...base,
    groupId: "archived",
    name: "Archived Trip",
    archived: true,
    activeMemberUids: ["user_1", "user_2"],
  };
  const formerGroup: GroupSummary = {
    ...base,
    groupId: "former",
    name: "Former Trip",
    archived: false,
    activeMemberUids: ["user_2"],
  };
  const archivedFormerGroup: GroupSummary = {
    ...base,
    groupId: "archived_former",
    name: "Archived Former Trip",
    archived: true,
    activeMemberUids: ["user_2"],
  };
  const all = [activeGroup, archivedGroup, formerGroup, archivedFormerGroup];

  it("filters active, archived, former and all groups accurately", () => {
    expect(isActiveGroupMember(activeGroup, "user_1")).toBe(true);
    expect(isActiveGroupMember(formerGroup, "user_1")).toBe(false);
    expect(filterGroupsByStatus(all, "user_1", "active").map((g) => g.groupId)).toEqual(["active"]);
    expect(filterGroupsByStatus(all, "user_1", "archived").map((g) => g.groupId)).toEqual([
      "archived",
      "archived_former",
    ]);
    expect(filterGroupsByStatus(all, "user_1", "former").map((g) => g.groupId)).toEqual([
      "former",
      "archived_former",
    ]);
    expect(filterGroupsByStatus(all, "user_1", "all").map((g) => g.groupId)).toEqual([
      "active",
      "archived",
      "former",
      "archived_former",
    ]);
  });

  it("provides clear empty-state messages for every filter", () => {
    expect(getGroupEmptyMessage("active")).toBe("No active groups.");
    expect(getGroupEmptyMessage("archived")).toBe("No archived groups.");
    expect(getGroupEmptyMessage("former")).toBe("No former groups.");
    expect(getGroupEmptyMessage("all")).toBe("No groups yet.");
    expect(getGroupEmptyMessage("active", true)).toBe("No groups match your search.");
  });
});

describe("group directory ordering and search", () => {
  const base = {
    defaultCurrency: "INR" as const,
    simplifyDebts: true,
    archived: false,
    memberUids: ["user_1", "user_2"],
    activeMemberUids: ["user_1", "user_2"],
    memberCount: 2,
    createdBy: "user_1",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  function group(
    groupId: string,
    name: string,
    updatedAt: string,
  ): GroupSummary {
    return { ...base, groupId, name, updatedAt };
  }
  const personal = group("personal_user_1", "Personal", "2026-03-01T00:00:00.000Z");
  const olderUnsettled = group("unsettled_old", "Beach house", "2026-01-01T00:00:00.000Z");
  const newerUnsettled = group("unsettled_new", "Goa trip", "2026-02-01T00:00:00.000Z");
  const tieA = group("tie_a", "Alps trip", "2026-01-15T00:00:00.000Z");
  const tieB = group("tie_b", "Berlin trip", "2026-01-15T00:00:00.000Z");
  const olderSettled = group("settled_old", "Office lunch", "2026-01-02T00:00:00.000Z");
  const newerSettled = group("settled_new", "Weekend", "2026-02-02T00:00:00.000Z");

  const amounts = new Map<string, CurrencySignedAmount[]>([
    ["unsettled_old", [{ currency: "INR", amountMinor: -500 }]],
    ["unsettled_new", [{ currency: "INR", amountMinor: 1200 }]],
    ["tie_a", [{ currency: "INR", amountMinor: 100 }]],
    ["tie_b", [{ currency: "USD", amountMinor: -25 }]],
    ["settled_old", []],
    ["settled_new", [{ currency: "INR", amountMinor: 0 }]],
  ]);
  const amountsFor = (g: GroupSummary) => amounts.get(g.groupId);

  it("treats only zero or missing entries as settled", () => {
    expect(isGroupUnsettled(undefined)).toBeNull();
    expect(isGroupUnsettled([])).toBe(false);
    expect(isGroupUnsettled([{ currency: "INR", amountMinor: 0 }])).toBe(false);
    expect(isGroupUnsettled([{ currency: "INR", amountMinor: 250 }])).toBe(true);
    expect(isGroupUnsettled([{ currency: "INR", amountMinor: -250 }])).toBe(true);
    expect(
      isGroupUnsettled([
        { currency: "INR", amountMinor: 250 },
        { currency: "INR", amountMinor: -250 },
      ]),
    ).toBe(true);
  });

  it("pins personal, then unsettled before settled, newest first within each", () => {
    const sections = buildGroupDirectorySections(
      [
        olderSettled,
        tieB,
        olderUnsettled,
        personal,
        newerSettled,
        tieA,
        newerUnsettled,
      ],
      amountsFor,
    );
    expect(sections).not.toBeNull();
    expect(sections!.personal.map((g) => g.groupId)).toEqual(["personal_user_1"]);
    expect(sections!.unsettled.map((g) => g.groupId)).toEqual([
      "unsettled_new",
      "tie_a",
      "tie_b",
      "unsettled_old",
    ]);
    expect(sections!.settled.map((g) => g.groupId)).toEqual([
      "settled_new",
      "settled_old",
    ]);
  });

  it("waits for every shared group balance without blocking the personal group", () => {
    const partial = (g: GroupSummary) =>
      g.groupId === "settled_old" ? undefined : amountsFor(g);
    expect(buildGroupDirectorySections([personal, newerSettled, olderSettled], partial)).toBeNull();
    expect(buildGroupDirectorySections([personal], partial)).toEqual({
      personal: [personal],
      unsettled: [],
      settled: [],
    });
  });

  it("matches group names by every term, case-insensitively", () => {
    expect(matchesGroupQuery(newerUnsettled, "")).toBe(true);
    expect(matchesGroupQuery(newerUnsettled, "   ")).toBe(true);
    expect(matchesGroupQuery(newerUnsettled, "goa")).toBe(true);
    expect(matchesGroupQuery(newerUnsettled, "GOA TRIP")).toBe(true);
    expect(matchesGroupQuery(newerUnsettled, "beach")).toBe(false);
    expect(matchesGroupQuery(newerUnsettled, "goa beach")).toBe(false);
    expect(
      filterGroupsByQuery([newerUnsettled, olderUnsettled, newerSettled], "trip").map(
        (g) => g.groupId,
      ),
    ).toEqual(["unsettled_new"]);
    expect(filterGroupsByQuery([newerUnsettled, olderUnsettled], "")).toHaveLength(2);
  });
});
