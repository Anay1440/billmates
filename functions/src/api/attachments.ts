import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import {
  ALLOWED_ATTACHMENT_CONTENT_TYPES,
  expenseAttachmentSchema,
  expenseSchema,
  groupSummarySchema,
} from "@billmates/schemas";
import { adminAuth, db, getReceiptBucket } from "../admin";
import { errorInfo, logger } from "../common/logger";
import { isGroupAllowed } from "../common/mcpHelpers";
import { verifyMcpAccessTokenWithFirestore } from "../mcp/oauthVerify";
import type { VerifiedMcpGrant } from "../common/oauthHelpers";
import { requireVerifiedUser } from "../common/auth";
import {
  commitAttachmentBytes,
  executeCreateAttachmentUpload,
  executeDeleteAttachment,
} from "./attachmentOps";

export {
  verifyFileMagicBytes,
  isTrustedRemoteFileUrl,
  decodeBase64Attachment,
} from "../common/attachmentValidation";
export {
  executeCreateAttachmentUpload,
  commitAttachmentBytes,
  ingestTrustedFileReference,
  executeDeleteAttachment,
} from "./attachmentOps";
export {
  executeStageReceipt,
  attachStagedReceipt,
} from "./stagedReceipts";
export { ingestInlineBase64Attachment } from "./inlineReceipt";

export const createAttachmentUpload = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeCreateAttachmentUpload({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const deleteAttachment = onCall(
  { invoker: "public" },
  async (request) => {
    const actor = requireVerifiedUser(request);
    return executeDeleteAttachment({
      actorUid: actor.uid,
      rawInput: request.data,
    });
  },
);

export const attachments = onRequest(
  { invoker: "public" },
  async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Upload-Token",
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";
    if (!bearer) {
      res.status(401).json({ error: "Missing Authorization Bearer token." });
      return;
    }

    const path = req.path.replace(/\/+$/, "");
    logger.info("attachments.request", { method: req.method, path });

    if (req.method === "POST" && path === "/api/attachments/upload") {
      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(bearer);
      } catch {
        res.status(401).json({ error: "Invalid Firebase ID token." });
        return;
      }
      if (decoded.email_verified !== true) {
        res.status(403).json({ error: "Verify your email address first." });
        return;
      }

      const uploadToken =
        (typeof req.query.token === "string" ? req.query.token : undefined) ||
        (typeof req.headers["x-upload-token"] === "string"
          ? req.headers["x-upload-token"]
          : undefined);
      if (!uploadToken) {
        res.status(400).json({ error: "Missing upload token." });
        return;
      }

      const bytes = Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.isBuffer(req.body)
          ? req.body
          : typeof req.body === "string"
            ? Buffer.from(req.body, "binary")
            : Buffer.alloc(0);

      try {
        const attachment = await commitAttachmentBytes({
          uid: decoded.uid,
          uploadToken,
          bytes,
          contentType:
            typeof req.headers["content-type"] === "string"
              ? req.headers["content-type"]
              : undefined,
        });
        res.status(200).json({ attachment });
        logger.info("attachments.upload_succeeded", {
          uid: decoded.uid,
          expenseId: attachment.expenseId,
          attachmentId: attachment.attachmentId,
          sizeBytes: attachment.sizeBytes,
        });
      } catch (err) {
        logger.warn("attachments.upload_failed", {
          uid: decoded.uid,
          error: errorInfo(err),
        });
        if (err instanceof HttpsError) {
          const status =
            err.code === "permission-denied"
              ? 403
              : err.code === "not-found"
                ? 404
                : err.code === "failed-precondition"
                  ? 409
                  : err.code === "deadline-exceeded"
                    ? 410
                    : 400;
          res.status(status).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: "Could not save receipt upload." });
      }
      return;
    }

    const downloadMatch = /^\/api\/attachments\/([^/]+)\/([^/]+)$/.exec(path);
    if (req.method === "GET" && downloadMatch) {
      const expenseId = decodeURIComponent(downloadMatch[1]!);
      const attachmentId = decodeURIComponent(downloadMatch[2]!);

      let uid: string;
      let mcpGrant: VerifiedMcpGrant | null = null;

      if (bearer.startsWith("bm_at_")) {
        const verified = await verifyMcpAccessTokenWithFirestore(bearer, db);
        if (!verified.ok || !verified.grant.scopes.includes("mcp:read")) {
          res.status(401).json({ error: "Invalid or unauthorized MCP token." });
          return;
        }
        mcpGrant = verified.grant;
        uid = mcpGrant.uid;
      } else {
        try {
          const decoded = await adminAuth.verifyIdToken(bearer);
          if (decoded.email_verified !== true) {
            res.status(403).json({ error: "Verify your email address first." });
            return;
          }
          uid = decoded.uid;
        } catch {
          res.status(401).json({ error: "Invalid Firebase ID token." });
          return;
        }
      }

      const userSnap = await db.collection("users").doc(uid).get();
      if (userSnap.data()?.accountStatus === "closing") {
        res.status(403).json({ error: "Account is closing." });
        return;
      }

      const expenseRef = db.collection("expenses").doc(expenseId);
      const [expenseSnap, attSnap] = await Promise.all([
        expenseRef.get(),
        expenseRef.collection("attachments").doc(attachmentId).get(),
      ]);
      if (!expenseSnap.exists || !attSnap.exists) {
        res.status(404).json({ error: "Receipt not found." });
        return;
      }
      const expense = expenseSchema.parse(expenseSnap.data());
      const attachment = expenseAttachmentSchema.parse(attSnap.data());
      if (attachment.status !== "ready") {
        res.status(409).json({ error: "Attachment pending upload." });
        return;
      }

      if (mcpGrant) {
        if (expense.scopeType === "group") {
          if (!expense.groupId || !isGroupAllowed(mcpGrant, expense.groupId)) {
            res.status(403).json({
              error: "Connection is not authorized for this group.",
            });
            return;
          }
        } else if (mcpGrant.groupAccessMode === "selected") {
          res.status(403).json({
            error: "Group-restricted connection cannot read this receipt.",
          });
          return;
        }
      }

      let allowed = attachment.authorizedUids.includes(uid);
      if (!allowed && expense.scopeType === "group" && expense.groupId) {
        const gSnap = await db.collection("groups").doc(expense.groupId).get();
        if (gSnap.exists) {
          const group = groupSummarySchema.parse({
            ...gSnap.data(),
            groupId: gSnap.id,
          });
          const activeUids = group.activeMemberUids ?? group.memberUids;
          if (activeUids.includes(uid)) {
            allowed = true;
          }
        }
      }
      if (!allowed) {
        res.status(403).json({ error: "Access denied." });
        return;
      }

      try {
        const [buffer] = await getReceiptBucket()
          .file(attachment.storagePath)
          .download();
        res.set("Content-Type", attachment.contentType);
        res.set(
          "Content-Disposition",
          `inline; filename="${attachment.fileName.replace(/"/g, "")}"`,
        );
        res.set("Cache-Control", "private, max-age=300");
        res.status(200).send(buffer);
      } catch (err) {
        logger.warn("attachments.download_missing", {
          expenseId,
          attachmentId,
          uid,
          error: errorInfo(err),
        });
        res.status(404).json({ error: "Receipt file missing from storage." });
      }
      return;
    }

    res.status(404).json({ error: "Not found." });
  },
);

export { ALLOWED_ATTACHMENT_CONTENT_TYPES };
