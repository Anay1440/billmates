import { addGroupMembersInputSchema } from "../../packages/schemas/src";
import { describe, expect, it } from "vitest";

describe("addGroupMembersInputSchema", () => {
  it("accepts a batch containing users and guests", () => {
    const parsed = addGroupMembersInputSchema.safeParse({
      groupId: "group-123",
      members: [
        { kind: "user", uid: "uid-priya" },
        { kind: "guest", displayName: "Dev" },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an empty members list", () => {
    const parsed = addGroupMembersInputSchema.safeParse({
      groupId: "group-123",
      members: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects batches larger than 30 members", () => {
    const parsed = addGroupMembersInputSchema.safeParse({
      groupId: "group-123",
      members: Array.from({ length: 31 }, (_, i) => ({
        kind: "guest" as const,
        displayName: `Guest ${i}`,
      })),
    });
    expect(parsed.success).toBe(false);
  });
});
