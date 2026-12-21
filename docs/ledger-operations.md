# Ledger operations and recovery

## What has been verified

Repository review and synthetic local tests cover the code paths below. No production console, IAM policy, alert destination, billing account, deployment or backup was inspected or changed. The [deployment guide](deployment.md) records Mumbai, an INR 100 monthly budget with 50%, 90% and 100% alerts, a dedicated runtime account and a separate deployer. Confirm each against the live project before launch.

**P0 release gates.** Establish a recovery point and a tested restore path. Record backup schedules, last successful backup, retention, location, PITR status and earliest usable time, reader and restore permissions, and separate receipt storage protection. Agree acceptable data loss and downtime with the owner. Rehearse on an isolated synthetic database, measure both, and document the result. Check access isolation and sign-out on real devices. Treat any unexplained audit mismatch as a release blocker.

**P1 operations.** Confirm billing recipients, scheduler failure notifications, alert routing and restricted log access. Revalidate runtime database, Auth, push and bucket grants. Verify the deployment account's project-level Cloud Run policy role against [deployment](deployment.md). Keep it off the runtime identity. Review service invokers after each release, especially that web commands verify callers internally and only authorized scheduler identities can run jobs. Obtain owner authorization for paid backup policies or IAM changes.

## Read-only verification

Use an operator environment with read-only database access. Keep group and person IDs out of public tickets, CI and shared terminal transcripts. The commands below target the synthetic emulator. Replace the example IDs with fixture IDs. Omit the currency for all currencies.

~~~powershell
$env:GCLOUD_PROJECT = "demo-billmates"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
pnpm --filter @billmates/functions run audit group GROUP_ID INR
pnpm --filter @billmates/functions run audit pair PERSON_A PERSON_B
~~~

The operator tool has no deployed HTTP route. It scans 100 documents per page in one read-only transaction. A currency filter narrows computation, not the reads. Group scans cover current expenses, repayments, net and pair documents. Pair scans include expenses indexed against the first canonical person, then filter to shared standalone expenses and apply only the selected bilateral allocation. This can read unrelated history and belongs outside user requests. Use stable participant IDs, including guest IDs. Personal entries have no shared balance.

Only active rows contribute. Ordinary expenses independently validate amounts paid and owed. Imported net entries use signed allocations. Stored bilateral allocations must explain each participant's net. Legacy ordinary entries without allocations use the deterministic split calculation. Repayments credit the sender. The audit compares independently accumulated residuals in integer minor units per currency. It shares the validated core arithmetic with mutations, so a shared calculation defect still requires independent fixtures. An audit cannot prove the completeness of missing source documents, revisions or identity indexes.

Only an **ok** report is a pass. **projection** counts person and currency keys where stored pair totals disagree with stored nets. **nets** and **pairs** count keys that differ from the reconstructed books. **invalid** counts malformed or inconsistent documents. A missing scope, timeout or incomplete read needs investigation. Retry snapshot failures from the beginning. For scopes too large for one transaction, plan a reviewed offline audit on a consistent isolated copy. No audit performs repairs.

The existing hourly cleanup job also checks up to five changed groups in commit-time and ID order, advancing a private checkpoint after each report. It reads derived documents only. More than 300 returns **oversize** after the crossing page. Schedule a manual deep audit for these and for anomalies. This sample covers groups changed since rollout. It cannot certify untouched legacy groups, standalone pairs or groups modified only by an administrative balance write.

## Response procedure

1. Record incident time, affected scopes, last known good release, earliest suspect write, scheduler state and available recovery point. Restrict case data. Disable automatic releases and cancel pending deployment as in [release recovery](release.md#recovery).
2. For suspected corruption, stop affected writers including web, MCP, recurring jobs and imports using an owner-approved maintenance deployment. Pause pruning if evidence might expire. Verify denial with synthetic requests. Client Security Rules alone cannot stop Admin SDK writers. Preserve operation receipts, import checkpoints, revisions and logs.
3. **Accidental expense deletion** — use version-checked undo if permitted. Check the new revision, net and pair effects. Never change a deletion flag by hand.
4. **Failed import** — inspect committed job position, recorded result IDs and skipped rows. Resume with the existing job. For reversal use its normal undo, review later edits and skipped rows, then reconcile each currency.
5. **Incorrect balances or corrupted history** — capture a read-only report. Compare revisions, active records, retries, guest aliases and deleted rows with a verified recovery copy. Correct the writer first. Require a separate reviewed, authorized, idempotent repair with concurrency guards, a dry run, an audit trail and rollback evidence. Never infer original allocations from net totals alone.
6. **Bad release or broken synchronization** — roll Hosting back to a known compatible version. Restore compatible Functions, rules and indexes together. Keep change recording enabled. If any writer missed signals or events, invalidate affected client checkpoints before relying on incremental sync again.
7. **Deleted ledger or database loss** — preserve the damaged database. Restore a verified backup or point-in-time copy to an isolated target with delivery jobs disabled. Check related membership, invitations, balances, revisions, retry receipts, imports, changes, heads, grants, accounts and Storage objects. Reconcile legitimate writes after the recovery point. Avoid resurrecting revoked grants or deleted accounts. Require a reviewed cutover plan and keep the original available for rollback.
8. **Client recovery** — an old snapshot can reuse a prior signal and leave a client cursor ahead of the restored data. Before reopening writes, deploy a one-time cache migration that clears confirmed histories, entries and snapshots and advances local session epochs. Preserve pending expenses, retry keys and blobs. Require old clients to upgrade and reconnect. Review pending operations against restored receipts before replay, especially if a receipt may have been lost. Never tell users to clear all site data as routine recovery. There is no automatic server restore detection.
9. **Reopen** — compare counts and revisions, run deep audits for affected scopes, test outsider denial and former-member cutoffs, retry one synthetic operation twice, verify old and fresh devices agree, then run release smoke checks. Restore writers in stages, watch duplicate effects, errors and backlog, then resume scheduled jobs and deployment. Record approvals, observed downtime, lost changes and follow-ups.

## Monitoring

Chart transaction completion, failures, attempts and replays for operations using the shared notification transaction. Track callable latency, page size, resets and failures from ledger_sync and ledger_sync_failed. Group integrity reports include counts and an opaque event ID for privileged investigation. The common logging wrapper accepts selected counters and registered tool names. Keep raw request data, receipt filenames, tokens, error text, identities and monetary values out of logs.

Page the owner on any mismatch or missing group. Investigate repeated oversize reports, a full five-group page every hour, oldest unpruned events past 92 days or two missed hourly completions. Start with a warning for more than 2% failed calls over 15 minutes with at least 100 calls, then tune from measured traffic. Chart Firestore reads, writes, denied requests, retry rates, Function latency, memory, scheduler outcomes and spend. Validate alert delivery with synthetic tests. Client storage warnings and draft review states remain local. Fleet-wide cache and replay rates require a separate privacy-reviewed telemetry rollout.
