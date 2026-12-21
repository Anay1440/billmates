import { z } from "zod";

const cursor = z.object({
  seconds: z.number().int().min(0).max(253402300799),
  nanos: z.number().int().min(0).max(999999999),
  id: z.string().regex(/^[a-zA-Z0-9]{20}$/).optional(),
});
export const ledgerSyncInput = z.object({
  groupId: z.string().min(1).max(1500).regex(/^[^/]+$/).optional(),
  kind: z.enum(["group", "personal", "friend"]),
  active: z.boolean().optional(),
  cursor: cursor.nullable(),
}).refine(input => input.kind !== "group" || !!input.groupId);
export type LedgerSyncInput = z.infer<typeof ledgerSyncInput>;
export type LedgerCursor = z.infer<typeof cursor>;
export interface LedgerSyncPage {
  cursor: LedgerCursor;
  reset: boolean;
  more: boolean;
  changes: { collection: "expenses" | "settlements"; id: string; date: string | null }[];
}
