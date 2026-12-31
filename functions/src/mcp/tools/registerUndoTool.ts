import * as fields from "../../common/mcpFields";
import { expenseSchema, settlementSchema } from "@billmates/schemas";
import { z } from "zod";
import { db } from "../../admin";
import { executeUndoOperation } from "../../ledger/operations";
import { loadAuthorizedGroup, isGroupAllowed, requestDestructiveApprovalResponse } from "../../common/mcpHelpers";
import { errResult, type McpToolContext } from "../../common/mcpTools";

export function registerUndoTool(ctx: McpToolContext) {
  const { server, grant, origin, mcpSource } = ctx;
  server.registerTool(
    "undo",
    {
      title: "Undo an operation",
      description:
        "Reverse one of the signed-in user's expense or repayment operations using its operationId. Reversing a creation or repayment requires BillMates approval. Later edits can block undo.",
      inputSchema: z.object({
        operationId: z.string().min(1).describe("Original operationId from the write result, distinct from expenseId or settlementId."),
        approvalId: fields.approvalId,
        retryKey: fields.retryKey,
      }),
      annotations: fields.change,
    },
    async (args) => {
      if (!grant.scopes.includes("mcp:write")) {
        return errResult("Connection lacks mcp:write permission.");
      }

      const opSnap = await db.collection("operations").doc(args.operationId).get();
      if (!opSnap.exists || opSnap.get("status") === "expired") return errResult("Operation not found.");
      const opData = opSnap.data() as Record<string, unknown>;
      if (opData.actorUid !== grant.uid) {
        return errResult("You can only undo your own operations.");
      }
      const opKind = String(opData.opKind ?? "create_expense");
      const targetId = String(opData.targetId ?? "");

      // Check group scope restrictions on the target before requesting approval or executing.
      if (opKind === "record_settlement") {
        const setSnap = await db.collection("settlements").doc(targetId).get();
        if (!setSnap.exists) return errResult("Undo target unavailable.");
        {
          const s = settlementSchema.parse(setSnap.data());
          if (s.scopeType === "group") {
            if (
              !s.groupId ||
              !isGroupAllowed(grant, s.groupId) ||
              !(await loadAuthorizedGroup(grant, { groupId: s.groupId })).ok
            ) {
              return errResult("This connection is not authorized to undo operations in that group.");
            }
          } else if (grant.groupAccessMode === "selected") {
            return errResult("Group-restricted connections cannot undo standalone operations.");
          }
        }
      } else {
        const expSnap = await db.collection("expenses").doc(targetId).get();
        if (!expSnap.exists) return errResult("Undo target unavailable.");
        {
          const e = expenseSchema.parse(expSnap.data());
          if (e.scopeType === "group") {
            if (
              !e.groupId ||
              !isGroupAllowed(grant, e.groupId) ||
              !(await loadAuthorizedGroup(grant, { groupId: e.groupId })).ok
            ) {
              return errResult("This connection is not authorized to undo operations in that group.");
            }
          } else if (grant.groupAccessMode === "selected") {
            return errResult("Group-restricted connections cannot undo personal or standalone operations.");
          }
        }
      }

      if (typeof opData.undoneByOperationId === "string" && opData.undoResult) {
        const prior = opData.undoResult as { receiptText?: string };
        return {
          content: [{ type: "text", text: prior.receiptText ?? "Already undone." }],
          structuredContent: {
            ...(opData.undoResult as Record<string, unknown>),
            replayed: true,
          },
        };
      }

      const isDestructiveUndo = opKind === "create_expense" || opKind === "record_settlement";
      if (isDestructiveUndo && !args.approvalId) {
        const expectedVersion =
          opKind === "create_expense" && typeof opData.resultingVersion === "number"
            ? opData.resultingVersion
            : null;
        return requestDestructiveApprovalResponse({
          origin,
          grant,
          action: "undo",
          targetId: args.operationId,
          expectedVersion,
          params: { operationId: args.operationId },
          title: `Undo ${opKind.replace("_", " ")} (${args.operationId})`,
          consequences: "This reverses the recorded entry and restores balances to their prior state.",
        });
      }

      try {
        const result = await executeUndoOperation({
          actorUid: grant.uid,
          rawInput: {
            operationId: args.operationId,
            retryKey: args.retryKey,
          },
          source: mcpSource,
          approvalId: args.approvalId,
        });
        return {
          content: [{ type: "text", text: result.receiptText }],
          structuredContent: result,
        };
      } catch (err) {
        return errResult(err instanceof Error ? err.message : "Could not undo operation.");
      }
    },
  );
}
