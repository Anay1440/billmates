import { Send } from "lucide-react";
import { IconButton } from "../common/ActionButton";
import type { ExpenseDetailModalModel } from "./useExpenseDetailModalModel";

export function ExpenseReceipts({ model }: { model: ExpenseDetailModalModel }) {
  const {
    comments,
    commentBody,
    setCommentBody,
    commentBusy,
    commentError,
    canModify,
    personLabelCapital,
    handleAddComment,
  } = model;
  return (
    <>
      {comments.length === 0 ? (
        <p className="text-xs text-[var(--bm-text-muted)]">No comments yet.</p>
      ) : (
        <ul className="space-y-2">
          {comments.map((cmt) => (
            <li
              key={cmt.commentId}
              className="rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>{personLabelCapital(cmt.authorId, cmt.authorName)}</span>
                <span className="text-[var(--bm-text-muted)]">
                  {new Date(cmt.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-[var(--bm-text)]">{cmt.body}</p>
            </li>
          ))}
        </ul>
      )}
      {canModify ? (
        <form onSubmit={handleAddComment} className="mt-2.5 flex gap-2">
          <input
            autoComplete="off"
            type="search"
            maxLength={2000}
            aria-label="Add a comment"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Write a note or question…"
            className="flex-1 rounded-xl border border-[var(--bm-border)] bg-[var(--bm-surface)] px-3 py-2 text-xs"
          />
          <IconButton
            type="submit"
            label="Post"
            icon={Send}
            size={15}
            variant="primary"
            disabled={!commentBody.trim()}
            loading={commentBusy}
          />
        </form>
      ) : null}
      {commentError ? (
        <p role="alert" className="mt-1 text-xs text-[var(--bm-negative)]">
          {commentError}
        </p>
      ) : null}
    </>
  );
}
