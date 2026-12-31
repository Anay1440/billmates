# Firestore and ledger design

The [product decisions](product.md) require precomputed balances updated transactionally. The paths and algorithms below are proposed for emulator testing.

## Collections

| Path | Purpose |
| --- | --- |
| `users/{uid}`, `profiles/{uid}` | Separate private settings from the minimal discoverable profile |
| `friendships/{pairId}` | One record per canonical pair of accounts with sender, recipient and request status. Only the recipient can accept |
| `guests/{guestId}`, `invitations/{inviteId}` | Stable guest identity and verified-email claim records. Keep invitation secrets server-side |
| `groups/{groupId}`, `groups/{groupId}/members/{personId}` | Archive state, default currency, simplification preference and membership history |
| `expenses/{expenseId}` | Scope, currency, version, status and the current split or labeled imported net amounts |
| `expenses/{expenseId}/revisions/{revisionId}` | Append-only history with actor, timestamp and changes, including deletion |
| `expenses/{expenseId}/comments/{id}`, `expenses/{expenseId}/attachments/{id}` | Discussion and metadata for private Storage objects |
| `settlements/{settlementId}` | Repayment between two people in one scope and currency, independent of expense status |
| `balances/{balanceId}` | Signed net amount per scope, currency and person |
| `pairBalances/{pairId}` | Signed bilateral amount per scope, currency and canonical pair for the unsimplified view |
| `ledgerChanges/{id}` | Server-only events for incremental history refresh, one per changed row in the same transaction. |
| `operations/{operationId}` | Actor, retry key, input digest, outcome and reversal reference |
| `rateLimits/{bucketId}` | Server-only rolling timestamps per account and per MCP grant for interactive expense creation. Bound stored timestamps to the configured window limit |
| `recurringExpenses/{id}`, `notifications/{id}` | Schedules and recipient-specific events |
| `importJobs/{importId}` | Owner-readable bounded import jobs with row plan, result IDs and import and undo cursors |
| `importActivity/{importId}` | Authorized group members can read counts and progress without downloading row plans or filenames. Only Functions can write summaries. |
| `mcpConnections/{id}`, `exchangeRates/{id}` | Restricted connection grants and shared informational rates in separate collections |

## Pictures

The web app center-crops supported image files up to 15 MB to 128 × 128 JPEG. The authenticated `setPicture` Function validates dimensions, strips EXIF/comments/trailing bytes losslessly, and uploads the thumbnail to Cloud Storage (`avatars/users/{uid}/...`, `avatars/personal/{uid}/...`, or `avatars/groups/{groupId}/...`) with an immutable cache header and download token URL. Firestore stores only the `avatarUrl` (and authoritative `avatarStoragePath` on `users`/`groups` for cleanup on replace, remove, or account deletion). Retry digests live under `users/{uid}/pictureOperations/{retryKey}` and are removed during account deletion. Original files are never uploaded.

Receipt images (JPEG, PNG, WebP) picked in the web app are resized client-side to a max long edge of 1800 px and compressed to WebP quality 80 (JPEG fallback) when smaller than the original; PDFs and GIFs are uploaded as-is.

Ledger history uses composite indexes ending in descending expenseDate or settlementDate, scoped by groupId or authorizedUids and groupId, scopeId or scopeType as applicable. Deploy the indexes before serving the new queries. The display window does not change membership or departure checks.

Friends queries pairBalances with authorizedUids containing the account UID and either personLow or personHigh matching the account or a claimed guest. Each side has its own composite index with authorizedUids. Batch 15 distinct identities per listener to stay within 30 disjunctions. Wait for all batches before showing totals and discard pairs between two identities of the same account. If an index is still building, use one authorized listener with local filtering until the next subscription. Group views retain access to the full group breakdown.

Friend lists and expense views resolve current profile pictures in batches of up to 30 visible account IDs. New friendship records and expense revisions do not copy uploaded pictures.

## History synchronization

Every logged group transaction writes an opaque event ID and server timestamp to `ledgerHeads/{groupId}`. Personal and standalone changes write `users/{uid}/ledgerHeads/{personal|friend}` for affected users, including removed standalone participants. Batch import and guest claim coalesce writes per head within each attempt. Rules allow individual reads for active members or the owning account only. No client listing or writing is allowed. Former members use their restricted callable on foreground and once per visible minute to avoid disclosing later group activity.

Only a server-confirmed token matching a complete, locally saved checkpoint younger than 89 days can skip the feed. Head commits during reconciliation queue another pass. A signal never moves a cursor. Roll out rules and all logging writers before the client. If any writer is rolled back or bypasses logging, follow the [recovery runbook](ledger-operations.md).

The web client calls `syncLedgerHistory` for the open ledger when verification is required. The Function verifies the account and checks current group access. Active members can use the group feed. Former members use a feed scoped to their authorized rows. Personal and standalone feeds are separate per account. Removing a standalone participant emits an invalidation to their previous feed without the new date. The client reads current rows through existing Security Rules. Clients cannot read or write raw events.

Each event contains the collection, row ID, ledger date, audience keys and a Firestore server timestamp. Deploy the composite index on `feeds` and `committed` and the logging writers before enabling the client cache. No historical backfill is required. An initial server read time establishes the checkpoint. Requests page in ascending commit order with the event ID breaking ties. A full page resumes after the last returned pair. A completed refresh advances to the server read time preceding the query. Repeated IDs collapse before fetching rows. Replayed commands emit no duplicate event.

The hourly `pruneLedgerChanges` job deletes up to ten batches of 500 events older than 91 days. A cursor older than 90 days triggers a bounded rebuild. Large caches return to the live period with older dates available on demand. Monitor the cleanup backlog if traffic exceeds this rate. Each mutation adds an event write and eventual cleanup. A fallback group check reads the account and group and queries the event index. The same job samples changed groups for derived balance agreement and stores progress in the server-only `maintenance/groupAudit` document. The recent window still incurs live reads.

### Automated Storage & Firestore cleanup

To stay within GCP's three free Cloud Scheduler jobs, `pruneLedgerChanges` also invokes `maybeRunDailyCleanup` gated by `maintenance/cleanupState.lastRunAtMs` so the heavier sweep runs at most once every 24 hours:

- **Abandoned uploads:** expired `stagedReceipts` (past 24h `expiresAtMs`, deleting Storage object + doc), attached `stagedReceipts` metadata older than 7 days, expired `attachmentUploadSessions` (1h grace), and `pending` attachment docs with no upload-link renewal for 24h.
- **90-day deleted record retention:** hard-deletes soft-deleted `expenses` (with `revisions`, `comments`, `attachments`, and Storage receipt objects) and soft-deleted `settlements` whose `deletedAt` is older than 90 days. Each removal checks the selected document version and invalidates cached history. The same batch queues `expenseCleanupTasks` for resumable child and file removal. Soft deletion already reversed the balance changes.
- **Former/deleted group purge:** former members can remove a group from their Former list via `dismissFormerGroup`. When `memberUids` and `activeMemberUids` are both empty (via `deleteGroup`, the last `dismissFormerGroup`, or closing the last remaining account of a deleted group), `purgeRequestedAt` is set and the daily job hard-deletes the group, its child records, receipt files, `ledgerHeads` doc, and avatar in bounded batches. Each sweep handles at most five groups and 25 expenses per group. Monitor the oldest pending purge and the age of the oldest `expenseCleanupTasks` entry.
- **Orphan Storage sweeper:** cycles through the bucket in bounded pages of 200 objects using `maintenance/cleanupState.storagePageToken`, skipping objects newer than 24 hours and deleting unreferenced files under `avatars/`, `receipts/`, and `stagedReceipts/` using O(1) owner point reads.
- **Ephemeral Firestore docs:** prunes `oauthCodes` (>1h expired), `oauthAccessTokens` (>1d expired), revoked `oauthRefreshTokens` (>30d), `mcpApprovals` (>7d expired), `notifications` (>90d), and `pictureOperations` (>30d). After 91 days, replace each ledger operation with an expired marker containing only its actor UID and status. This drops the result and undo data while preventing a late offline retry from reusing the key.

[storage.lifecycle.json](../storage.lifecycle.json) provides a bucket-level backstop (deleting `stagedReceipts/` after 3 days and aborting incomplete multipart uploads after 1 day).

## Updating balances

Use a stable group or standalone ledger ID and partition all amounts by currency. A positive net means money is owed to that person. Each expense contributes **amount paid minus assigned share**. Each repayment adds to the sender's net and subtracts from the recipient's. Imported net entries contribute their signed amounts directly.

1. Authenticate and check current scope access. Look up the actor's retry key. Return an authorized prior result for matching input and reject mismatched reuse.
2. In the transaction read the current version, group state and relevant memberships before writing. Reject stale edits. Check both previous and proposed participants to prevent removing a former member to bypass a restriction.
3. Calculate the difference between the old and new contributions. Creation starts at zero. Soft deletion ends at zero, records the actor and deletion time and keeps prior revisions. A descriptive correction has zero financial effect.
4. For new interactive expenses check [short-term limits](mcp.md#short-term-rate-limits) before writing. Commit updated rate windows, the entry, revision, changed net and bilateral amounts and operation result together. A failed transaction leaves all unchanged. Verify that deltas sum to zero in each currency. Measure the additional reads, writes and contention under concurrent requests.
5. Read current balances and a bounded page of recent activity when opening a group. Test with 5,000 historical expenses and verify that opening the group never scans them. Measure extra writes for large splits before setting participant limits.

### Itemized expenses

Each item in `splitDetails.items` stores the line total in `amountMinor`. Optional `quantity` defaults to one and must divide the line total exactly. Optional `splitDetails.adjustmentRates` records a percentage string for each percentage-based discount, tax or tip. Functions check the corresponding minor-unit amounts against the sum of line totals before applying adjustments. Older bills without rates retain fixed amounts. Unfinished editor drafts and OCR images stay on the device unless the user explicitly attaches and saves an image.

## Two views of the same ledger

If A owes B ₹500 and B owes C ₹500, the net balances are A −₹500, B ₹0 and C +₹500. Net totals alone cannot recover both original obligations. Keep the bilateral amounts when simplification is off, and derive simplified suggestions from net balances when it is on. Changing the setting must never rewrite history.

For multiple payers without explicit pair assignments, propose matching debtors to creditors in stable participant order within each expense. Persist the allocation for exact reversal. Where an imported row gives only net amounts, label any derived pairing as inferred. Never present it as an original payment.

## Membership and archive checks

- Current members can read all prior group entries. Joining creates no balance. Friendship alone grants no group access.
- On an expense involving a former member, permit descriptive corrections only. Reject changes to financial fields, soft deletion and financial undo. Separate repayments remain possible after departure in active groups.
- Enforce the departure cutoff using server commit time, never the editable expense date. Filter later revisions, comments, files and activity too. Only subsequent repayments involving the former member remain visible to them.
- The web deleteGroup command checks the active roster (including guests) and group summary in a transaction. For a sole active member, it records deletedAt and deletedBy, removes the caller from memberUids, closes membership, archives the group permanently and deletes its recurring schedules. The group ID and deleting UID identify retries. Retain historical financial records while former members keep the group. Track dismissed users for account anonymization. Dismissal hides the group and does not revoke existing row-level permissions.
- Check archive state at commit time across every entry path. While archived, permit reads and unarchiving only for group users. Block settlements, undo, edits, invitations, attachments, comments, imports and scheduled postings. Preserve history and balances. Account deletion must still anonymize retained records.
- Test direct Firestore queries under Security Rules and repeat authorization checks in Functions for privileged reads and writes. Confirm that an offline draft created before archiving cannot bypass the archive check.

### Import transactions

Each call handles up to 25 rows in one transaction. The server rechecks the importer and group, batch reads deterministic record IDs, combines net and bilateral changes per currency, and commits records, revisions, balances, job progress and the summary together. Before posting, each batch looks up active source IDs in expenses and settlements using group, status and source indexes. This prevents overlapping jobs from posting the same source twice. A skipped duplicate has no result ID and cannot undo another job’s record. The group view subscribes to summaries. Activity filters imported records before the query limit and merges summaries into the timeline. Older web-channel imports use a bounded summary lookup.

Undo follows the same transaction boundaries. It checks each recorded result against its job and group, skips deleted or subsequently edited records, reverses stored allocations and retains deletion history. It leaves membership unchanged. Interrupted undo resumes from the committed cursor.

## Financial edits and recovery

When currency changes, read all affected net and pair documents for both currencies before issuing balance writes. Reverse the previous amounts and post the new amounts in one transaction with the revision and retry receipt. Undo follows the same ordering. Each currency must balance independently.

New revision snapshots include the expense date, split details and pair allocations. Older snapshots can lack these fields. Undo retains the current date and split details where missing and can reconstruct allocations from participant amounts for ordinary splits. Historical metadata that was never stored cannot be recovered exactly.

Recheck membership when applying an undo. Bulk import undo counts skipped rows involving departed participants and preserves their balances. A receipt upload must still be pending, unexpired and authorized when finalized.
