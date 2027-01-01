# Install BillMates

Open [BillMates](https://billmates.web.app) or the HTTPS address of your own host in a regular browser. These steps apply to the Phase 7 build. Check the [release record](release.md) for the version available on the public site. Choose **Get started**, verify your email and finish your profile to save expenses. Returning users can choose **Sign in**.

- **Android** — In Chrome, select **Install BillMates** if offered. Otherwise open the browser menu, choose **Add to Home screen**, then **Install** and confirm.
- **iPhone or iPad** — In Safari, open **Share**, choose **Add to Home Screen**, enable **Open as Web App** if offered and tap **Add**. If the action is hidden, check **Edit Actions** in the share sheet.
- **Desktop** — In Chrome or Edge, select the install icon in the address bar and confirm. Launch from your applications list.

If installation is unavailable, use the site in the browser. Check that the address is correct and uses HTTPS. An installed copy may ask you to sign in once because its storage is separate from the browser; reopening afterward goes straight to your ledger.

## App updates

Find your running version and build under **Settings → This device → App version**. Choose **Check for updates** while online. Once an update has downloaded, Home offers **Update now** or **Later**. Updating reloads this tab once and keeps queued expenses. Finish any open edits in other tabs before reloading them. **Later** hides the Home banner for this tab session. You can still update from **This device**. No notification permission is needed.

If you see **Still updating**, leave BillMates open while pending requests finish. After a minute, you can tap **Update now** again. If the update finishes while you’re editing, save your work before reloading.

## Background alerts

When you sign in to an installed Home Screen app with Web Push configured and alerts undecided on this device, Home shows a **Turn on notifications** prompt. Tap **Enable notifications** to allow alerts, or **Not now** to hide it on this device. You can also open **Settings → This device → Enable Web Push** on each phone and allow notifications anytime. On iPhone or iPad, open BillMates from the Home Screen first. To test, put the app in the background and have another member add a shared expense. The alert shows the activity summary (for example, who added an expense, its description and amount) without repeating the app name. Disabling alerts here affects only this installation.

## Try offline entry

Open a group while online. Disconnect, add an expense and look for **Pending sync**. Reopen BillMates online and use **Sync now** if needed. Check Activity before re-entering anything. Resolve **Needs review** drafts in the app. Keep the original browser data until synchronization finishes. Clearing site storage or discarding drafts at sign-out can lose unsynced work.

## Optional assistant

Copy **Server URL** on the public page of the same host. Paste the HTTPS address ending in `/mcp` into a compatible assistant as a remote MCP server. Use the browser consent screen to check the client name, choose groups and select read-only access for an initial balance query. Grant write access only if you want the assistant to record expenses. Never paste a password, token or invitation link into the server URL. Review or revoke the connection in Settings.

Client availability varies. See the [release record](release.md) before relying on a particular assistant. To run your own instance, follow the [self-hosting guide](deployment.md).
