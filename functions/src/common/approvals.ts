import { createHash, randomUUID } from "node:crypto";
import { HttpsError } from "firebase-functions/v2/https";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import {
  mcpApprovalRecordSchema,
  type McpApprovalAction,
  type McpApprovalRecord,
} from "@billmates/schemas";
import { db } from "../admin";

const APPROVAL_TTL_MS = 15 * 60_000;

export function buildApprovalParamsDigest(params: unknown): string {
  return createHash("sha256").update(JSON.stringify(params)).digest("hex");
}

export async function createPendingMcpApproval(args: {
  uid: string;
  grantId: string;
  clientName: string;
  action: McpApprovalAction;
  targetId: string;
  expectedVersion: number | null;
  paramsDigest: string;
  title: string;
  consequences: string;
}): Promise<McpApprovalRecord> {
  const nowMs = Date.now();
  const approvalId = `appr_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const record = mcpApprovalRecordSchema.parse({
    approvalId,
    uid: args.uid,
    grantId: args.grantId,
    clientName: args.clientName,
    action: args.action,
    targetId: args.targetId,
    expectedVersion: args.expectedVersion,
    paramsDigest: args.paramsDigest,
    title: args.title,
    consequences: args.consequences,
    status: "pending",
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + APPROVAL_TTL_MS).toISOString(),
    approvedAt: null,
    consumedAt: null,
  });

  await db.collection("mcpApprovals").doc(approvalId).set(record);
  return record;
}

export async function verifyMcpApprovalInTx(args: {
  tx: Transaction;
  approvalId: string;
  uid: string;
  grantId: string;
  action: McpApprovalAction;
  targetId: string;
  expectedVersion: number | null;
  paramsDigest: string;
}): Promise<DocumentReference> {
  const ref = db.collection("mcpApprovals").doc(args.approvalId);
  const snap = await args.tx.get(ref);
  if (!snap.exists) {
    throw new HttpsError(
      "permission-denied",
      "Destructive action approval not found.",
    );
  }
  const approval = mcpApprovalRecordSchema.parse(snap.data());
  if (approval.uid !== args.uid || approval.grantId !== args.grantId) {
    throw new HttpsError(
      "permission-denied",
      "This approval does not belong to the active user and connection.",
    );
  }
  if (
    approval.action !== args.action ||
    approval.targetId !== args.targetId ||
    approval.expectedVersion !== args.expectedVersion ||
    approval.paramsDigest !== args.paramsDigest
  ) {
    throw new HttpsError(
      "failed-precondition",
      "This approval does not match the requested target, version or parameters.",
    );
  }
  if (approval.status === "consumed") {
    throw new HttpsError(
      "failed-precondition",
      "This approval has already been used.",
    );
  }
  if (approval.status !== "approved") {
    throw new HttpsError(
      "permission-denied",
      "Approve this action in BillMates before retrying.",
    );
  }
  if (Date.parse(approval.expiresAt) <= Date.now()) {
    throw new HttpsError(
      "deadline-exceeded",
      "This approval has expired. Request a new confirmation.",
    );
  }

  return ref;
}

export function markMcpApprovalConsumed(
  tx: Transaction,
  ref: DocumentReference,
  nowIso: string,
): void {
  tx.update(ref, {
    status: "consumed",
    consumedAt: nowIso,
  });
}

export async function consumeMcpApprovalInTx(args: {
  tx: Transaction;
  approvalId: string;
  uid: string;
  grantId: string;
  action: McpApprovalAction;
  targetId: string;
  expectedVersion: number | null;
  paramsDigest: string;
  nowIso: string;
}): Promise<void> {
  const ref = await verifyMcpApprovalInTx(args);
  markMcpApprovalConsumed(args.tx, ref, args.nowIso);
}
