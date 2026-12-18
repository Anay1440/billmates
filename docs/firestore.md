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
| `operations/{operationId}` | Actor, retry key, input digest, outcome and reversal reference |
| `rateLimits/{bucketId}` | Server-only rolling timestamps per account and per MCP grant for interactive expense creation. Bound stored timestamps to the configured window limit |
| `recurringExpenses/{id}`, `notifications/{id}` | Schedules and recipient-specific events |
| `mcpConnections/{id}`, `exchangeRates/{id}` | Restricted connection grants and shared informational rates in separate collections |

## Updating balances

Use a stable group or standalone ledger ID and partition all amounts by currency. A positive net means money is owed to that person. Each expense contributes **amount paid minus assigned share**. Each repayment adds to the sender's net and subtracts from the recipient's. Imported net entries contribute their signed amounts directly.

1. Authenticate and check current scope access. Look up the actor's retry key. Return an authorized prior result for matching input and reject mismatched reuse.
2. In the transaction read the current version, group state and relevant memberships before writing. Reject stale edits. Check both previous and proposed participants to prevent removing a former member to bypass a restriction.
3. Calculate the difference between the old and new contributions. Creation starts at zero. Soft deletion ends at zero, records the actor and deletion time and keeps prior revisions. A descriptive correction has zero financial effect.
4. For new interactive expenses check [short-term limits](mcp.md#short-term-rate-limits) before writing. Commit updated rate windows, the entry, revision, changed net and bilateral amounts and operation result together. A failed transaction leaves all unchanged. Verify that deltas sum to zero in each currency. Measure the additional reads, writes and contention under concurrent requests.
5. Read current balances and a bounded page of recent activity when opening a group. Test with 5,000 historical expenses and verify that opening the group never scans them. Measure extra writes for large splits before setting participant limits.

## Two views of the same ledger

If A owes B ₹500 and B owes C ₹500, the net balances are A −₹500, B ₹0 and C +₹500. Net totals alone cannot recover both original obligations. Keep the bilateral amounts when simplification is off, and derive simplified suggestions from net balances when it is on. Changing the setting must never rewrite history.

For multiple payers without explicit pair assignments, propose matching debtors to creditors in stable participant order within each expense. Persist the allocation for exact reversal. Where an imported row gives only net amounts, label any derived pairing as inferred. Never present it as an original payment.

## Membership and archive checks

- Current members can read all prior group entries. Joining creates no balance. Friendship alone grants no group access.
- On an expense involving a former member, permit descriptive corrections only. Reject changes to financial fields, soft deletion and financial undo. Separate repayments remain possible after departure in active groups.
- Enforce the departure cutoff using server commit time, never the editable expense date. Filter later revisions, comments, files and activity too. Only subsequent repayments involving the former member remain visible to them.
- Check archive state at commit time across every entry path. While archived, permit reads and unarchiving only for group users. Block settlements, undo, edits, invitations, attachments, comments, imports and scheduled postings. Preserve history and balances. Account deletion must still anonymize retained records.
- Test direct Firestore queries under Security Rules and repeat authorization checks in Functions for privileged reads and writes. Confirm that an offline draft created before archiving cannot bypass the archive check.
