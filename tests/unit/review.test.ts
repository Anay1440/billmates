import { describe, expect, it } from "vitest";
import { canReplayDraft } from "../../apps/web/src/offline/syncEngine";
import { buildExpenseInputFromSchedule } from "../../functions/src/common/recurringHelpers";
import { assertStandalonePayerRule, standaloneAccess } from "../../functions/src/common/standalonePeople";

describe("ledger review regressions", () => {
  it("recovers abandoned offline claims but respects an active upload and review failures", () => {
    const syncing = { status: "syncing", nextRetryAtMs: 100 } as const;
    expect(canReplayDraft(syncing, 99, true)).toBe(false);
    expect(canReplayDraft(syncing, 100, false)).toBe(true);
    expect(canReplayDraft({ ...syncing, status: "needs_review" }, 101, true)).toBe(false);
    expect(canReplayDraft({ ...syncing, status: "pending" }, 99, true)).toBe(true);
  });
  it("keeps a payer out of equal shares while retaining the legacy schedule fallback", () => {
    const schedule = {
      scopeType: "group",
      groupId: "trip",
      description: "Tickets",
      amountMinor: 900,
      currency: "INR",
      splitMethod: "equal",
      payerId: "payer",
      participantIds: ["payer", "guest"],
      category: "General",
      tags: [],
    } as const;
    const input = (equalShareIds?: string[]) =>
      buildExpenseInputFromSchedule(
        { ...schedule, participantIds: [...schedule.participantIds], tags: [], equalShareIds },
        "2026-12-01",
        "UTC",
        "schedule_occurrence_1",
      );
    expect(input(["guest"])).toMatchObject({ payerId: "payer", participantIds: ["guest"] });
    expect(input().participantIds).toEqual(["payer", "guest"]);
  });
  it("uses only the current standalone participants and resolves guest owners", () => {
    const person = (personId: string, uid: string | null) => ({
      personId,
      uid,
      displayName: personId,
      status: "active" as const,
    });
    const people = new Map([
      ["alice", person("alice", "alice")],
      ["bob", person("bob", "bob")],
      ["guest_c", person("guest_c", "cara")],
    ]);
    expect(standaloneAccess(["guest_c", "alice"], people)).toEqual({
      scopeId: "standalone_alice__guest_c",
      authorizedUids: ["cara", "alice"],
    });
  });
  it("requires actor to be sole payer for multi-friend standalone expenses", () => {
    expect(() =>
      assertStandalonePayerRule({
        actorPersonId: "me",
        participantIds: ["me", "priya"],
        participants: [
          { personId: "me", paidMinor: 0 },
          { personId: "priya", paidMinor: 500 },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      assertStandalonePayerRule({
        actorPersonId: "me",
        participantIds: ["me", "priya", "dev"],
        participants: [
          { personId: "me", paidMinor: 900 },
          { personId: "priya", paidMinor: 0 },
          { personId: "dev", paidMinor: 0 },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      assertStandalonePayerRule({
        actorPersonId: "me",
        participantIds: ["me", "priya", "dev"],
        participants: [
          { personId: "me", paidMinor: 0 },
          { personId: "priya", paidMinor: 900 },
          { personId: "dev", paidMinor: 0 },
        ],
      }),
    ).toThrow(/sole payer/i);
    expect(() =>
      assertStandalonePayerRule({
        actorPersonId: "me",
        participantIds: ["me", "priya", "dev"],
        participants: [
          { personId: "me", paidMinor: 600 },
          { personId: "priya", paidMinor: 300 },
          { personId: "dev", paidMinor: 0 },
        ],
      }),
    ).toThrow(/sole payer/i);
  });
});
