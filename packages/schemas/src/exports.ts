import { z } from "zod";
import { currencyCodeSchema } from "./account";
import {
  expenseImportSourceSchema,
  expenseParticipantShareSchema,
  expenseSplitMethodSchema,
  importedNetMetaSchema,
  pairAllocationSchema,
  scopeTypeSchema,
  sourceChannelSchema,
} from "./expenses";

export const billMatesExportExpenseSchema = z.object({
  sourceId: z.string().min(1),
  expenseId: z.string().min(1),
  groupId: z.string().nullable(),
  groupName: z.string().nullable(),
  scopeId: z.string().min(1),
  scopeType: scopeTypeSchema,
  description: z.string().min(1),
  currency: currencyCodeSchema,
  totalMinor: z.number().int().min(1),
  splitMethod: expenseSplitMethodSchema,
  category: z.string(),
  tags: z.array(z.string()),
  splitDetails: z.record(z.string(), z.unknown()).optional(),
  participants: z.array(expenseParticipantShareSchema),
  participantIds: z.array(z.string()),
  pairAllocations: z.array(pairAllocationSchema),
  importedNet: importedNetMetaSchema.optional(),
  importSource: expenseImportSourceSchema.optional(),
  expenseDate: z.string(),
  createdBy: z.string(),
  createdByName: z.string(),
  sourceChannel: sourceChannelSchema,
  sourceLabel: z.string(),
  status: z.enum(["active", "deleted"]),
  version: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BillMatesExportExpense = z.infer<
  typeof billMatesExportExpenseSchema
>;

export const billMatesExportSettlementSchema = z.object({
  sourceId: z.string().min(1),
  settlementId: z.string().min(1),
  groupId: z.string().nullable(),
  groupName: z.string().nullable(),
  scopeId: z.string(),
  scopeType: z.enum(["group", "standalone"]),
  currency: currencyCodeSchema,
  fromPersonId: z.string().min(1),
  fromName: z.string().min(1),
  toPersonId: z.string().min(1),
  toName: z.string().min(1),
  amountMinor: z.number().int().min(1),
  note: z.string().nullable(),
  settlementDate: z.string(),
  importSource: expenseImportSourceSchema.optional(),
  createdBy: z.string(),
  createdByName: z.string(),
  sourceChannel: sourceChannelSchema,
  sourceLabel: z.string(),
  status: z.enum(["active", "deleted"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BillMatesExportSettlement = z.infer<
  typeof billMatesExportSettlementSchema
>;

export const billMatesExportGroupSchema = z.object({
  groupId: z.string().min(1),
  name: z.string().min(1),
  defaultCurrency: currencyCodeSchema,
  simplifyDebts: z.boolean(),
  archived: z.boolean(),
  members: z.array(
    z.object({
      personId: z.string().min(1),
      kind: z.enum(["user", "guest"]),
      displayName: z.string().min(1),
      username: z.string().nullable(),
      status: z.enum(["active", "former"]),
    }),
  ),
});
export type BillMatesExportGroup = z.infer<typeof billMatesExportGroupSchema>;

export const billMatesExportSchema = z.object({
  format: z.literal("billmates-export"),
  version: z.literal(1),
  exportedAt: z.string(),
  groups: z.array(billMatesExportGroupSchema).default([]),
  expenses: z.array(billMatesExportExpenseSchema),
  settlements: z.array(billMatesExportSettlementSchema),
});
export type BillMatesExport = z.infer<typeof billMatesExportSchema>;

const exportFormatSchema = z.enum(["json", "csv", "splitwise_csv"]);

export const exportAccountDataInputSchema = z.object({
  groupId: z.string().trim().min(1).optional(),
  format: exportFormatSchema.default("json"),
}).refine(input => input.format !== "splitwise_csv" || !!input.groupId, {
  path: ["groupId"],
  message: "Choose one group to export as Splitwise CSV.",
});
export type ExportAccountDataInput = z.infer<
  typeof exportAccountDataInputSchema
>;

export const exportAccountDataResultSchema = z.object({
  format: exportFormatSchema,
  fileName: z.string().min(1),
  contentType: z.string().min(1),
  content: z.string(),
  counts: z.object({
    groups: z.number().int().min(0),
    expenses: z.number().int().min(0),
    settlements: z.number().int().min(0),
  }),
});
export type ExportAccountDataResult = z.infer<
  typeof exportAccountDataResultSchema
>;

export const exchangeRateSnapshotSchema = z.object({
  baseCurrency: currencyCodeSchema,
  /** Provider convention: 1 base unit equals rates[quote] quote units. */
  rates: z.record(z.string(), z.number().positive()),
  provider: z.string().min(1),
  fetchedAt: z.string(),
  rateDate: z.string(),
});
export type ExchangeRateSnapshot = z.infer<typeof exchangeRateSnapshotSchema>;

export const getExchangeRatesInputSchema = z.object({
  baseCurrency: currencyCodeSchema,
  forceRefresh: z.boolean().default(false),
});
export type GetExchangeRatesInput = z.infer<typeof getExchangeRatesInputSchema>;

export const getExchangeRatesResultSchema = exchangeRateSnapshotSchema.extend({
  cached: z.boolean(),
  stale: z.boolean().default(false),
  complete: z.boolean(),
  missingCurrencies: z.array(currencyCodeSchema),
});
export type GetExchangeRatesResult = z.infer<
  typeof getExchangeRatesResultSchema
>;
