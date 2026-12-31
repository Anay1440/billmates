import * as fields from "../../common/mcpFields";
import { canonicalPairKey } from "@billmates/core";
import { currencyCodeSchema, pairBalanceRecordSchema } from "@billmates/schemas";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../../admin";
import { executeRecordSettlement } from "../../ledger/operations";
import {
  loadAuthorizedGroup,
  loadStandaloneContacts,
  resolvePersonReference,
  type NamedEntity,
} from "../../common/mcpHelpers";
import { registerUndoTool } from "./registerUndoTool";
import { errResult, ledgerReceipt, parseAmountField, type McpToolContext } from "../../common/mcpTools";

export function registerSettlementAndUndoTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin;
  void mcpSource;
  void onRateLimit;

  // --- Repayments & Undo ---
  server.registerTool(
    "record_settlement",
    {
      title: "Record a repayment",
      description:
        "Record a repayment already made by or to the signed-in user. Supply the recipient and amount or amountMinor. Ask which currency if several are open. This changes ledger balances without moving money.",
      inputSchema: z.object({
        scopeType: z.enum(["group", "standalone"]).default("group").describe("Choose group with groupId or groupName, or standalone for a direct repayment."),
        ...fields.groupTarget,
        fromPersonId: z.string().optional().describe("Person who paid. Defaults to the signed-in user."),
        fromName: z.string().optional().describe("Payer name or @username instead of fromPersonId."),
        toPersonId: z.string().optional().describe("Who received the repayment. Supply this or toName."),
        toName: z.string().optional().describe("Recipient name, @username or 'me' instead of toPersonId."),
        amountMinor: fields.amountMinor,
        amount: fields.amount,
        currency: currencyCodeSchema.optional().describe("Use the original repayment currency. Omit to infer a single open currency or use the ledger default."),
        note: z.string().max(160).optional().describe("Optional note recorded with the repayment."),
        retryKey: fields.retryKey,
      }),
      annotations: fields.append,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }
      if (args.scopeType === "standalone" && grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot record standalone repayments.");
      }

      let groupId: string | undefined;
      let groupDefaultCurrency: string | undefined;
      let peoplePool: NamedEntity[] = [];

      if (args.scopeType === "group") {
        const resolved = await loadAuthorizedGroup(grant, {
          groupId: args.groupId,
          groupName: args.groupName,
        });
        if (!resolved.ok) return errResult(resolved.message);
        groupId = resolved.group.groupId;
        groupDefaultCurrency = resolved.group.defaultCurrency;
        peoplePool = resolved.allMembers.map((m) => ({
          personId: m.personId,
          uid: m.uid,
          displayName: m.displayName,
          username: m.username,
        }));
      } else {
        const contacts = await loadStandaloneContacts(grant.uid);
        peoplePool = contacts.people;
      }

      const fromRes = args.fromPersonId
        ? { ok: true as const, personId: args.fromPersonId }
        : args.fromName
          ? (() => {
              const r = resolvePersonReference(args.fromName, grant.uid, peoplePool);
              return r.ok ? { ok: true as const, personId: r.person.personId } : r;
            })()
          : { ok: true as const, personId: grant.uid };
      if (!fromRes.ok) return errResult(fromRes.message);

      const toRes = args.toPersonId
        ? { ok: true as const, personId: args.toPersonId }
        : args.toName
          ? (() => {
              const r = resolvePersonReference(args.toName, grant.uid, peoplePool);
              return r.ok ? { ok: true as const, personId: r.person.personId } : r;
            })()
          : { ok: false as const, message: "Specify the repayment recipient." };
      if (!toRes.ok) return errResult(toRes.message);

      let effectiveCurrency = args.currency;
      if (!effectiveCurrency) {
        const { pairKey } = canonicalPairKey(fromRes.personId, toRes.personId);
        const pairQuery =
          args.scopeType === "group" && groupId
            ? db
                .collection("pairBalances")
                .where("groupId", "==", groupId)
                .where("personLow", "==", canonicalPairKey(fromRes.personId, toRes.personId).personLow)
                .where("personHigh", "==", canonicalPairKey(fromRes.personId, toRes.personId).personHigh)
            : db.collection("pairBalances").where("scopeId", "==", `standalone_${pairKey}`);

        const pairSnap = await pairQuery.get();
        const openCurrencies = Array.from(
          new Set(
            pairSnap.docs
              .map((d) => pairBalanceRecordSchema.parse(d.data()))
              .filter((p) => p.amountMinor !== 0)
              .map((p) => p.currency),
          ),
        );
        if (openCurrencies.length > 1) {
          return errResult(
            `Multiple currencies have balances between these people (${openCurrencies.join(", ")}). Ask which currency to settle before saving.`,
          );
        }
        if (openCurrencies.length === 1) {
          effectiveCurrency = openCurrencies[0]!;
        } else {
          const userSnap = await db.collection("users").doc(grant.uid).get();
          effectiveCurrency = (groupDefaultCurrency ??
            userSnap.data()?.defaultCurrency) as typeof effectiveCurrency;
        }
      }

      if (!effectiveCurrency) {
        return errResult("Specify a currency for this repayment.");
      }

      const amountMinor = parseAmountField(args.amountMinor, args.amount, effectiveCurrency);
      if (!amountMinor) {
        return errResult(`Provide a valid positive repayment amount in ${effectiveCurrency}.`);
      }

      try {
        const result = await executeRecordSettlement({
          actorUid: grant.uid,
          rawInput: {
            scopeType: args.scopeType,
            groupId,
            fromPersonId: fromRes.personId,
            toPersonId: toRes.personId,
            amountMinor,
            currency: effectiveCurrency,
            note: args.note,
            retryKey: args.retryKey ?? randomUUID(),
          },
          source: mcpSource,
        });
        return {
          content: [{ type: "text", text: ledgerReceipt(result) }],
          structuredContent: result,
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not record repayment.");
      }
    },
  );

  registerUndoTool(ctx);
}
