# BillMates review follow-ups

Reviewed on 19 December 2026 against the local working tree. These are the lower-priority findings left for later. The [release record](release.md) tracks external verification separately.

## Minor issues

- [ ] **Keep the reader’s place in group history.** [The live expense listener](../apps/web/src/pages/useGroupSubscriptions.tsx) clears earlier pages on every first-page update. Load two pages, edit a recent expense on a second device and check that the first reader keeps the same scroll anchor without duplicates. Reconcile by document ID and refresh page boundaries when needed.
- [ ] **Expose earlier repayments.** The [group subscription](../apps/web/src/pages/useGroupSubscriptions.tsx) returns the latest 25 settlements. [Older-page loading](../apps/web/src/pages/useGroupsPageModel.tsx) covers expenses. Add a separate repayment cursor or clearly label the window. Verify with 26 repayments and a former member’s cutoff.
- [ ] **Explain duplicate detection in import preview.** [The duplicate lookup](../functions/src/common/migrationHelpers.ts) compares the most recent 500 expenses and 200 repayments. Tell users that older matches may be missed when importing a new file. Keep retry protection for the same import and avoid scanning the full ledger.
- [ ] **Clarify push behavior on shared browsers.** [Sign-out](../apps/web/src/context/useAccountSession.ts) does not explicitly detach the browser’s push registration. [The worker](../apps/web/public/push.js) shows only generic text, but an alert can still reveal that activity occurred. Test account switching and offline sign-out with live FCM. Detach the current device without disabling other devices.
- [ ] **Reduce first-install transfer.** [The app icon](../apps/web/public/appicon.png) is about 1.5 MB and Vite flags the authenticated JavaScript chunk above 500 kB. Compare smaller icon encodings and lazy loading of infrequently used panels. Measure a cold mobile install and confirm offline quick entry still works.

## Nitpicks

- [ ] **Reduce build noise.** Rollup warns about misplaced purity annotations in the installed Zod package. Recheck on the next dependency update. Keep project warnings visible.
- [ ] **Use consistent filenames for hooks.** Some extracted hooks, including [useSettingsPageModel](../apps/web/src/pages/useSettingsPageModel.tsx), contain no JSX. Rename these to the TypeScript extension during the next related edit and verify imports on a case-sensitive checkout.

## Logic review record

The review traced the web app and MCP entry points through validation, authorization, transaction ordering, persisted records and retry behavior. It also covered offline state, scheduled work, imports and exports, the PWA, and release configuration. These are the main corrections to revisit when changing those areas.

| Area | Failure addressed | Regression check |
| --- | --- | --- |
| [Ledger writes](../functions/src/common/balanceWriter.ts) and [undo](../functions/src/ledger/undoExpenseEdit.ts) | Changing currency could attempt a read after a transaction write. Undo could lose the date or allocation details. | Check both currencies, every affected pair and the revision after a round trip. Legacy snapshots may lack metadata. |
| [Repayments](../functions/src/ledger/editSettlement.ts) and [standalone access](../functions/src/common/standalonePeople.ts) | Group membership alone could permit changing someone else’s repayment. Standalone changes could leave stale access. | Compare a party, a third member and a claimed guest. Check the saved authorization list after edits. |
| [Offline replay](../apps/web/src/offline/syncEngine.ts) and [recurrence](../functions/src/common/recurringHelpers.ts) | An interrupted upload could stay stuck. A payer excluded from an equal split could be charged a share on later occurrences. | Simulate a lost response after commit, reopen after the lease expires, and check payer-only participants on recurrence. |
| [Import undo](../functions/src/ledger/importOperations.ts) | Reversal could affect a participant who left after import. | Count skipped rows and verify unrelated balances after a bulk undo. |
| [Account cleanup](../functions/src/api/accountCleanup.ts) and [OAuth](../functions/src/mcp/exchangeOAuthToken.ts) | Cached responses, staged data and outstanding credentials could outlive an account. | Inspect cleanup and reject late exchanges. Check that shared balances and revisions survive anonymization. |
| [Receipt handling](../functions/src/api/attachmentOps.ts) | Authorization could change while a file was uploading. | Check the final transaction against expiry, archive status and current access. |
| [Connected apps](../apps/web/src/pages/useConnections.ts) and [assistant history](../functions/src/mcp/tools/expenseManage.ts) | A stalled read looked like an empty grant list. Revision history fetched every version. | Verify ownership of page cursors, revocation and history continuation. |
| [Browser push](../apps/web/src/pwa/push.ts) and [installation](../apps/web/index.html) | Placeholder tokens indicated success without a subscription. A fixed white theme color could override transparent Android navigation. | Check unconfigured and denied permission states, then confirm real delivery separately. Compare all six palettes on three browser profiles. |
