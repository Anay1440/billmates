import { z } from "zod";
import { FieldPath } from "firebase-admin/firestore";
import {
  expenseAttachmentSchema,
  receiptTargetSchema,
  type ExpenseRecord,
  type ExpenseAttachmentRecord,
} from "@billmates/schemas";
import { db } from "../../admin";
import {
  attachmentApprovalParams,
  executeDeleteAttachment,
} from "../../api/attachmentOps";
import { requestDestructiveApprovalResponse } from "../../common/mcpHelpers";
import { errResult, type McpToolContext } from "../../common/mcpTools";
import { receiptErrorResult } from "../../common/receiptErrors";

type Authorize = (
  id: string,
) => Promise<
  | { ok: true; expense: ExpenseRecord; isActiveMember: boolean }
  | { ok: false; message: string }
>;

function summary({
  attachmentId,
  expenseId,
  fileName,
  contentType,
  sizeBytes,
  status,
  updatedAt,
}: ExpenseAttachmentRecord) {
  return {
    attachmentId,
    expenseId,
    fileName,
    contentType,
    sizeBytes: sizeBytes || null,
    status,
    updatedAt,
    requiresUserAction: status === "pending",
  };
}

export function registerAttachmentTools(
  { server, grant, origin }: McpToolContext,
  authorize: Authorize,
) {
  const collection = (id: string) =>
    db.collection("expenses").doc(id).collection("attachments");
  server.registerTool(
    "list_attachments",
    {
      title: "List expense receipts",
      description:
        "List pending and ready receipt metadata. Pass nextCursor as cursor for more.",
      inputSchema: receiptTargetSchema.pick({ expenseId: true }).extend({
        limit: z.number().int().min(1).max(25).default(20),
        cursor: receiptTargetSchema.shape.attachmentId.optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ expenseId, limit, cursor }) => {
      if (!grant.scopes.includes("mcp:read"))
        return errResult("Connection lacks mcp:read permission.");
      const auth = await authorize(expenseId);
      if (!auth.ok) return errResult(auth.message);
      const ref = collection(expenseId);
      const visible = auth.isActiveMember
        ? ref
        : ref.where("authorizedUids", "array-contains", grant.uid);
      const query = visible.orderBy(FieldPath.documentId()).limit(limit + 1);
      const page = await (cursor ? query.startAfter(cursor) : query).get();
      const attachments = page.docs
        .slice(0, limit)
        .map((doc) => summary(expenseAttachmentSchema.parse(doc.data())));
      const nextCursor =
        page.size > limit ? attachments.at(-1)?.attachmentId : null;
      return {
        content: [
          {
            type: "text",
            text:
              attachments
                .map(
                  (a) => a.fileName + " (" + a.attachmentId + "): " + a.status,
                )
                .join("\n") || "No receipts.",
          },
        ],
        structuredContent: { attachments, nextCursor },
      };
    },
  );

  for (const action of [
    "get_attachment_status",
    "cancel_pending_attachment",
    "delete_attachment",
  ] as const) {
    const read = action === "get_attachment_status";
    const cancel = action === "cancel_pending_attachment";
    server.registerTool(
      action,
      {
        description: read
          ? "Check whether a receipt is pending or ready on an expense."
          : cancel
            ? "Cancel your own pending upload. Cannot remove a ready receipt."
            : "Permanently delete a ready receipt after single-use BillMates approval. Keeps the expense.",
        inputSchema: receiptTargetSchema.extend({
          approvalId: z
            .string()
            .regex(/^[^/]+$/)
            .optional(),
        }),
        annotations: { readOnlyHint: read, destructiveHint: !read },
      },
      async ({ expenseId, attachmentId, approvalId }) => {
        if (!grant.scopes.includes(read ? "mcp:read" : "mcp:write"))
          return errResult("Insufficient connection permissions.");
        const auth = await authorize(expenseId);
        if (!auth.ok) return errResult(auth.message);
        const snap = await collection(expenseId).doc(attachmentId).get();
        if (!snap.exists) return errResult("Receipt unavailable.");
        const att = expenseAttachmentSchema.parse(snap.data());
        if (!auth.isActiveMember && !att.authorizedUids.includes(grant.uid))
          return errResult("Receipt unavailable.");
        if (read)
          return {
            content: [{ type: "text", text: att.fileName + ": " + att.status }],
            structuredContent: summary(att),
          };
        if (auth.expense.scopeType === "group" && !auth.isActiveMember)
          return errResult("Only active members can manage receipts.");
        if (!cancel && att.status !== "ready")
          return errResult(
            "Use cancel_pending_attachment for a pending receipt.",
          );
        if (!cancel && !approvalId)
          return requestDestructiveApprovalResponse({
            grant,
            origin,
            action: "delete_attachment",
            targetId: attachmentId,
            expectedVersion: auth.expense.version,
            params: attachmentApprovalParams(att),
            title:
              'Delete "' +
              att.fileName +
              '" from "' +
              auth.expense.description +
              '"',
            consequences:
              "Permanently removes this receipt for everyone. The expense and balances stay unchanged.",
          });
        try {
          const result = await executeDeleteAttachment({
            actorUid: grant.uid,
            rawInput: { expenseId, attachmentId },
            mcp: cancel
              ? { action: "cancel_pending_attachment" }
              : {
                  action: "delete_attachment",
                  approvalId: approvalId!,
                  grantId: grant.grantId,
                },
          });
          return {
            content: [
              {
                type: "text",
                text: cancel ? "Pending upload cancelled." : "Receipt deleted.",
              },
            ],
            structuredContent: {
              ...result,
              expenseId,
              status: cancel ? "cancelled" : "deleted",
            },
          };
        } catch (err) {
          return receiptErrorResult(err);
        }
      },
    );
  }
}
