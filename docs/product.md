# Product decisions and walkthrough

## Confirmed direction

- Build a mobile-first React app that users can install as a progressive web app (PWA). Serve it through Firebase Hosting.
- Use Firebase Authentication with Google and email/password. Store ledger data in Firestore and files and images in Firebase Storage. Run backend operations in Firebase Functions.
- Support expenses between people without requiring a group. Also support persistent groups with their own expenses and balances.
- Design MCP tools alongside the web experience. A user should be able to supply a hosted server URL to a compatible assistant, authorize access to their own account and record an expense in conversation. Target ChatGPT and Gemini.
- Keep BillMates completely free for users and open source under the [MIT License](https://opensource.org/license/mit). No paid tiers. Minimize infrastructure costs for operators.
- Ship in English only. Document self-hosting on an independently owned Firebase project.

## First-release decisions

| Decision | Required behavior |
| --- | --- |
| People | Registered users and guests can participate from day one. To claim a guest's history, sign in with a verified email matching the invitation. |
| Balances | Maintain precomputed balances in the same transaction as each financial change. |
| Expense deletion | Soft-delete an expense, reverse its financial impact once and retain its revision history for 90 days unless the whole group is purged. |
| Group history | Current members can view the complete group history, including entries from before they joined. |
| Archiving | Archived groups are read-only until unarchived. Keep balances and history visible. Freeze repayments, edits, comments, membership changes and scheduled activity as well as new expenses. |
| Group permissions | All current members have equal permissions to manage membership, invitations and settings. There are no admins or creator privileges. |
| Group corrections | Any current group member can edit a group expense, even if they neither paid nor owed a share. Group members can see the edit history. If an expense involves a former member, only descriptive corrections are allowed. |
| Standalone corrections | Anyone involved in a standalone expense can edit it, including payers and people assigned a share. |
| Repayments | Either party can record a repayment outside archived groups. Apply it immediately and notify the other party. No approval or dispute workflow. |
| Leaving a group | Members may leave with outstanding balances. Preserve those balances. Former members can read history through departure and later repayments involving them, with no access to other subsequent activity. |
| Currencies | A group can use several currencies. Track and settle balances separately in each currency. |
| Converted summaries | Fetch exchange rates automatically for informational totals only. Always retain original amounts and currencies for debts and repayments. |
| Personal expenses | Record an expense for yourself without creating a debt or sharing it with anyone. |
| Organization | Offer built-in and user-created categories plus multiple tags per expense. |
| Itemized bills | Assign items to individuals or subsets of people. Distribute shared discounts, taxes and tips proportionally. |
| Settlement tracking | Repayments reduce the overall balance within the relevant ledger and currency. No per-expense paid status, repayment allocation, debt aging or payment reminders. Keep notifications for recorded repayments. |
| Assistant audience | Design the first connection for individuals worldwide using personal accounts. Check each client's availability separately. |
| Splitting | Support equal splits, exact amounts, percentages and weighted shares. Allow multiple payers with every method. |
| Expense currency | When the assistant receives no currency, use the group's default, then the user's default. Standalone expenses use the user's default. An explicit currency takes precedence. |
| Debt simplification | Enable by default for new groups. Any current member can toggle it for the group. The original payments and expense shares remain visible in either mode. |
| Assistant expense entry | Save a clear expense immediately, show a receipt and offer undo. Ask for missing or ambiguous details before writing. Respect any confirmation the client itself requires. |

### Accounts and privacy

| Decision | Required behavior |
| --- | --- |
| Verification | Require a verified email before app access through either Google or email/password sign-in. Unverified accounts can complete verification, resend the email or sign out. |
| Discovery | Show only display name, unique username and avatar in discoverable profiles. Keep email addresses, friends, groups and financial activity private. |
| Guest notifications | Claiming a guest restores history and balances without backfilling the inbox or sending past push notifications. |
| Account deletion | Delete private data and credentials. Anonymize the departing person in shared records while preserving balances and history. Anonymize shared comments and retain shared receipts for authorized participants. Outstanding balances do not block deletion. |
| Connected apps | Let users inspect each MCP client's name, permissions, allowed groups and last activity, and revoke individual connections. |

### Everyday features

| Feature | Required behavior |
| --- | --- |
| Notifications | Support in-app notifications and web push. |
| Receipts | Attach images and PDFs through both the web app and MCP. |
| Recurring expenses | Let users mark an expense as recurring while adding it. Automatically create future occurrences on schedule. |
| Discussion | Give each expense its own comment thread. |
| Finding friends | Support email, unique usernames, shareable invitation links and QR codes encoding those links. A registered friendship requires a request and acceptance by the other person. |
| Manage storage | Under Settings → This device, estimate local usage and clear confirmed history per ledger, in bulk or separately for Activity. Preserve balances, preferences, drafts and uploads. |
| Offline use | Show cached balances and expenses, allow expense creation offline and sync automatically when connected. |
| Data portability | Import and export BillMates CSV and JSON. Shared groups also support Splitwise CSV import and export. Preserve ambiguous splits as labeled imported net entries when the balances are known. |

### Assistant experience

| Decision | Required behavior |
| --- | --- |
| Coverage | Expose nearly all web app workflows through MCP, including group management, recurring expenses, comments and attachments. |
| Access | Default to read/write with explicit consent. Offer read-only access and optional restrictions to selected groups. |
| Connection lifetime | MCP discovery is public. Every tool call requires OAuth. Initial and refreshed access tokens last six hours. Connections remain authorized until revoked, without an inactivity cutoff. Revocation blocks the next tool call even before token expiry. No personal API tokens. |
| Confirmation | Require explicit confirmation for destructive MCP actions, including deleting expenses, removing members and archiving groups. |
| Web-only controls | Keep account deletion, credentials, MCP authorization management and security settings in the web app. |
| Activity | Attribute changes to both the user and originating app, for example “Added by Anay via ChatGPT”. |
| Rate limits | Configure short-term limits per user and per MCP connection. Allow unlimited daily expense creation while preventing bursts of 20 or more in under a minute. |
| Names | Resolve a name automatically when exactly one person matches in the relevant group. Otherwise ask for clarification. |
| Undo | Users can undo their own individual actions while the operation receipt and target are retained, subject to subsequent changes. Cleanup removes the undo details after 91 days. Editing another person's group expense does not grant permission to undo their actions. |
| Bulk entry | Process each item independently with its own outcome, receipt and undo. |
| AI | Users bring their own assistant through MCP. BillMates has no built-in AI chat. |
| Analytics cost constraint | Keep costs low. Drop analytics if they require expensive reads. The earlier request for dedicated MCP summaries is conditional on this constraint. |

### Design and navigation

| Surface | First-release decision |
| --- | --- |
| Branding | Use the [official BillMates logo](../apps/web/public/icon.svg) as the source for web and PWA branding. |
| Onboarding | After verification, collect display name, unique username, default currency and theme in a short first-run flow. Suggest a currency from the device locale, ask when uncertain and allow manual override. |
| Visual style | Minimalist, with neutral surfaces, clear typography and a single accent color per theme. Ship multiple selectable themes from day one. |
| Appearance | Offer Light, Dark and System independently of the selected theme. |
| Mobile navigation | Bottom bar in order — Home, Groups, **+**, Friends, Activity, with icon and label. The center button opens Add expense. The top-right avatar opens profile and settings. |
| Friends | Keep Add friend above the list and filter pills for Friends, Guests and Requests. Show Unsettled before Settled within Friends and Guests, and Incoming before Outgoing within Requests. Open a separate screen with Search and QR invite options. Search shows suggestions only after typing; an exact username or exact email discovers a registered person and a plain name offers adding a guest without an account. Show only the selected method. |
| Groups | Open the directory first. Pin Personal at the top, then show Unsettled groups before Settled groups, most recently updated first within each section, and search by group name. New group, a selected ledger and its settings each occupy a separate screen. Manage members in group settings. |
| Settings | Show a directory for profile, appearance, connected apps, device, export and account controls. Open one destination at a time. |
| Home | Show overall balance, quick actions and pending drafts. Expand Balance details to see nonzero net amounts by ledger in their original currencies. Open the group or friend ledger from its row. Keep converted estimates labeled. |
| Group summaries | Show only the viewer’s obligations in each shared group. Use “You owe”, “You are owed” or “Settled”. Keep the personal ledger private. |
| Balance colors | Keep names and labels neutral. Amounts someone owes are red; amounts someone is owed are green. |
| Add expense | Use one draft. Keep amount, description and destination on the first screen. Open one optional panel at a time for Paid by, Split, date, time and category, or receipts and repeat. Done returns to the summary. Only Save posts the expense. |
| Desktop | Use a responsive sidebar, wider content and multiple panels where useful. Preserve the same destinations and actions. |
| Public landing page | Introduce expense sharing, explain how to connect an MCP assistant, highlight the free MIT-licensed project and show installation instructions. Provide clear sign-in and registration actions. |

## Phase 1 calculator check

Open the local preview. ₹900 divided among three people shows ₹300 each. Enter ₹1 and verify one ₹0.34 share and two ₹0.33 shares. Add a fourth person with the keyboard, verify ₹0.25 each, and reset. The preview has no persistence or account requirement. The verified-account requirement applies to access to user data.

## Walkthrough for the first working version

The following is a proposed end-to-end acceptance test. Names and currency are examples.

1. Sign in on a phone and verify your email if needed. Complete onboarding, then send Priya a friend request. After she accepts, add Dev as a guest. Create a group called **Goa trip**.
2. Add a standalone expense of ₹400 for a taxi shared equally with Priya. You paid. Priya owes you ₹200 outside the group.
3. In a compatible assistant, add the BillMates server URL (illustrative path `/mcp`). Sign in and approve the requested access. The URL is public and contains no account secret.
4. Say **“In Goa trip, I paid ₹900 for lunch. Split it equally between me, Priya and Dev.”** The assistant resolves the group and its members, then submits one expense. If two groups match, ask which one before making a change.
5. Save immediately. Show a receipt such as **“Saved lunch · Goa trip · ₹900 paid by you · ₹300 each. Priya owes you ₹300. Dev owes you ₹300. Undo”**. Include the operation ID in the structured result. The same entry appears on the phone.
6. Say **“Dev paid me ₹100 toward Goa trip.”** Record a repayment. Dev now owes you ₹200 there. Priya's separate taxi balance stays at ₹200.
7. Undo that repayment by its operation ID. Dev owes ₹300 again. A repeated request must never undo the lunch by accident.
8. Dev opens the invitation, signs in, verifies the invited email address and claims the guest history. Dev sees the lunch and the correct balance exactly once, with no historical notifications. Priya's standalone taxi expense remains private.
9. You pay USD 20 for a booking shared equally with Priya in Goa trip. Priya now owes you INR 300 and USD 10 in the group.
10. Dev spots a typo and corrects the booking to USD 24. Dev has no share in the booking but is a group member. Everyone in the group can see who changed the total, when, and the original and revised amounts. Priya now owes INR 300 and USD 12.
11. Priya records that she repaid you USD 12. You receive a notification. Her group balance immediately drops to INR 300 without waiting for you to confirm. The separate INR 200 taxi balance remains unchanged.

### Navigation acceptance tests

- **Empty group ledger** — Create a shared group and press Enter on **Import expenses** in Ledger. Verify the same group’s Import & export page opens and browser Back returns to the ledger. Hide the shortcut for personal or archived groups, filtered results and groups with older entries. Keep Import / Export available in group settings. Check that the empty ledger and settings describe the actions without naming file formats or vendors.

- **Connected apps** — Open Settings → Connected apps → Add another connected app. Move across the Gemini, ChatGPT, Claude, Muse and WhatsApp tabs with arrow keys and verify each tab shows its instructions, supported features and unsupported limitations. Click **Set up <assistant>** to open the setup pop-up and verify its redirect link targets the app or web page appropriately. Check that Muse opens chat where supported and WhatsApp opens the app on mobile or WhatsApp Web on desktop. Verify the guidance for accounts without a Muse chat. Verify each icon and name in light and dark modes. On iOS and Android with and without the assistants installed, check that Gemini opens `/customize/connectors` with the displayed server URL in `mcp_url` and ChatGPT opens `/plugins` in the browser. Claude should still launch its app where supported. Claude web setup should receive the BillMates name and displayed server URL. Opening a shortcut alone must leave grants unchanged.

On phone and desktop, open Groups and create a group. Return to the directory and open its row. Verify that the directory is gone. Open Settings and verify the ledger is gone, then use browser Back to restore it. Open Add friend by keyboard and switch between search and QR invite. Search finds people as you type and offers adding a guest without an account. Only the selected method should be present. Return to Friends and verify that the list replaces the form. Reload Appearance and verify that the selected mode persists. Return to Settings and open Profile to check the default currency.

Open a group and verify Obligations appears first. Switch to Balances. Only one view is visible and the switch does not change debt simplification for anyone. In the separate Expenses card, use the adjacent search and filter icons to combine text and category criteria. Show “You” instead of the signed-in user’s own name in expense views, balances and settlement lists, and show others’ first names, adding a surname initial for shared first names and retaining full names when initials collide. Type “Home Wi-Fi” in the description and verify the Wi-Fi icon appears. Change it to “Lunch” and verify the dining icon appears in the editor, saved row and details. Keep the selected category unchanged. Expense rows show local date and time. Show creator and source only in details, using “Added by you” for the signed-in creator. Show every share but omit Paid for zero contributions. Set a time before saving offline and verify that the same time appears in Activity after replay. Load older ledger entries in two-week ranges, draining each range completely. Open the bell to read notifications on their own screen and use Back to return to the group.

### Expense entry and recovery

- Type a meal description and verify the category suggestion. Choose another category and change the description again. Confirm the manual choice remains. Enter an expression in the calculator and compare the personal impact of an equal split with assigning the full expense to the other person.
- Focus an Exact share or individual payment. Use the arithmetic strip and verify it disappears when focus leaves the amount. Fill the remainder once, then change another share and verify the filled amount remains editable and unchanged. Check equal distribution, clearing and proportional scaling in Exact.
- Add items manually and from a printed test image. Review the scan before adding rows. Duplicate an item, edit quantity and assignments, apply percentage tax and inspect each person's breakdown. Save and reopen to verify quantities, rates and totals. Scanning alone must create no attachment.
- Keep an unfinished expense and reopen in the same context. Check that it is absent from the sync queue. Discard it and verify it stays gone. Save an expense, open its details and compare the paid, share and net columns. Duplicate it, verify the new date and omitted attachments, then undo the copy. The original must be unchanged.

### More ledger acceptance tests

- **Pictures** — Add, replace or remove a picture in Settings → Profile. Verify it in exact search, friend requests, accepted friends, the Members list in group settings, Paid by, Split and Payments & shares on a saved expense. Remove it and check that existing rows show initials. Verify that an active member can change the group picture in group settings and see it in Groups and the group header. Archived groups and former members cannot change it.
- **Friend requests** — A pending or declined request never appears in the accepted friends list. The sender cannot accept on behalf of the recipient. Accept the only request and verify Requests is empty and Friends shows one person. A repeated acceptance creates no duplicate. Remove that friend from their settings and verify the empty Friends directory.
- **Friend balance reads** — Share a group with two friends. Verify the Friends query excludes a debt between them while the group still shows it. Add an expense with one friend directly and another through a claimed guest identity. Check that both update the correct friend’s balance in their original currencies without reloading.
- **Group directory order and search** — Create Settled Stay and Goa trip, then add a shared expense in Goa trip. Open Groups: Personal appears first, then Unsettled containing Goa trip, then Settled containing Settled Stay. Within each section the most recently updated group comes first. Type part of a group name in Search groups to narrow the sections; a missing name shows “No groups match your search.” and Clear search restores the list. Verify the directory adds no balance queries while typing.

- **Guest removal** — Add a guest from Add friend, then select Guests in the Friends directory. Choose Remove beside the guest and confirm. Removing the last guest shows “No guests yet.” Shared expenses and balances stay intact.
- **History** — A new Goa trip member sees the earlier lunch without acquiring a share. Priya’s standalone taxi remains private.
- **Soft deletion** — Delete the ₹400 taxi before any repayment. Priya’s standalone debt falls by ₹200. A retry leaves the balance unchanged. The expense remains visible as deleted for 90 days. After cleanup, verify it disappears from saved history. A concurrent restore must retain the expense and its receipts.
- **Delete a group** — In Group settings, the only active member can choose Delete group alongside Archive. Count active guests. Hide deletion for Personal, archived groups and former members. Cancel without changes or confirm and return to Groups. Verify the group stays absent under All after reload. Reject a stale confirmation if another member joined. Keep former members’ access through departure until they choose Remove from list. After the last removal, verify the daily sweep deletes the group and its history. A retry must not affect another group.
- **Archive** — Archive Goa trip with ₹300 outstanding. Keep that balance and the lunch history. Reject all group changes except unarchiving through the app, MCP, imports, offline replay and scheduled jobs. A ₹100 repayment fails while archived and succeeds after unarchiving, leaving ₹200 outstanding.
- **CSV validation** — Try a file with a duplicate header, an extra cell or a broken quote. Show the error and create no job. Correct the file and preview again. Reject malformed BillMates JSON cells and repeated source IDs. Mark impossible dates and malformed amounts such as USD `12,50` as invalid or held. Preserve an expense named “Total Wine” and skip an undated “Total balance” summary.
- **Group export formats** — Download BillMates JSON, BillMates CSV and Splitwise CSV from group settings. For Splitwise, verify separate participant columns even for duplicate names, positive payment sender amounts, and totals matching active records in each currency. Preview the file and skip the totals. Exclude undone entries. Reject requests from outsiders and account-wide Splitwise exports.
- **CSV balance fidelity** — Export an equal split where the payer owed no share. After import into a new group, the preview and stored balances must agree with the original, even when restoring the amounts requires an exact split.
- **Splitwise import with one payer** — Preview a USD 100 expense with net amounts +50 and −50. With the single-payer switch on, show the positive member as the inferred payer of 100 and assign each member 50. A Payment row for 20 with −20 and +20 records a repayment from the second member to the first. Hold payments with mismatched amounts.
- **Splitwise settlements and totals** — Import a General row labeled “Settlement from Sam” with two opposite amounts matching the cost as a repayment, even with payer inference off. Hold a mismatch. Skip a dated “Total balance” footer with blank cost and category. Keep a dated expense with the same name and a valid cost.
- **Import review** — Choose a file and replace the upload and export controls with the file review. Match a guest and a member without reloading or sending a request per choice. Review rows, edit settings and verify both selections persist. Cancel to return without importing.
- **Preview filters** — Show held, invalid and skipped rows initially. Toggle each status independently, including ready. Hiding rows must leave projections and the number of ready rows to import unchanged.
- **Ledger history** — Open group and friend ledgers with 26 same-time expenses and an earlier repayment in the preceding two-week range, an empty two-week gap, an older entry beyond it, and a distant entry 120 days back. Verify balances include them and the initial list shows the loaded two-week date range while omitting older rows. Choose Load older and verify all 26 expenses and the repayment appear together with no partial history prompt and an updated cumulative date range. Skip the empty two-week range with a single press to reveal the older entry. Apply a date range filter for the 120-day-old entry and verify it is automatically fetched from Firestore and displayed, then clear the filter to restore the loaded ledger. Start a repayment, rename the group from another session and verify the entered amount remains intact.
- **Saved ledger history** — Load the oldest available window and verify Load older disappears. Reopen offline and verify the saved records, date range and search results. On a second device, correct a past dinner, move an expense across the date boundary, add a backdated entry, delete a repayment and undo an expense deletion. Reconnect and verify each changed record appears once in its correct place. Check that a stale repayment edit cannot overwrite the newer version. Switch accounts and verify neither history nor drafts cross accounts.
- **Activity pagination** — Seed 26 same-time expenses in the current two-week window, a repayment in the previous two-week window and an import summary two periods back. Verify all 26 expenses appear initially with the loaded two-week date range displayed. Press Enter on Load older to reveal the repayment and expand the displayed range. Switch between Personal, Repayments and All, then load another two weeks to reach the import summary. Verify creation order, one row per item, and no missing records after a new expense arrives. Edit an expense and reload offline to check the cached change and date range. Reconnect and verify that opening a notification for a record beyond the initial window still works.
- **Bulk import and undo** — Import 200 ready rows into an existing group. Clear the preview and show a small green “Imported successfully” message. Activity shows one job with 200 records. As the importer, confirm Undo and verify that balances and pair balances return to their prior values. Keep edited records and guests. Retrying undo has no further financial effect.
- **Splitwise import with single-payer inference off** — Import a USD 100 row with net amounts +50 and −50 and no recoverable split. Show a labeled imported entry with those balances. Leave payer and share details unknown. Reimporting the same row adds no debt.

- **Home balance details** — Priya pays ₹300 for dinner with Dev at 19:00. Check that only ₹150 is red in “Dev owes Priya ₹150” and your Groups row says “Settled”. Next enter breakfast at 08:00 that same day, paid by Priya and split equally among all three. Expand Balance details with Enter. Groups and the group row on Home show “You owe ₹100” with only ₹100 red. Follow the chevron to the group. Repeat as the payer and check that the “Is owed” amount is green. Add a standalone expense with an accepted friend and follow that row to their ledger. For an unclaimed guest, verify the row opens Friends with Guests selected and the guest visible. Settled rows, the group directory and recent expenses stay off Home.
- **Notification links** — Open an expense or repayment alert from a closed app and from an existing session. Verify the correct details open even for a record outside the first page. Back should dismiss the dialog once. An inaccessible record must never reveal its contents.
- **Personal expense** — Save a private ₹150 coffee under a custom category with two tags. The user's own contribution equals their share. No friend, group or group-restricted MCP connection can see it. No debt or shared notification is created.
- **Itemized bill** — Priya orders ₹300, Dev orders ₹100 and they share a ₹200 dish equally. Their subtotals are ₹400 and ₹200. Split a ₹60 discount, ₹54 tax and ₹36 tip in the same 2:1 ratio. Final shares are ₹420 and ₹210, totaling ₹630. Round in minor units with a stable largest-remainder rule. Require explicit allocation if the proportional basis is zero.
- **Overall settlement** — Priya owes you ₹300 for lunch and ₹200 for dinner within one group. A ₹350 repayment leaves ₹150 owed. Neither expense acquires a payment status. Notify the other party when the repayment is recorded. Do not send collection reminders.

- **Quick entry** — Open a group expense, enter ₹900 and Lunch, check Paid by You and ₹300 each for three people, then save directly. Open Paid by, switch between One payer and Multiple payers, then choose a single payer and verify immediate return to the draft.
- **Payer without a share** — Pay ₹1,200 for Priya and Dev. In Equal, use Clear everyone beside Done, verify Done is disabled, then use Select everyone and deselect yourself. Verify 2 of 3 selected and ₹600 each. Save and reopen. The payer still paid ₹1,200 and owes nothing. Preserve this distinction for multiple payments, offline drafts and schedules.
- **Custom splits** — Show one row per member. Enter ₹600 in Exact, leave two rows blank and split the rest equally. Explicit zeroes stay excluded. Switch to Percentage, use Start from equal beside Done and check that Percentage and Shares show inline amounts such as “You owe ₹300” and “Priya owes ₹300”. Adjust Shares with the buttons and type 1.5. Switch back to Exact and verify all values survived. With eight or more people, search and toggle Included only without changing totals.
- **Multiple payers** — You pay ₹700 and Priya pays ₹300 for a ₹1,000 dinner. Shares of 2:1:1 for you, Priya and Dev give costs of ₹500, ₹250 and ₹250. You are owed ₹200, Priya is owed ₹50 and Dev owes ₹250. Exact amounts or percentages of 50%, 25% and 25% must produce the same result.
- **Validation** — Reject contributions or exact amounts that fail to add up, percentages that do not total 100%, and a split with zero total weight. Do not write a partial expense. For a ₹900 exact split, enter ₹300, ₹300 and ₹299.99. Show ₹0.01 remaining and disable Done. Returning to the expense must keep Save disabled. Change the last share to ₹300.01 and show ₹0.01 over. Correct the shares and verify that a separate payment mismatch still prevents saving. Recheck both totals whenever the amount changes.
- **Group setting** — A owes B ₹500 and B owes C ₹500. With simplification off, show both obligations. With it on, suggest A pay C ₹500. Switching back before payment restores both suggestions. Never combine unrelated groups or standalone expenses.
- **Guest identity** — Two guests named Dev are distinct. Claiming one must leave the other untouched. Preserve original entry IDs and authorship and prevent a second account from claiming the same history.
- **Invitation checks** — Reject a forwarded link used by a different verified email and a matching address that is still unverified. Neither attempt should expose history or consume the invitation.
- **Edit boundaries** — Reject group expense edits by former members and outsiders. Both you and Priya can correct the standalone taxi expense. Sharing a group with Priya gives Dev no access to it.
- **Equal permissions** — A new group starts with simplification on. Priya can turn it off and invite someone even though you created the group.
- **Onboarding** — Suggest INR for an India locale. With only a language and no reliable region, ask for currency. Save a manual EUR selection and keep it across later locale changes. Resume any pending invitation after setup.
- **Expense defaults** — With INR as the group default and EUR as your personal default, “I paid 30” uses INR in the group and EUR outside it. An explicit USD amount overrides both. Show the chosen currency on the receipt. Ask if neither default exists.
- **Repayment notifications** — Test both payer and recipient recording the same scenario independently. Each successful recording updates balances once and notifies the other person once, even on retry. Reject a third member attempting to record a repayment between two other people.
- **Departure** — Dev leaves owing INR 300. Dev can still see the original lunch and the INR 300 balance. Leaving creates no repayment and erases no debt. Priya can fix a typo in the lunch description but cannot change its amount, delete it or undo its creation. Dev can see a subsequent ₹100 repayment involving Dev and the remaining ₹200 balance. Dev cannot see a later expense, even one backdated to before departure, or a later repayment between other people.
- **Currency isolation** — If A owes B INR 500 and B owes C USD 6, enabling debt simplification must leave both debts intact. When a repayment could apply to multiple currencies, ask which one before saving.

### Offline, collaboration and account deletion acceptance tests

- **Manage storage** — Load several periods and a filtered date in a group, personal and friend ledger. Verify largest-first estimates, including archived ledgers. With an offline draft and receipt pending, cancel cleanup, then clear entries older than two weeks. Keep today and the preceding 13 local days. Check an open second tab cannot restore cleared entries. Reload offline, reconnect, load older and verify the draft syncs once. Try the 30, 90 and 180 day options and clear all for a subset. Check unselected ledgers, other accounts and balances remain unchanged. Clear Activity independently. Repeat with keyboard navigation and light and dark palettes.
- **Offline app files** — Verify the headline adds shared app files and saved account data even when the browser reports a different site estimate. Verify the app files survive ledger cleanup offline. Use arrow keys to change the retention period and Space to toggle the themed ledger checkboxes.
- **Cached pictures** — Open a group and friend with pictures while online, then relaunch offline and verify both profile and group avatars still render from the local cache. Open Manage storage, confirm **Profile and group pictures** appears with a size estimate, and clear pictures via **Manage pictures**. Verify ledger history, Activity, balances and online pictures remain intact and that sign-out clears the local picture cache.
- **Cached startup** — Reopen Home with a slow Firebase account lookup while the browser reports online. Verify the saved balance and expandable group row appear with Offline and “Refreshing saved data…”. Open the group with the keyboard, save an expense as Pending sync and start another. Resume the lookup. Offline and the refresh message should disappear together once Firestore confirms the profile. Verify the editor keeps its text, the draft syncs once and Groups shows a group added from another session without reloading. Repeat after sign-out and confirm no saved Home appears.

- **App updates** — Verify the running version under This device. Deploy a second build with two tabs open. Check for updates and dismiss the Home banner with Later. Verify it stays dismissed on reload and This device still offers Update now. With a queued offline expense, update once and verify the new build, one reload, the retained draft and an uninterrupted editor in the other tab. Verify first installation shows no update prompt.
- **Slow updates** — On Android, keep a request open through the first 15 seconds of an update. Verify that Still updating appears, then finish the request and confirm one automatic reload. If activation takes over a minute, allow a retry and require a tap to reload after a late activation.

- **Offline queue & reload** — Sign in, view Home and a group so snapshots are cached, then go offline and save an expense. It appears with **Pending sync** and the draft text. Reload while still offline: the cached home/group data and pending draft stay visible without redirecting to onboarding. Reconnect, abort the first `createExpense` response, and allow retry: the same operation ID is replayed and Activity shows exactly one expense.
- **Offline isolation & sign-out** — Queue a draft as User A from group settings. Verify the sync banner links the latest draft description to Activity. Sign out. A warning titled **Unsynced offline expenses** offers **Discard offline drafts & sign out**. Confirming clears User A's local drafts and cache. Sign in as User B on the same browser and confirm User A's draft is neither shown nor replayed.
- **Assistant receipt recovery** — Stage an original chat file and attach it to one expense. Verify the stored bytes and ready status. When only metadata is available, complete the signed-in upload without a known size. Report failed attachments separately from a saved expense. Retry without duplicating the expense. List authorized receipts, cancel an unfinished upload, reject its old link, and require single-use approval to delete a ready receipt. Confirm balances stay unchanged.
- **Cloud receipt links** — Accept signed HTTPS receipt links from Azure Blob Storage, Amazon S3 and Google Cloud Storage. Preserve the original signed query. Reject lookalike domains and unrelated services before making a network request.
- **Receipts & comments** — Open an expense, post a comment and attach a PNG or PDF receipt. Both appear on the thread. Reject files whose magic bytes or type do not match the allowed image/PDF set, oversized files, and MCP URLs that target untrusted or private-network hosts. A signed-in MCP upload link works only for the authorized expense and user. Retain the receipt under the expense's access controls after its uploader deletes their account, and deny outsiders.
- **Recurring schedules** — Create a weekly expense from Receipts & repeat, then manage it under Group settings (including Personal) or Friend settings → Recurring expenses (always shown, even when empty). Edit future occurrences using the full expense editor sheet, pause and resume, or hard-delete the schedule so it disappears completely while keeping previously posted expenses. Overlapping execution of the hourly job posts an occurrence once thanks to a deterministic schedule/occurrence retry key. Archiving the group pauses active schedules; unarchiving resumes at the next future occurrence and skips archived dates. If a required participant leaves, pause the schedule and notify the creator instead of redistributing their share.
- **Web Push setup** — In a build without a public Web Push key, Home hides the notification prompt, enabling alerts in Settings explains that the site lacks configuration, leaves the inbox usable and never asks for browser permission. After deploying a configured build, signing in from an installed PWA shows a dismissible **Turn on notifications** prompt on Home when permission is undecided and this device is not yet enabled (with **Enable notifications** triggering the browser permission request on tap and **Not now** hiding it on this device). Once permission is granted or denied, or in a regular browser tab, Home hides the prompt. Enable alerts anytime under **Settings → This device** without reinstalling.
- **Background expense alerts** — Enable Web Push on Android. The same account on an iPhone Home Screen installation should still offer Enable Web Push until registered there. Enable both, background both apps and have another member add a shared expense. Expect one generic alert per device even after a retry. Disable one device and repeat. Only the other should alert. Personal expenses and the author’s own manual entries should stay silent.
- **Guest notifications & push** — Claim a guest invitation after some activity occurred. The claimant sees the restored history and balance, but earlier events produce no inbox entry and no push notification even if their delivery was queued; events after the claim are delivered. Opt-in Web Push payloads omit amounts and private details.
- **Account deletion** — Delete an account from Settings after recent sign-in and typing `DELETE`. Private expenses, profile, credentials, notifications and device registrations disappear; MCP connections and tokens stop working. Shared records retain balances and history with the person renamed **Deleted user** (distinct per account), shared comments are anonymized and shared receipts remain visible to authorized participants, not outsiders. Re-registering the same email does not restore the deleted account's history, and previously queued offline drafts cannot recreate deleted data.

### Release acceptance tests

On a push to `main` that adds a callable, confirm Actions creates it without a local deployment. Every callable must allow the primary site's POST preflight with authorization and content-type headers before `hosting:primary` publishes. A persistent 403 must stop the release before Hosting. Confirm the scheduled worker remains private and public smoke checks pass after publication. Pull requests and failed verification must never deploy.

On a fresh browser profile, use the calculator without signing in. Tab to the total, check the focus ring and invalid input message, then change the number of people. Repeat for all three accents in both modes. Expand installation help without a native prompt. Copy the MCP URL from a page opened with a query and fragment. Only the current origin and `/mcp` should be copied. Deny clipboard permission and verify manual selection works.

Follow the [installation guide](install.md) on Android, iOS and desktop. Launch from the installed icon, complete the walkthrough above, reopen a visited group offline and save a draft. Reconnect and verify one confirmed expense. Repeat with a keyboard and a screen reader, checking the announced split, sheet focus return and textual debt direction. Record device, OS, browser, client versions and any unsupported steps in the [release record](release.md).

### Review regression scenarios

- Call `create_guest` with a display name and no group ID. Verify the new guest stays separate from a same-named group member when recording a group expense or claiming that member's history.
- Initialize MCP without signing in and check the [public guidance and tool definitions](mcp-tools.md). Verify a read-only connection sees the same guidance as a scoped writer and cannot write. Check that only actions with a BillMates approval flow advertise `approvalId`.
- In a group, schedule a future monthly ₹500 expense with two payers contributing ₹300 and ₹200 and exact shares of ₹150 and ₹350. Verify the first occurrence stays in the future and a retry with the same key returns the same schedule. Verify a multi-payer expense edit preserves both contributions.
- After MCP scales to zero, ask Gemini to list groups on a connected synthetic account. Verify it responds on the first attempt without reporting BillMates offline. Follow the [cold-start checks](mcp.md#first-request-after-idle).
- Refresh an expired assistant token and initialize MCP through the same hosted service. Compare the tool catalogs for read-only and read/write grants. Both list expense creation, and only the authorized grant can create an expense in its allowed group.
- Verify that ordinary discovery uses the prebuilt catalog and matches the SDK response to a one-message batch. Close the account or revoke the grant and retry with the same token. Public discovery still works. The next tool call returns HTTP 401. Check that timing events distinguish discovery from tool calls without recording arguments, credentials or user identifiers.
- Initialize, acknowledge initialization and list tools without a token. Verify discovery leaves last activity unchanged. An anonymous tool call and a mixed batch must return 401 with OAuth metadata. Call a read-only tool twice with a fresh grant. Both calls must check the token, grant and user via Firestore REST. Only the first should write last activity. Check that attachment and ledger operations still use the default Admin SDK Firestore client.
- Edit a single-payer expense through MCP from an equal split to itemized, then change the items again without supplying a total. Verify the original payer covers each new itemized total and the shares sum to that total.

- Immediately open Friends after finishing setup, then reload. A cache miss must wait for Firestore before routing to onboarding. With a cached profile, an offline reload should still open the ledger.
- Close the expense sheet with Escape or the close button and let its temporary history entry clear. Open Settings or Home and verify navigation completes.

- Launch the installed PWA on Android in light and dark modes. Switch accents and appearance, then relaunch. Verify that the system navigation bar stays transparent without a forced white strip. Keep the splash background independent.

- Edit a shared expense into another currency and change its date and split. Undo once. Check the previous date, shares, payer-only participants, pair amounts and net balances in both currencies. Repeat on a standalone expense. Retry the same operation and verify a single revision.
- As an uninvolved group member, try to edit and delete another pair’s repayment. Both must fail. Leave after an import, then undo the import as its owner. Affected rows count as skipped and keep their debt.
- Drop the response after saving an expense. Reload with an interrupted sync older than two minutes and reconnect. Confirm one saved expense, no duplicate and no replay under another account. A failed recurring schedule must never turn into an ordinary expense.
- Start a receipt upload, then archive the group before finalization. Verify the attachment stays unavailable. Delete an account with outstanding OAuth codes, sessions and cached operation results. Confirm those credentials and retries can no longer return private data.
- Open Connected apps after OAuth approval. Distinguish a loading or failed read from a confirmed empty list. Revoke access and check denial on the next assistant call.

## Production hardening acceptance

- Keep an old group expense visible in two tabs. From another device edit it, delete it and restore it to a different downloaded date. Both tabs must show one current row without navigation. Repeat with a new expense displacing the last live row.
- Load different intervals in two tabs and interrupt one during a refresh. Reopen offline and verify saved coverage. A subsequent refresh must recover missed changes. Repeat with a failed metadata write, malformed cache and expired cursor. Preserve drafts and never present incomplete results as verified.
- Change membership while history is open. Deny a former member the group activity signal, retain authorized history, and test a later repayment. Sign out, switch accounts and check that no prior balances, history or drafts appear.
- Race a financial edit against a read-only audit. Expect a coherent before or after result. Inject a one-unit error in an emulator balance and verify a mismatch without any repair. Check currency changes, imported nets, reversal and standalone multi-person splits.
- Follow the [recovery rehearsal](ledger-operations.md) in an isolated installation. Record elapsed recovery time, access tests and verified data loss before public launch.
