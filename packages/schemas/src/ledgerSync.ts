import { z } from "zod";

const cursor = z.object({
  seconds: z.number().int().min(0).max(253402300799),
  nanos: z.number().int().min(0).max(999999999),
  id: z.string().regex(/^[a-zA-Z0-9]{20}$/).optional(),
});
const windowSchema = z.object({ since: z.iso.datetime(), until: z.iso.datetime() })
  .refine(w => w.since < w.until);
export const cachedHistorySchema = z.object({
  revision: z.string().min(1),
  rowCount: z.number().int().nonnegative().optional(),
  token: z.string().optional(),
  range: windowSchema,
  previous: z.array(windowSchema),
  extra: z.array(windowSchema),
  cursor,
  next: z.object({ date: z.string(), key: z.string() }).nullable(),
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
