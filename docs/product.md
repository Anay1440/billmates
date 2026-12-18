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
| Expense deletion | Soft-delete an expense, reverse its financial impact once and preserve its revision history. |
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
| Offline use | Show cached balances and expenses, allow expense creation offline and sync automatically when connected. |
| Data portability | Import and export CSV and JSON. Prioritize importing Splitwise CSV files. Preserve ambiguous splits as labeled imported net entries when the balances are known. |

### Assistant experience

| Decision | Required behavior |
| --- | --- |
| Coverage | Expose nearly all web app workflows through MCP, including group management, recurring expenses, comments and attachments. |
| Access | Default to read/write with explicit consent. Offer read-only access and optional restrictions to selected groups. |
| Connection lifetime | MCP uses OAuth only at launch. Connections remain authorized until revoked, without an inactivity cutoff. No personal API tokens. |
| Confirmation | Require explicit confirmation for destructive MCP actions, including deleting expenses, removing members and archiving groups. |
| Web-only controls | Keep account deletion, credentials, MCP authorization management and security settings in the web app. |
| Activity | Attribute changes to both the user and originating app, for example “Added by Anay via ChatGPT”. |
| Rate limits | Configure short-term limits per user and per MCP connection. Allow unlimited daily expense creation while preventing bursts of 20 or more in under a minute. |
| Names | Resolve a name automatically when exactly one person matches in the relevant group. Otherwise ask for clarification. |
| Undo | Users can undo their own individual actions, including older ones, subject to subsequent changes. Editing another person's group expense does not grant permission to undo their actions. |
| Bulk entry | Process each item independently with its own outcome, receipt and undo. |
| AI | Users bring their own assistant through MCP. BillMates has no built-in AI chat. |
| Analytics cost constraint | Keep costs low. Drop analytics if they require expensive reads. The earlier request for dedicated MCP summaries is conditional on this constraint. |

### Design and navigation

| Surface | First-release decision |
| --- | --- |
| Branding | Use the [official BillMates logo](../CroppedBillMates.png) as the source for web and PWA branding. |
| Onboarding | After verification, collect display name, unique username, default currency and theme in a short first-run flow. Suggest a currency from the device locale, ask when uncertain and allow manual override. |
| Visual style | Minimalist, with neutral surfaces, clear typography and a single accent color per theme. Ship multiple selectable themes from day one. |
| Appearance | Offer Light, Dark and System independently of the selected theme. |
| Mobile navigation | Bottom bar in order — Home, Groups, **+**, Friends, Activity. The center button opens Add expense. The top-right avatar opens profile and settings. |
| Home | Show overall balance, quick actions, outstanding balances and recent expenses in that order. Label any converted estimate and keep the original currency breakdown available. |
| Add expense | Open a compact bottom sheet for quick entry. Offer a full-screen advanced editor for complex splits and additional details. |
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

### More ledger acceptance tests

- **Friend requests** — A pending or declined request never appears in the accepted friends list. The sender cannot accept on behalf of the recipient. A repeated acceptance creates no duplicate.
- **History** — A new Goa trip member sees the earlier lunch without acquiring a share. Priya’s standalone taxi remains private.
- **Soft deletion** — Delete the ₹400 taxi before any repayment. Priya’s standalone debt falls by ₹200. A retry leaves the balance unchanged. The expense remains visible in history as deleted.
- **Archive** — Archive Goa trip with ₹300 outstanding. Keep that balance and the lunch history. Reject all group changes except unarchiving through the app, MCP, imports, offline replay and scheduled jobs. A ₹100 repayment fails while archived and succeeds after unarchiving, leaving ₹200 outstanding.
- **Splitwise import** — Import a USD 100 row with net amounts +50 and −50 and no recoverable split. Show a labeled imported entry with those balances. Leave payer and share details unknown. Reimporting the same row adds no debt.

- **Personal expense** — Save a private ₹150 coffee under a custom category with two tags. The user's own contribution equals their share. No friend, group or group-restricted MCP connection can see it. No debt or shared notification is created.
- **Itemized bill** — Priya orders ₹300, Dev orders ₹100 and they share a ₹200 dish equally. Their subtotals are ₹400 and ₹200. Split a ₹60 discount, ₹54 tax and ₹36 tip in the same 2:1 ratio. Final shares are ₹420 and ₹210, totaling ₹630. Round in minor units with a stable largest-remainder rule. Require explicit allocation if the proportional basis is zero.
- **Overall settlement** — Priya owes you ₹300 for lunch and ₹200 for dinner within one group. A ₹350 repayment leaves ₹150 owed. Neither expense acquires a payment status. Notify the other party when the repayment is recorded. Do not send collection reminders.

- **Multiple payers** — You pay ₹700 and Priya pays ₹300 for a ₹1,000 dinner. Shares of 2:1:1 for you, Priya and Dev give costs of ₹500, ₹250 and ₹250. You are owed ₹200, Priya is owed ₹50 and Dev owes ₹250. Exact amounts or percentages of 50%, 25% and 25% must produce the same result.
- **Validation** — Reject contributions or exact amounts that fail to add up, percentages that do not total 100%, and a split with zero total weight. Do not write a partial expense.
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
