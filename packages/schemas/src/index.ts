import { z } from "zod";

export const healthResponse = z.object({
  service: z.literal("billmates"),
  ok: z.literal(true),
});
export type HealthResponse = z.infer<typeof healthResponse>;
export const previewAmount = z.number().int().min(1).max(99999999);
