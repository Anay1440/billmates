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
import { errResult, parseAmountField, type McpToolContext } from "../../common/mcpTools";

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
        "Record a repayment between two people in a group or standalone. Asks if multiple currencies have open balances.",
      inputSchema: z.object({
        scopeType: z.enum(["group", "standalone"]).default("group"),
        groupId: z.string().optional(),
        groupName: z.string().optional(),
        fromPersonId: z.string().optional(),
        fromName: z.string().optional(),
        toPersonId: z.string().optional(),
        toName: z.string().optional(),
        amountMinor: z.number().int().min(1).optional(),
        amount: z.union([z.number().positive(), z.string().min(1)]).optional(),
        currency: currencyCodeSchema.optional(),
        note: z.string().max(160).optional(),
        retryKey: z.string().min(1).max(128).optional(),
      }),
      annotations: { readOnlyHint: false, idempotentHint: true },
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
          content: [{ type: "text", text: result.receiptText }],
          structuredContent: result,
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not record repayment.");
      }
    },
  );

  registerUndoTool(ctx);
}
