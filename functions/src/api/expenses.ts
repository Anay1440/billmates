import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  createExpenseInputSchema,
  deleteExpenseInputSchema,
  deleteSettlementInputSchema,
  editExpenseInputSchema,
  editSettlementInputSchema,
  recordSettlementInputSchema,
  undoOperationInputSchema,
} from "@billmates/schemas";
import {
  executeCreateExpense,
  executeDeleteExpense,
  executeDeleteSettlement,
  executeEditExpense,
  executeEditSettlement,
  executeRecordSettlement,
  executeUndoOperation,
  RateLimitError,
} from "../ledger/operations";
import { parseInput, requireVerifiedUser } from "../common/auth";

const WEB_SOURCE = {
  channel: "web" as const,
  clientName: "Web",
  grantId: null,
};

export const createExpense = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  const input = parseInput(createExpenseInputSchema, request.data);

  try {
    return await executeCreateExpense({
      actorUid: actor.uid,
      rawInput: input,
      source: WEB_SOURCE,
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      throw new HttpsError("resource-exhausted", err.message, {
        retryAfterSeconds: err.retryAfterSeconds,
      });
    }
    throw err;
  }
});

export const editExpense = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  const input = parseInput(editExpenseInputSchema, request.data);

  return executeEditExpense({
    actorUid: actor.uid,
    rawInput: input,
    source: WEB_SOURCE,
  });
});

export const deleteExpense = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  const input = parseInput(deleteExpenseInputSchema, request.data);

  return executeDeleteExpense({
    actorUid: actor.uid,
    rawInput: input,
    source: WEB_SOURCE,
  });
});

export const recordSettlement = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(recordSettlementInputSchema, request.data);

    return executeRecordSettlement({
      actorUid: actor.uid,
      rawInput: input,
      source: WEB_SOURCE,
    });
  },
);

export const editSettlement = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(editSettlementInputSchema, request.data);

    return executeEditSettlement({
      actorUid: actor.uid,
      rawInput: input,
      source: WEB_SOURCE,
    });
  },
);

export const deleteSettlement = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    const input = parseInput(deleteSettlementInputSchema, request.data);

    return executeDeleteSettlement({
      actorUid: actor.uid,
      rawInput: input,
      source: WEB_SOURCE,
    });
  },
);

export const undoOperation = onCall({ invoker: "public" }, async (request) => {
  const actor = requireVerifiedUser(request);
  const input = parseInput(undoOperationInputSchema, request.data);

  return executeUndoOperation({
    actorUid: actor.uid,
    rawInput: input,
    source: WEB_SOURCE,
  });
});
