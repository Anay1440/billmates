# MCP integration

See [confirmed assistant behavior](product.md#assistant-experience) and the [complete tool reference](mcp-tools.md). Local tests use synthetic accounts. Live external client compatibility remains to be recorded after deployment.

## What assistants receive

The server returns public [instructions](../functions/src/mcp/instructions.ts) in `initialize`. The [MCP initialization contract](https://modelcontextprotocol.io/specification/2025-11-25/schema#initializeresult) lets clients include that guidance in a system prompt. Each client decides how to use it. [Prompt templates](https://modelcontextprotocol.io/specification/2025-11-25/server/prompts) are generally selected by users. BillMates exposes tools and startup guidance without requiring a template.

The catalog carries titles, descriptions, argument help and [tool annotations](https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations). The annotations distinguish reads, additions, changes to existing data and tools that can fetch external files. They are advisory. Authorization and single-use approvals remain server checks. A write with an optional retry key cannot promise safe repetition when the key is missing.

Tool results include structured data and a text summary. Clients that forward only text can recover the expense ID and version for edits, the operation ID for undo and cursors for revision and receipt pages. Keep internal IDs out of ordinary user-facing receipts.

Regenerate the reference with `pnpm --dir functions exec node documentTools.mjs` after changing a definition. Verify public discovery and the SDK response, then refresh the connected client's catalog after deployment. Check that a client which ignores startup guidance can still use individual tool descriptions and argument schemas.

## First request after idle

Hosting routes OAuth discovery, registration, authorization, token exchange, revocation and MCP to the same `mcp` function. A token refresh and the following MCP request can reuse an instance and its Firestore client. The service scales to zero without scheduled warm-ups. The separate `oauth` export supports existing direct URLs and Hosting rollbacks. Consent and action approval pages stay in the web app.

Preflight, OAuth metadata and missing-token requests skip database initialization. A valid token supplies the user and grant IDs for one combined Firestore read. The grant must still belong to that user and both must be active. Each call checks the applicable permissions.

The [Functions build](../functions/buildDiscovery.mjs) requests initialization and the tool list from the actual SDK handler using two synthetic grants. It fails if the results differ by caller or if the catalog requires pagination. The resulting definitions are bundled into the function. No public catalog file or account data is cached. Public, single-message `initialize`, `notifications/initialized` and `tools/list` messages use SDK schemas and the prebuilt responses without loading tool handlers or checking credentials. Discovery ignores missing, expired and revoked tokens, never reads Firestore and never updates last use. A GET probe returns 405 because this stateless service does not open an SSE stream.

Every tool call, batch and SDK fallback requires live authorization. A missing or invalid bearer receives HTTP 401 and a WWW-Authenticate challenge with the OAuth resource metadata URL. Verify that each client can sign in at the first protected call and retry it. Successful discovery alone says nothing about account access.

### Diagnosing a connector failure

MCP bearer authentication uses Node.js `fetch()` against the Firestore REST API with cached Google Cloud credentials from the Cloud Run metadata server (or `Authorization: Bearer owner` against the local emulator), avoiding `firebase-admin` and Firestore SDK initialization during authentication. Credential resolution and scope validation module loading overlap for protected requests. OAuth token exchange, attachment endpoints and ledger operations retain the default Admin SDK client. Every protected MCP request still checks token expiry, grant ownership, revocation and account status.

Use the following fields on the same timing event to break down `authMs`. An absent stage did not complete. A value of zero can mean a completed operation took less than half a millisecond.

| Field | Measurement |
| --- | --- |
| `restAuth` | Indicates direct Firestore REST API authentication |
| `credentialsMs` | Resolve project ID and Google Cloud metadata server token (cached when warm) |
| `tokenReadMs` | Look up the hashed access token via REST `GET` |
| `grantUserReadMs` | Read the grant and account together via REST `:batchGet` |
| `lastUsedWriteMs` | Update last activity via REST `PATCH` when due, at most once per five-minute interval in sequential use |
| `scopeValidationMs` | Validate scopes with `@billmates/schemas` (import started concurrently with credential setup) |

Filter Cloud Logging for `resource.labels.service_name="mcp" AND jsonPayload.message:"mcp.timing."`. Look for `token` when a refresh is required, then `initialize`, `initialized`, `list` and `call`. A client can reuse a catalog or skip steps. A successful list with no subsequent call means no tool invocation reached the service in that sequence. It does not establish why the client stopped.

Each event includes HTTP status, handler duration (`durationMs`), elapsed time checking the bearer token (`authMs`), discovery or transport import time (`loadMs`), and whether discovery used the prebuilt result (`prebuilt`). Zero can indicate a skipped step or a sub-millisecond measurement. `aborted` indicates a close before the response finished. `firstRequest` marks the first invocation in that process, and `processAgeMs` measures process uptime at entry. Compare these with Cloud Run startup and request logs for delays before the handler. An HTTP success alone cannot confirm the client consumed the response.

For release verification, connect Gemini with a synthetic account after the service has scaled to zero. Check that the first request succeeds without a retry, list tools and call a read-only tool. Record the first and warm response times separately. Verify that revocation still blocks the next tool call. Local emulator timings exclude hosted instance provisioning and network latency.

## Connecting an assistant

1. In Settings → Connected apps → Add another connected app, select an assistant tab (Gemini, ChatGPT, Claude, Muse or WhatsApp) to review its instructions, what is supported and what is not supported. Click **Set up <assistant>** to open the setup pop-up with the server URL and redirect to the app or web setup page accordingly. Sign in to BillMates with a verified account.
2. Show the requesting app, requested permissions and group selection. Preselect read/write, allow read-only and require explicit approval before issuing any grant.
3. Keep the OAuth grant active until revoked. Initial and refreshed access tokens expire after six hours (`expires_in: 21600`). Existing tokens retain their original expiry. Token expiry does not impose an inactivity timeout on the connection. Exclude personal API tokens from the first release.
4. In Settings, Connected apps shows the client, permissions, groups and last use. The web-only `listMcpConnections` callable returns up to 25 grants belonging to the verified account and checks ownership of the pagination cursor. Use Refresh connections to see changes made elsewhere. Revocation must stop the next tool call and token refresh even if a previously issued access token has time remaining.

Gemini and ChatGPT target web setup on every device. Android uses [Chrome intents](https://developer.chrome.com/docs/android/intents) with the same HTTPS pages as fallbacks. On iOS, Gemini links directly to web setup and ChatGPT uses its [universal link exclusion](https://chatgpt.com/.well-known/apple-app-site-association). Browser and device policies can affect routing. If the mobile page lacks setup controls, request the desktop site or use a computer.

Claude uses its connector link on iOS and an Android intent targeting the Claude app with a prefilled browser fallback. Use **Set up Claude on the web** to go straight to the form on mobile.

- [Gemini](https://gemini.google.com/customize/connectors?mcp_url=https:%2F%2Fbillmates.web.app%2Fmcp) opens Customize → Connectors with the current site's MCP endpoint in `mcp_url`. If the field is empty after sign-in, paste the server URL. [Google limits availability](https://support.google.com/gemini/answer/17209137) by account and region.
- [ChatGPT](https://developers.openai.com/api/docs/guides/custom-mcp-server) opens Plugins. Choose Add custom MCP server and paste the URL.
- [Muse](https://muse.ai/chat) opens chat where supported. Paste the server URL and [ask Muse to create a custom connector](https://www.meta.com/en-gb/help/superintelligence/1687253048996149/). A prefilled setup link and live BillMates compatibility are unverified.
- WhatsApp opens the mobile app or WhatsApp Web. Select your Muse conversation there. BillMates cannot check availability or select a personal Muse chat directly.
- [Claude web setup](https://github.com/anthropics/claude-ai-mcp/issues/74) opens the custom connector dialog with BillMates and the current site's public MCP URL. If sign-in drops the details, add a custom web connector manually.

Use Firebase Auth to sign people into BillMates. For remote access, design a separate [MCP authorization flow](https://modelcontextprotocol.io/specification/latest/basic/authorization) with OAuth discovery, authorization code with PKCE, consent and revocation. Verify token audience and scopes and map the grant to the signed-in Firebase user. Never accept a caller-supplied user ID as proof of identity.

First prove that a personal account can discover the server, sign in, list only its user's groups, save one expense, and lose access after revocation. Choose the OAuth provider and client registration approach during this test. Record the client, plan, region, device and outcome before claiming support. Include a non-US personal account in launch testing. A workplace-only test cannot establish personal-account support.

Phase 5 adds receipt attachments through `upload_receipt` (accepts a native ChatGPT file, base64 bytes or a `data:<mime>;base64,...` URL from chat, validates magic bytes/size, stores in private Storage, and returns a `receiptId`), `create_expense` and `add_attachment` (accept `receiptId`, inline `dataBase64`, or trusted HTTPS file references; otherwise the tool returns a short-lived signed-in upload link), comment threads (`list_comments`, `add_comment`), and recurring schedules (`list_schedules`, `create_schedule`, `update_schedule`, `pause_schedule`, `resume_schedule`, `end_schedule`) with the hourly recurring job posting occurrences and queueing notifications. External ChatGPT and Gemini tests remain pending deployment; emulator tests cover attachment validation/SSRF rejection, staged/inline MCP receipt uploads, comment visibility after departure, and schedule pause/resume authorization.

## Authorization and audit tests

- Keep credential changes, account deletion, security settings and connection management outside the MCP tool surface. Allowlist ordinary preference fields in `set_profile` so generic updates cannot bypass these restrictions.
- Expense deletion, ready receipt deletion, member removal, leaving, archiving and destructive undo use a signed-in BillMates approval page. Call without `approvalId` first. When `requiresApproval` is true, show the target, consequences and `approvalUrl`. After approval repeat the same call with the returned `approvalId`. Check the final result. Approvals bind the user, grant, action, target, applicable version and parameters.
- Record the verified actor and originating application on each operation and revision. Derive the source from the authenticated connection, never a free-text tool argument. Use “via MCP” for an unverified client name. Keep token values and grant identifiers out of shared activity.

## Short-term rate limits

There is **no daily expense quota**. Proposed initial configuration interprets “no 20+ in under a minute” as a maximum of 19 new expenses per rolling 60 seconds. The twentieth waits until the oldest counted entry leaves the window. This is a configurable starting point.

- Apply an account-wide window across web and MCP plus a separate window per MCP connection. Creating another connection cannot bypass the account limit. Use server time and count each new expense in a bulk request individually.
- Resolve duplicate retry keys before counting a new expense. Keep separate request throttles for repeated attempts, reads and expensive operations. A retry returning an existing result cannot consume another expense slot.
- For a throttled HTTP request return [429 with Retry-After](https://www.rfc-editor.org/rfc/rfc6585.html#section-4). For partially successful batches return item-level outcomes with `retryAfterSeconds` and preserve successful receipts. Never report a throttled expense as saved.
- Pace offline replay automatically. Proposed handling for large imports and recurring jobs is separate bounded queues with resumable progress and backoff. Do not discard work or exhaust the user's interactive allowance. Public bulk tools must use the interactive limit.
- Test a burst across two clients at 12:00:59 and 12:01:01. With 19 successful entries still in the window, defer the twentieth even across the minute boundary. Retry when a slot opens. Verify that hundreds of entries spaced throughout the day succeed and that simultaneous requests cannot exceed either limit.
- In the Phase 3 emulator test, seed one expired and 17 recent account timestamps. Create expense 18 through the web and race web and MCP for slot 19. Exactly one succeeds. Replaying expense 18 must return its original operation ID and leave the window unchanged.

## Proposed MCP behavior and acceptance tests

- **Consent** — Intersect the connection's grant with the user's current permissions on every call. A read-only connection cannot write. A connection limited to Goa trip should see only that group's data, including in searches, receipts, activity and analytics. Deny unrelated standalone and account-wide operations. Test direct requests with a known out-of-scope ID and verify no data leaks.
- **Name resolution** — If three friends are named Rahul but only one belongs to Goa trip, use that member for a Goa trip expense. If two belong, ask which one using only permitted information. If none match, ask before adding anyone.
- **Independent entries** — For “I paid ₹500 for breakfast, ₹1,200 for lunch and ₹2,000 for dinner in Goa trip, split each equally among all members,” assign each item a separate retry key. If lunch fails validation, report two saved entries totaling ₹2,500 and explain the lunch error. Retry only lunch. A successful retry brings total expenses to ₹3,700. Replaying the original request with the same keys must never duplicate a saved item.
- **Undo** — Undo breakfast by operation ID even after dinner was added. Leave lunch and dinner intact. Check authorship, current access and dependent changes in a transaction. If someone revised breakfast, explain the conflict and preserve their edit. Record a reversal in history. Repeating the undo returns the same result.
- **Conditional spending summary** — For the ₹900 lunch, distinguish ₹900 paid from ₹300 personal share. Exclude repayments from spending, account for revisions and reversals, and return separate totals by currency. Show the applied date range, time zone and authorized scope.

## Registered MCP tools

The [server](../functions/src/mcp/transport.ts) registers 38 tools. The proposed `get_spending_summary` and `log` wrapper are unavailable. Record multiple expenses with separate calls and retry keys.

| User intent | Tools | Behavior |
| --- | --- | --- |
| Identify the account | `get_profile`, `set_profile` | Read or update the current user's preferences |
| Friends and guests | `list_friends`, `add_friend`, `respond_to_friend_request`, `create_guest` | Friend requests require recipient acceptance. Create a guest without an account only when requested. Supplying a group ID adds the guest to that group |
| Manage groups | `list_groups`, `get_group`, `create_group`, `update_group`, `invite_member`, `remove_member`, `leave_group`, `archive_group`, `unarchive_group` | Keep archived groups read-only until unarchived, including for repayments and undo |
| Review activity | `get_balances`, `list_recent`, `list_expenses` | Return balances by currency or bounded recent lists. Recent lists have no pagination and cannot establish complete spending totals |
| Correct an expense | `update_expense`, `delete_expense`, `get_expense_history` | History reads 25 rows per page. Pass a non-null `nextAfterVersion` back as `afterVersion` even if filtering hides all rows on a page. Soft-delete with a reversal. Enforce descriptive-only corrections for expenses involving former members, including on undo |
| Change the ledger | `create_expense`, `record_settlement`, `undo` | Return operation IDs, amounts and affected balances |
| Check receipts | `list_attachments`, `get_attachment_status` | Read authorized metadata and verify completion |
| Remove receipts | `cancel_pending_attachment`, `delete_attachment` | Cancel your own pending upload or approve removal of a ready receipt |
| Attach receipts | `upload_receipt`, `create_expense` with attachments, `add_attachment` | Pass a native file or upload images/PDFs from chat as base64 (or data URL) to get a `receiptId` for `create_expense`/`add_attachment`, pass `dataBase64` inline in one call, or fall back to a trusted URL / signed-in upload link |
| Manage recurring expenses | `list_schedules`, `create_schedule`, `update_schedule`, `pause_schedule`, `resume_schedule`, `end_schedule` | Show next occurrence and distinguish future changes from edits to posted expenses |
| Discuss an expense | `list_comments`, `add_comment` | Read and post in an authorized expense thread |

Return structured results and a short human-readable summary. Distinguish ambiguous input, validation errors, denied access and successful writes. Never silently create a person to resolve a name mismatch.

## Receipt transfer and recovery

The downloader accepts HTTPS links from the existing OpenAI hosts and standard cloud object storage endpoints. These include [Azure Blob Storage](https://learn.microsoft.com/en-us/azure/storage/common/storage-account-overview) (`<account>.blob.core.windows.net`), [Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html) (global and regional path-style or bucket hosts, including dual-stack and accelerated bucket endpoints), and [Google Cloud Storage](https://docs.cloud.google.com/storage/docs/request-endpoints) (`storage.googleapis.com`, `<bucket>.storage.googleapis.com`, and `content-storage.googleapis.com`). Any customer of these services can host a file. BillMates checks the bytes and size independently, preserves signed queries, and rejects redirects, URL credentials and nonstandard ports.

1. Call `upload_receipt` with the original chat file. The tool advertises [OpenAI file parameters](https://developers.openai.com/plugins/reference) through `_meta["openai/fileParams"] = ["file"]`. The top-level `file` requires `download_url` and `file_id`. The client may omit `file_name` and `mime_type`. BillMates determines the format from the bytes and checks any declared type. Only approved HTTPS hosts are fetched, without redirects. Never log signed URLs or ask a model to recreate file bytes.
2. Clients with local file access can supply `fileName` and `dataBase64` instead. Supply `contentType` for raw Base64. Reuse `uploadId` for retries of the same upload. Pass the staged `receiptId` to `create_expense` in `attachments` or to `add_attachment` with an existing expense ID. Staging alone does not attach the file.
3. For expenses with receipts, inspect `expenseSaved` and each ordered `attachmentResults` entry. Report an attachment only when ready. Retry failures with `add_attachment` on the saved expense. A metadata-only request or a failed URL download during creation can return a pending signed-in link valid for 15 minutes. Omit unknown sizes. A supplied size must match exactly. A direct URL error from `add_attachment` returns a failure.
4. Pending and failed outcomes include a reason and `requiresUserAction`. Missing content gives `FILE_CONTENT_NOT_PROVIDED`. Untrusted sources give `FILE_URL_NOT_TRUSTED`. Request a fresh reference for `FILE_URL_EXPIRED` (HTTP 410) or `FILE_DOWNLOAD_FAILED`. Correct the source for `FILE_TOO_LARGE` or `INVALID_FILE_FORMAT` (JPEG, PNG, GIF, WebP or PDF up to 10 MB).
5. Use `list_attachments({expenseId, limit, cursor})` with optional pagination (20 by default, maximum 25). Other management tools take `expenseId` and `attachmentId`. Verify with `get_attachment_status`. The uploader can run `cancel_pending_attachment` before replacing an unfinished upload. For a ready receipt, call `delete_attachment`, open the returned approval link, then repeat with `approvalId`. Deletion leaves the ledger unchanged.

After deployment refresh the ChatGPT tool list. Test with synthetic images and PDFs, compare downloaded bytes and record the observed host and client version without recording the signed link. Live client verification remains outstanding.
