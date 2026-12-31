import * as fields from "../../common/mcpFields";
import { formatMinorUnits, simplifyBalances } from "@billmates/core";
import {
  balanceRecordSchema,
  expenseSchema,
  pairBalanceRecordSchema,
  settlementSchema,
  type BalanceRecord,
  type ExpenseRecord,
  type PairBalanceRecord,
  type SettlementRecord,
} from "@billmates/schemas";
import { z } from "zod";
import { db } from "../../admin";
import { fetchAuthorizedGroups, formatExpenseSummaryLine, isGroupAllowed } from "../../common/mcpHelpers";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerBalanceTools(ctx: McpToolContext): void {
  const { server, grant, origin, mcpSource, onRateLimit } = ctx;
  void origin;
  void mcpSource;
  void onRateLimit;

  // --- Read balances & activity ---
  server.registerTool(
    "get_balances",
    {
      title: "Get balances",
      description:
        "Check who owes whom by ledger and currency. Positive netMinor means the person is owed money. Negative means they owe. A positive pair amountMinor means personHigh owes personLow, and a negative value reverses that direction. Group suggestions settle the same debts.",
      inputSchema: z.object({
        groupId: fields.groupId,
        scopeType: z.enum(["group", "standalone", "all"]).default("all").describe("Filter by ledger type. Use groupId for one group."),
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      if (args.groupId && !isGroupAllowed(grant, args.groupId)) {
        return errResult("This connection is not authorized to access that group.");
      }
      if (args.scopeType === "standalone" && grant.groupAccessMode === "selected") {
        return errResult("Group-restricted connections cannot access standalone balances.");
      }

      const allowedGroups = await fetchAuthorizedGroups(grant);
      const allowedSet = new Set(allowedGroups.map((g) => g.groupId));
      if (args.groupId && !allowedSet.has(args.groupId)) {
        return errResult("Group not found or not accessible.");
      }

      const [balancesSnap, pairSnap] = await Promise.all([
        args.groupId
          ? db
              .collection("balances")
              .where("authorizedUids", "array-contains", grant.uid)
              .where("groupId", "==", args.groupId)
              .get()
          : db.collection("balances").where("authorizedUids", "array-contains", grant.uid).get(),
        args.groupId
          ? db
              .collection("pairBalances")
              .where("authorizedUids", "array-contains", grant.uid)
              .where("groupId", "==", args.groupId)
              .get()
          : db.collection("pairBalances").where("authorizedUids", "array-contains", grant.uid).get(),
      ]);

      const filterRecord = (b: { scopeType: string; groupId: string | null }) => {
        if (b.scopeType === "standalone") {
          return grant.groupAccessMode === "all" && args.scopeType !== "group";
        }
        if (args.scopeType === "standalone") return false;
        return b.groupId !== null && allowedSet.has(b.groupId);
      };

      const balances: BalanceRecord[] = balancesSnap.docs
        .map((d) => balanceRecordSchema.parse(d.data()))
        .filter(filterRecord);
      const pairBalances: PairBalanceRecord[] = pairSnap.docs
        .map((d) => pairBalanceRecordSchema.parse(d.data()))
        .filter(filterRecord);

      const byScopeCurrency = new Map<string, BalanceRecord[]>();
      for (const b of balances) {
        if (b.scopeType !== "group" || !b.groupId) continue;
        const key = `${b.groupId}::${b.currency}`;
        const list = byScopeCurrency.get(key) ?? [];
        list.push(b);
        byScopeCurrency.set(key, list);
      }

      const suggestions = Array.from(byScopeCurrency.entries()).flatMap(([key, list]) => {
        const [groupId, currency] = key.split("::") as [string, string];
        return simplifyBalances(list).map((s) => ({
          groupId,
          currency,
          ...s,
        }));
      });

      const textSummary =
        balances.filter((b) => b.netMinor !== 0).length === 0
          ? "All authorized balances are settled up."
          : balances
              .filter((b) => b.netMinor !== 0)
              .map(
                (b) =>
                  `${b.displayName} (${b.scopeType === "group" ? b.groupId : "standalone"}): ${b.netMinor > 0 ? "is owed" : "owes"} ${formatMinorUnits(Math.abs(b.netMinor), b.currency)}`,
              )
              .join("\n");

      return {
        content: [{ type: "text", text: textSummary }],
        structuredContent: { balances, pairBalances, suggestions },
      };
    },
  );

  const listExpensesHandler = async (args: {
    groupId?: string;
    scopeType?: "group" | "standalone" | "personal" | "all";
    limit: number;
  }) => {
    if (!grant.scopes.includes("mcp:read")) {
      return errResult("Connection lacks mcp:read permission.");
    }
    if (args.groupId && !isGroupAllowed(grant, args.groupId)) {
      return errResult("This connection is not authorized to access that group.");
    }
    const requestedScope = args.scopeType ?? "all";
    if (
      grant.groupAccessMode === "selected" &&
      (requestedScope === "personal" || requestedScope === "standalone")
    ) {
      return errResult("Group-restricted connections cannot access personal or standalone expenses.");
    }

    const allowedGroups = await fetchAuthorizedGroups(grant);
    const allowedSet = new Set(allowedGroups.map((g) => g.groupId));
    const groupById = new Map(allowedGroups.map((g) => [g.groupId, g]));
    if (args.groupId && !allowedSet.has(args.groupId)) {
      return errResult("Group not found or not accessible.");
    }

    let snap;
    if (args.groupId) {
      const targetGroup = groupById.get(args.groupId)!;
      const isActive = (targetGroup.activeMemberUids ?? targetGroup.memberUids).includes(grant.uid);
      snap = isActive
        ? await db
            .collection("expenses")
            .where("groupId", "==", args.groupId)
            .orderBy("createdAt", "desc")
            .limit(args.limit)
            .get()
        : await db
            .collection("expenses")
            .where("authorizedUids", "array-contains", grant.uid)
            .where("groupId", "==", args.groupId)
            .orderBy("createdAt", "desc")
            .limit(args.limit)
            .get();
    } else if (requestedScope !== "all") {
      snap = await db
        .collection("expenses")
        .where("authorizedUids", "array-contains", grant.uid)
        .where("scopeType", "==", requestedScope)
        .orderBy("createdAt", "desc")
        .limit(args.limit)
        .get();
    } else {
      snap = await db
        .collection("expenses")
        .where("authorizedUids", "array-contains", grant.uid)
        .orderBy("createdAt", "desc")
        .limit(args.limit)
        .get();
    }

    const expenses: ExpenseRecord[] = snap.docs
      .map((d) => expenseSchema.parse(d.data()))
      .filter((e) => {
        if (e.scopeType === "group") {
          return e.groupId !== null && allowedSet.has(e.groupId);
        }
        return grant.groupAccessMode === "all";
      });

    const summary =
      expenses.length === 0 ? "No recorded expenses yet." : expenses.map(formatExpenseSummaryLine).join("\n");

    return {
      content: [{ type: "text" as const, text: summary }],
      structuredContent: { expenses },
    };
  };

  server.registerTool(
    "list_expenses",
    {
      title: "List recent expenses",
      description:
        "Find recent expenses by groupId or scope, newest created first. Use expenseId and version for edits. Check status for deleted entries. Limited to 50, without pagination.",
      inputSchema: z.object({
        groupId: fields.groupId,
        scopeType: z.enum(["group", "standalone", "personal", "all"]).default("all").describe("Filter by ledger type. Use groupId for one group."),
        limit: z.number().int().min(1).max(50).default(20).describe("Maximum records to request before access filtering."),
      }),
      annotations: fields.read,
    },
    listExpensesHandler,
  );

  server.registerTool(
    "list_recent",
    {
      title: "List recent activity",
      description:
        "Review recent expenses and repayments in separate lists, optionally for one group. The limit applies to each list. Check entry status before summarizing.",
      inputSchema: z.object({
        groupId: fields.groupId,
        limit: z.number().int().min(1).max(50).default(20).describe("Maximum records to request before access filtering."),
      }),
      annotations: fields.read,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:read")) {
        return errResult("Connection lacks mcp:read permission.");
      }
      if (args.groupId && !isGroupAllowed(grant, args.groupId)) {
        return errResult("This connection is not authorized to access that group.");
      }
      const allowedGroups = await fetchAuthorizedGroups(grant);
      const allowedSet = new Set(allowedGroups.map((g) => g.groupId));
      if (args.groupId && !allowedSet.has(args.groupId)) {
        return errResult("Group not found or not accessible.");
      }

      const [expRes, setSnap] = await Promise.all([
        listExpensesHandler({
          groupId: args.groupId,
          scopeType: "all",
          limit: args.limit,
        }),
        args.groupId
          ? db
              .collection("settlements")
              .where("authorizedUids", "array-contains", grant.uid)
              .where("groupId", "==", args.groupId)
              .orderBy("createdAt", "desc")
              .limit(args.limit)
              .get()
          : db
              .collection("settlements")
              .where("authorizedUids", "array-contains", grant.uid)
              .orderBy("createdAt", "desc")
              .limit(args.limit)
              .get(),
      ]);

      const settlements: SettlementRecord[] = setSnap.docs
        .map((d) => settlementSchema.parse(d.data()))
        .filter((s) =>
          s.scopeType === "group"
            ? s.groupId !== null && allowedSet.has(s.groupId)
            : grant.groupAccessMode === "all",
        );

      const expenses =
        "structuredContent" in expRes && expRes.structuredContent
          ? (expRes.structuredContent as { expenses: ExpenseRecord[] }).expenses
          : [];

      const lines = [
        ...expenses.map(formatExpenseSummaryLine),
        ...settlements.map(
          (s) =>
            `Repayment${s.status === "deleted" ? " [deleted]" : ""}: ${s.fromName} paid ${s.toName} ${formatMinorUnits(s.amountMinor, s.currency)} (${s.groupName ?? "Standalone"})`,
        ),
      ];

      return {
        content: [{ type: "text", text: lines.join("\n") || "No recent activity." }],
        structuredContent: { expenses, settlements },
      };
    },
  );
}
