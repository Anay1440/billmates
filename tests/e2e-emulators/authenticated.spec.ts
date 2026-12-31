import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, updateDoc } from "firebase/firestore";
import { checkAmount } from "./common/checkAmount";
import { connectAssistant } from "./common/mcp";
import { test, expect, type Page } from "@playwright/test";

import { waitForOverlayDismissal } from "./common/navigation";
import { registerAndOnboard, verifyEmailInEmulator } from "./common/verification";

async function saveProfilePicture(page: Page) {
  await page.goto("/app/settings?section=profile");
  await page
    .getByLabel("Profile picture", { exact: true })
    .setInputFiles("apps/web/public/icon-192.png");
  await expect(page.getByText("Profile picture saved.")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Profile picture options" }),
  ).toBeVisible();
}

test("completes verification, uncertain-locale onboarding, group creation and assistant setup", async ({
  browser,
}, testInfo) => {
  test.setTimeout(testInfo.project.use.browserName === "webkit" ? 120_000 : 60_000);
  const isPhone = testInfo.project.use.isMobile;
  const unique = `${testInfo.project.name}_${Date.now().toString(36)}`;
  const email = `e2e.${unique}@example.com`;
  const username = `user_${unique}`;

  // Use a language-only locale ("en") with no region so onboarding asks for currency.
  const context = await browser.newContext({
    locale: "en",
  });
  const page = await context.newPage();

  // 1. Register new account and land on verification gate.
  await page.goto("/auth?mode=register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("StrongPass123!");
  await page
    .locator("form")
    .getByRole("button", { name: "Create account" })
    .click();

  await expect(page).toHaveURL(/\/verify-email/);
  await expect(
    page.getByRole("heading", { name: "Verify your email address" }),
  ).toBeVisible();

  // Attempting to visit /app/home while unverified stays blocked on /verify-email.
  await page.goto("/app/home");
  await expect(page).toHaveURL(/\/verify-email/);

  // 2. Verify email via emulator OOB link, then refresh verification in the UI.
  await verifyEmailInEmulator(email);
  await page.getByRole("button", { name: "I’ve verified my email" }).click();
  await expect(page).toHaveURL(/\/onboarding/);

  // 3. Uncertain locale ("en") prompts explicitly for currency with no preselection.
  const currencySelect = page.getByLabel("Default currency");
  await expect(currencySelect).toHaveText("Select your currency");
  await expect(
    page.getByText(/browser language has no specific currency region/i),
  ).toBeVisible();

  await expect(page.getByLabel("Display name")).toHaveAttribute(
    "placeholder",
    "Your name",
  );
  await expect(page.getByLabel("Unique username")).toHaveAttribute(
    "placeholder",
    "your_username",
  );
  await page.getByLabel("Display name").fill("Anay E2E");
  await page.getByLabel("Unique username").fill(username);
  await currencySelect.click();
  // Ensure scrolling a long Select viewport stays put instead of snapping back to the top item.
  const currencyViewport = page.locator("[data-radix-select-viewport]");
  await expect(currencyViewport).toBeVisible();
  const scrollTopAfter = await currencyViewport.evaluate(
    (el) =>
      new Promise<number>((resolve) => {
        el.scrollTop = 240;
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.scrollTop)));
      }),
  );
  expect(scrollTopAfter).toBeGreaterThan(100);
  await page.getByRole("option", { name: /^EUR/ }).click();
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/app\/home/);
  await expect(page.getByRole("paragraph").filter({ hasText: /^€0$/ })).toBeVisible();

  // Manual EUR selection survives full reload.
  await page.reload();
  await expect(page.getByText("Default currency EUR")).toBeVisible();

  // 4. Verify navigation layout and Add expense focus return.
  if (isPhone) {
    const mobileNavLinks = await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .locator("a, button")
      .evaluateAll((els) =>
        els.map(
          (el) => el.getAttribute("aria-label") || el.textContent?.trim(),
        ),
      );
    expect(mobileNavLinks).toEqual([
      "Home",
      "Groups",
      "Add expense",
      "Friends",
      "Activity",
    ]);
  } else {
    await expect(
      page.getByRole("navigation", { name: "Desktop navigation" }),
    ).toBeVisible();
  }

  const addExpenseTrigger = isPhone
    ? page
        .getByRole("navigation", { name: "Mobile navigation" })
        .getByRole("button", { name: "Add expense" })
    : page
        .getByRole("complementary", { name: "Desktop sidebar" })
        .getByRole("button", { name: "Add expense" });
  await addExpenseTrigger.press("Enter");
  const addExpenseDialog = page.getByRole("dialog", { name: "Add expense" });
  await expect(addExpenseDialog).toBeVisible();
  const descriptionInput = addExpenseDialog.getByLabel("Description");
  if (testInfo.project.use.hasTouch) {
    // Touch devices skip autofocus so the on-screen keyboard does not cover the sheet.
    await expect(addExpenseDialog.getByLabel("Amount")).not.toBeFocused();
    await expect(descriptionInput).not.toBeFocused();
    const descriptionFontSize = await descriptionInput.evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize),
    );
    expect(descriptionFontSize).toBeGreaterThanOrEqual(16);
  } else {
    await expect(addExpenseDialog.getByLabel("Amount")).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(addExpenseDialog).toBeHidden();
  await expect(addExpenseTrigger).toBeFocused();
  await waitForOverlayDismissal(page);

  await saveProfilePicture(page);

  // 5. Create a minimal group with sample test members (Priya & Dev).
  if (isPhone) {
    await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("link", { name: "Groups" })
      .click();
  } else {
    await page
      .getByRole("navigation", { name: "Desktop navigation" })
      .getByRole("link", { name: "Groups" })
      .click();
  }
  await expect(page).toHaveURL(/\/app\/groups/);
  await page.getByRole("link", { name: "New group" }).click();
  await page.getByLabel("Group name").fill("Goa trip");
  const simplify = page.getByRole("switch", { name: "Simplify debts" });
  await expect(simplify).toBeChecked();
  await simplify.press("Space");
  await expect(simplify).not.toBeChecked();
  await simplify.click();
  await expect(simplify).toBeChecked();
  await page
    .getByRole("button", { name: "+ Add Priya & Dev (test members)" })
    .click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Goa trip" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Group list" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "All groups" }).click();
  await expect(
    page.getByRole("region", { name: "Selected group details" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: /Goa trip/ }).click();
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(
    page.getByRole("group", { name: "Balance view" }),
  ).toHaveCount(0);
  const settingsSimplify = page.getByRole("switch", { name: "Simplify debts" });
  await expect(settingsSimplify).toBeChecked();
  await settingsSimplify.click();
  await expect(settingsSimplify).not.toBeChecked();
  await expect(page.getByText(/Simplified debts/)).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Direct debts/)).toBeVisible();
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(settingsSimplify).not.toBeChecked();
  await settingsSimplify.click();
  await expect(settingsSimplify).toBeChecked();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Simplified debts/)).toBeVisible();
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settings" })
    .click();
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.getByRole("link", { name: /^Members \(3\)/ }).click();
  await expect(page).toHaveURL(/\/app\/groups\/[^/]+\/settings\/members$/);
  const memberRows = page.getByRole("listitem");
  await expect(
    memberRows.filter({ hasText: username }).locator('img[src*="/v0/b/"]'),
  ).toBeVisible();
  await expect(
    memberRows.filter({ hasText: "Priya" }).getByText("P", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByText("Priya")).toBeVisible();
  await expect(page.getByText("Dev")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/groups\/[^/]+\/settings$/);
  await expect(
    page.getByRole("heading", { name: "Group settings" }),
  ).toBeVisible();
  await page
    .getByLabel("Group picture", { exact: true })
    .setInputFiles("apps/web/public/icon-192.png");
  await expect(page.getByText("Group picture saved.")).toBeVisible();

  await page.goBack();
  await expect(
    page.getByRole("button", { name: "Obligations", pressed: true }),
  ).toBeVisible();
  await expect(page.getByText("All settled up in Goa trip.")).toBeVisible();
  await expect(page.getByText("Group settings", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page
      .getByRole("region", { name: "Selected group details" })
      .locator('img[src*="/v0/b/"]'),
  ).toBeVisible();
  // 5b. Record the €900 / ₹900 Lunch expense in Goa trip via the mobile/desktop sheet.
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Add expense" })
    .click();
  const expenseDialog = page.getByRole("dialog", { name: "Add expense" });
  await expect(expenseDialog).toBeVisible();
  await expenseDialog.getByLabel("Description").fill("Home Wi-Fi");
  await expect(expenseDialog.locator("svg.lucide-wifi")).toBeVisible();
  await expenseDialog.getByLabel("Description").fill("Lunch");
  await expect(expenseDialog.locator("svg.lucide-utensils")).toBeVisible();
  await expenseDialog.getByLabel("Amount").fill("900");
  const currencyTrigger = expenseDialog.getByLabel(/Currency/);
  await expect(currencyTrigger).toHaveText("€");
  await currencyTrigger.click();
  await page.getByRole("option", { name: /INR/ }).click();
  await expect(currencyTrigger).toHaveText("₹");
  await expenseDialog.getByRole("button", { name: /^Split/ }).click();
  await expenseDialog
    .getByRole("button", { name: "Exact", exact: true })
    .click();
  await expect(
    expenseDialog.locator('img[src*="/v0/b/"]').first(),
  ).toBeVisible();
  const done = expenseDialog.getByRole("button", { name: "Done" });
  await expenseDialog.getByRole("button",{name:"Start from equal"}).click();
  await expect(expenseDialog.getByLabel("Exact share for You")).toHaveValue("300");
  await expenseDialog.getByLabel("Exact share for Dev").fill("");
  await expenseDialog.getByLabel("Exact share for Priya").fill("");
  await expenseDialog.getByRole("button",{name:/Split remaining equally/}).click();
  await expect(expenseDialog.getByLabel("Exact share for Dev")).toHaveValue("300");
  await expenseDialog.getByLabel("Exact share for Dev").fill("");
  await expenseDialog.getByLabel("Exact share for Priya").fill("300");
  const devShare = expenseDialog.getByLabel("Exact share for Dev");
  await expenseDialog
    .getByRole("button", { name: "Fill remaining ₹300" })
    .click();
  await expect(devShare).toHaveValue("300");
  await expenseDialog
    .getByRole("button", { name: "Percentage", exact: true })
    .click();
  await expenseDialog.getByLabel("Percentage for Priya").fill("25");
  await expenseDialog.getByLabel("Percentage for Dev").fill("25");
  await expect(expenseDialog.getByRole("button", { name: "Start from equal" })).toBeInViewport();
  await expect(expenseDialog.getByText("₹225", { exact: true }).first().locator("..")).toHaveText(/(Priya|Dev) owes ₹225/);
  await expenseDialog
    .getByRole("button", { name: "Fill remaining 50%" })
    .click();
  await expect(
    expenseDialog.getByLabel("Percentage for You"),
  ).toHaveValue("50");
  await expenseDialog
    .getByRole("button", { name: "Exact", exact: true })
    .click();
  await devShare.fill("299.99");
  await expect(done).toBeDisabled();
  await expect(expenseDialog.getByRole("alert")).toContainText(
    "₹0.01 remaining",
  );
  await expenseDialog.getByRole("button", { name: "Back to expense" }).click();
  await expect(
    expenseDialog.getByRole("button", { name: "Save expense" }),
  ).toBeDisabled();
  await expenseDialog.getByRole("button", { name: /^Split/ }).click();
  await devShare.fill("300.01");
  await expect(expenseDialog.getByRole("alert")).toContainText("₹0.01 over");
  await expect(done).toBeDisabled();
  await devShare.fill("300");
  await done.click();
  const payerSelect = expenseDialog.getByRole("button", { name: /^Paid by/ });
  await payerSelect.click();
  const onePayer = expenseDialog.getByRole("button", { name: "One payer" });
  const multiple = expenseDialog.getByRole("button", { name: "Multiple payers" });
  await expect(onePayer).toHaveAttribute("aria-pressed", "true");
  await expect(expenseDialog.getByText("Who paid?")).toHaveCount(0);
  await expect(done).toHaveCount(0);
  await multiple.click();
  await expect(multiple).toHaveAttribute("aria-pressed", "true");
  const payment = expenseDialog.getByLabel("Paid by You");
  await payment.fill("900-5");
  const arithmetic = expenseDialog.getByRole("group", { name: "Arithmetic" });
  await expect(arithmetic).toBeInViewport();
  await payment.press("Enter");
  await expect(expenseDialog.getByRole("button", { name: /^Calculator for/ })).toHaveCount(0);
  await expect(payment).toHaveValue("895");
  await expect(expenseDialog.getByRole("alert")).toContainText(
    "₹5 remaining",
  );
  await expect(done).toBeDisabled();
  await expenseDialog.getByLabel("Paid by Priya").fill("5");
  await done.click();
  await expenseDialog.getByRole("button", { name: /^Split/ }).click();
  await expenseDialog.getByRole("button", { name: "Equal", exact: true }).click();
  const me = expenseDialog.getByRole("button", { name: "You", exact: true });
  await me.focus();
  await page.keyboard.press("Space");
  await expect(me).toHaveAttribute("aria-pressed", "false");
  await expect(expenseDialog.getByText("₹450", {exact: true })).toHaveCount(2);
  await expenseDialog.getByRole("button", { name: "Shares", exact: true }).click();
  await expenseDialog.getByRole("button", { name: "Increase shares for You"}).click();
  await expect(expenseDialog.getByLabel("Shares for You", { exact: true })).toHaveValue("2");
  await expect(expenseDialog.getByText("₹450", { exact: true }).locator("..")).toHaveText("You owe ₹450");
  await expect(expenseDialog.getByText("₹225", { exact: true }).first().locator("..")).toHaveText(/(Priya|Dev) owes ₹225/);
  await expenseDialog.getByRole("button", { name: "Exact", exact: true }).click();
  await expect(devShare).toHaveValue("300");
  await done.click();
  await payerSelect.click();
  await expenseDialog.getByLabel("Paid by Priya").fill("0");
  await payment.fill("900");
  await done.click();
  await expenseDialog.getByLabel("Amount").fill("901");
  await expect(
    expenseDialog.getByRole("button", { name: "Save expense" }),
  ).toBeDisabled();
  await expenseDialog.getByLabel("Amount").fill("900");
  await expenseDialog.getByRole("button", { name: /Date & category/ }).click();
  await page.getByRole("button", { name: "Date", exact: true }).click();
  await expect(page.getByRole("grid")).toBeVisible();
  await page.keyboard.press("Escape");
  await expenseDialog.getByRole("button", { name: "Time", exact: true }).click();
  const timeDialog = page.getByRole("dialog", { name: "Choose time" });
  await timeDialog.getByRole("button", { name: "PM", exact: true }).click();
  await timeDialog.getByRole("button", { name: "7", exact: true }).click();
  await timeDialog.getByRole("button", { name: "40", exact: true }).click();
  await timeDialog.getByRole("button", { name: "Minute", exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await timeDialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    expenseDialog.getByRole("button", { name: "Time", exact: true }),
  ).toHaveText("19:42");
  const categorySelect = expenseDialog.getByRole("combobox", {
    name: "Category",
    exact: true,
  });
  await categorySelect.click();
  await expect(
    page.getByRole("option", { name: "Groceries" }).locator("svg"),
  ).toHaveCount(1);
  await page.getByRole("option", { name: "Food & Dining" }).click();
  await expect(categorySelect).toContainText("Food & Dining");
  await expect(categorySelect.locator("svg")).toHaveCount(2);
  await expenseDialog.getByRole("button", { name: "Done" }).click();
  await expect(expenseDialog.getByLabel("Description")).toHaveValue("Lunch");
  await expenseDialog.getByRole("button", { name: "Save expense" }).click();

  await expect(expenseDialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Lunch ₹900/ })).toBeVisible();
  const expenses = page.getByRole("region", { name: "Ledger", exact: true });
  await expect(expenses.getByText(/Added by/)).toHaveCount(0);
  await expect(expenses.locator("time")).not.toContainText("19:42");
  await expect(expenses.getByText(/Anay E2E|via Web/)).toHaveCount(0);
  await expect(expenses.getByText("You lent ₹600")).toBeVisible();
  await expect(expenses.locator("svg.lucide-utensils")).toBeVisible();
  await expenses.getByText("Lunch", { exact: true }).click();
  await expect(
    page.getByRole("dialog").getByText(/Added by you via Web/),
  ).toBeVisible();
  const details = page.getByRole("dialog");
  await expect(details.locator("svg.lucide-utensils")).toBeVisible();
  await expect(details.locator('li img[src*="/v0/b/"]')).toBeVisible();
  await expect(details.locator("time")).toContainText("19:42");
  await expect(
    details.getByText("Paid ₹900", { exact: true }),
  ).toBeVisible();
  await expect(details.getByText("Paid ₹0", { exact: true })).toHaveCount(0);
  await expect(details.getByText("Share ₹300", { exact: true })).toHaveCount(
    3,
  );
  await page.getByRole("button", { name: "Close expense details" }).click();
  await expect(
    page.getByRole("button", { name: "Obligations" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Is owed ₹600")).toHaveCount(0);
  await checkAmount(page.getByText(/^Priya owes you ₹300/), "₹300", "negative");
  await checkAmount(page.getByText(/^Dev owes you ₹300/), "₹300", "negative");
  await page.getByRole("button", { name: "Balances" }).click();
  await checkAmount(page.getByText("Is owed ₹600"), "₹600", "positive");
  await expect(page.getByText("You", { exact: true })).toBeVisible();
  await expect(expenses.getByRole("searchbox")).toHaveCount(0);
  await expenses.getByRole("button", { name: "Search ledger" }).click();
  await page
    .getByRole("searchbox", { name: "Search group ledger" })
    .fill("unknown");
  await expect(page.getByText(/No matching entries for /)).toBeVisible();
  await page.getByRole("searchbox").fill("Anay");
  await page.getByRole("button", { name: "Filter ledger" }).click();
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Food & Dining" }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("Lunch", { exact: true })).toBeVisible();
  // Verify Activity shows the new expense.
  if (isPhone) {
    await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("link", { name: "Activity" })
      .click();
  } else {
    await page
      .getByRole("navigation", { name: "Desktop navigation" })
      .getByRole("link", { name: "Activity" })
      .click();
  }
  await expect(page.getByText("Lunch", { exact: true })).toBeVisible();
  await expect(page.getByText(/You are owed ₹600/)).toBeVisible();

  // 5c. Approve an MCP client on /oauth/consent, exchange PKCE code, and revoke it in Settings.
  await connectAssistant(page);

  // Settings Connected apps shows the connection and can revoke it.
  await page.getByRole("link", { name: /Connected apps/ }).click();
  await expect(page.getByText("Playwright MCP")).toBeVisible();
  const setup = page.getByRole("region", { name: "Add another connected app" });
  const endpoint = await setup.getByLabel("Server URL", { exact: true }).inputValue();
  const geminiPath = `gemini.google.com/customize/connectors?mcp_url=${encodeURIComponent(endpoint).replace("%3A", ":")}`;
  const tablist = setup.getByRole("tablist", { name: "Assistants" });
  await tablist.getByRole("tab", { name: "Gemini" }).focus();

  for (const name of ["Gemini", "ChatGPT", "Claude", "Muse", "WhatsApp"]) {
    const tab = tablist.getByRole("tab", { name });
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(tab.locator("img")).toHaveJSProperty("complete", true);
    await expect(tab.locator("img")).not.toHaveJSProperty("naturalWidth", 0);

    const panel = setup.getByRole("tabpanel", { name });
    await expect(panel.getByRole("heading", { name: "Instructions" })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Supported", exact: true })).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Not supported" })).toBeVisible();

    await panel.getByRole("button", { name: `Set up ${name}` }).click();
    const dialog = page.getByRole("dialog", { name: `Set up ${name}` });
    await expect(dialog).toBeVisible();

    if (name === "Gemini" || name === "ChatGPT") {
      const path = name === "Gemini" ? geminiPath : "chatgpt.com/plugins";
      const link = dialog.getByRole("link", { name: `Open ${name} web setup` });
      const href = await link.getAttribute("href");
      if (testInfo.project.name === "phone") {
        expect(href).toContain(`intent://${path}#Intent;scheme=https;package=com.android.chrome;`);
      } else {
        expect(href?.split("#")[0]).toBe(`https://${path}`);
      }
      await expect(link).toHaveAttribute("target", testInfo.project.name === "phone" ? "_self" : "_blank");
    } else if (name === "Claude") {
      const link = dialog.getByRole("link", { name: isPhone ? "Open Claude app" : "Open Claude web setup" });
      await expect(link).toHaveAttribute("target", isPhone ? "_self" : "_blank");
      const webLink = isPhone ? dialog.getByRole("link", { name: "Set up Claude on the web" }) : link;
      const href = await webLink.evaluate((el: HTMLAnchorElement) => el.href);
      expect(new URL(href).searchParams.get("connectorUrl")).toBe(endpoint);
    } else if (name === "Muse") {
      const link = dialog.getByRole("link", { name: "Open Muse web chat" });
      await expect(link).toHaveAttribute("href", "https://muse.ai/chat");
      await expect(link).toHaveAttribute("target", "_blank");
    } else if (name === "WhatsApp") {
      const link = dialog.getByRole("link", { name: isPhone ? "Open WhatsApp app" : "Open WhatsApp Web" });
      await expect(link).toHaveAttribute("href", isPhone ? "whatsapp://" : "https://web.whatsapp.com/");
      await expect(link).toHaveAttribute("target", isPhone ? "_self" : "_blank");
      await expect(dialog.getByRole("link", { name: "check setup on your primary phone" }))
        .toHaveAttribute("href", "https://faq.whatsapp.com/1516007700293140");
    }

    await dialog.getByRole("button", { name: "Close setup dialog" }).click();
    await expect(dialog).toBeHidden();
    if (name !== "WhatsApp") {
      await tab.focus();
      await page.keyboard.press("ArrowRight");
    }
  }
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("No assistants connected yet.")).toBeVisible();
  await page.getByRole("button", { name: "Refresh connections" }).click();
  await expect(page.getByRole("button", { name: "Revoke" })).toHaveCount(0);

  await context.close();
});

test("checks discovery, appearance, live friend pictures and friend removal", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(testInfo.project.use.browserName === "webkit" ? 120_000 : 60_000);
  const isPhone = testInfo.project.use.isMobile;
  const unique = testInfo.project.name + "_" + Date.now().toString(36);
  const email = "friends." + unique + "@example.com";
  const username = "user_" + unique;
  await registerAndOnboard(page, email, "Anay E2E", username, "EUR");
  await saveProfilePicture(page);

  // Profile discovery returns the public profile without email.
  if (isPhone) {
    await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("link", { name: "Friends" })
      .click();
  } else {
    await page
      .getByRole("navigation", { name: "Desktop navigation" })
      .getByRole("link", { name: "Friends" })
      .click();
  }
  const addFriendSearch = page.getByRole("combobox", {
    name: "Search for a friend or guest",
  });
  await expect(addFriendSearch).toHaveCount(0);
  await page.getByRole("link", { name: "Add friend" }).press("Enter");
  await expect(page.getByRole("heading", { name: /Your friends/ })).toHaveCount(
    0,
  );
  await addFriendSearch.focus();
  await addFriendSearch.fill(email);
  await expect(
    page
      .getByRole("region", { name: "Profile discovery" })
      .getByText(`@${username}`),
  ).toBeVisible();

  await expect(
    page
      .getByRole("region", { name: "Profile discovery" })
      .locator('img[src*="/v0/b/"]'),
  ).toBeVisible();
  // Test Settings -> Appearance independent theme & mode switching + reload persistence.
  if (isPhone) {
    await page.getByRole("link", { name: "Profile and settings" }).click();
  } else {
    await page
      .getByRole("complementary", { name: "Desktop sidebar" })
      .getByRole("link", { name: /Anay E2E/ })
      .click();
  }
  await expect(page).toHaveURL(/\/app\/settings/);

  await page.getByRole("link", { name: /Appearance/ }).click();
  for (const accent of ["Graphite", "Teal", "Indigo"]) {
    await page.getByRole("radio", { name: new RegExp(accent) }).click();
    await expect(page.getByText("Appearance saved.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-accent", accent);
    for (const mode of ["Light", "Dark"]) {
      await page.getByRole("radio", { name: mode, exact: true }).click();
      await expect(page.getByText("Appearance saved.")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute(
        "data-dark",
        String(mode === "Dark"),
      );
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      ).toBe(true);
    }
  }

  // Switching accent preserves appearance mode.
  await page.getByRole("radio", { name: /Teal/ }).click();
  await expect(page.getByText("Appearance saved.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "Teal");
  await expect(page.locator("html")).toHaveAttribute("data-dark", "true");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "Teal");
  await expect(page.locator("html")).toHaveAttribute("data-dark", "true");
  await page.getByRole("link", { name: "All settings" }).click();
  await page
    .getByRole("link", { name: /Display name and default currency/ })
    .click();
  await expect(
    page.getByLabel("Default currency", { exact: true }),
  ).toContainText("EUR");
  // A friend sees the current photo, including removal, without a reload.
  // Isolate the second device so WebKit does not stall its Firestore stream.
  const peer = await browser.browserType().launch();
  try {
    const friend = await peer.newPage({
      locale: "en-IN",
      baseURL: testInfo.project.use.baseURL,
      viewport: testInfo.project.use.viewport,
      isMobile: testInfo.project.use.isMobile,
      hasTouch: testInfo.project.use.hasTouch,
      userAgent: testInfo.project.use.userAgent,
    });
    const friendEmail = "friend." + email;
    await registerAndOnboard(friend, friendEmail, "Priya E2E", "pal_" + unique);
    await friend.getByRole("navigation").getByRole("link", { name: "Friends" }).click();
    await expect(friend.getByRole("heading", { name: "Friends", exact: true })).toBeVisible();
    // Keep one live Firestore connection per person, including on mobile WebKit.
    await page.bringToFront();
    await page.getByRole("navigation").getByRole("link", { name: "Friends" }).click();
    await page.getByRole("link", { name: "Add friend" }).click();
    const friendSearch = page.getByRole("combobox", {
      name: "Search for a friend or guest",
    });
    await friendSearch.focus();
    await friendSearch.fill(friendEmail);
    await expect(friendSearch).toHaveValue(friendEmail);
    await page.getByRole("option", { name: /Priya E2E/ }).click();
    await expect(page).toHaveURL(/\/app\/friends\?tab=requests$/);
    await friend.bringToFront();
    await friend.getByRole("button", { name: /^Requests(?: \d+)?$/ }).click();
    await expect(friend.getByRole("button", { name: "Accept", exact: true })).toBeVisible({ timeout: 10000 });
    const requestPhoto = friend.locator('nav[aria-label="Friend list"] img[src*="/v0/b/"]');
    await expect(requestPhoto).toBeVisible({ timeout: 10000 });
    await friend.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(friend.getByText("No pending friend requests.")).toBeVisible({ timeout: 10000 });
    await friend.getByRole("button", { name: "Friends", exact: true }).click();
    await expect(
      friend.getByRole("navigation", { name: "Friend list" }).getByRole("link"),
    ).toHaveCount(1, { timeout: 10000 });
    const friendPhoto = friend.locator('nav[aria-label="Friend list"] img[src*="/v0/b/"]');
    await expect(friendPhoto).toBeVisible({ timeout: 10000 });
    await page.bringToFront();
    await page.goto("/app/settings?section=profile");
    await page.getByRole("button", { name: "Profile picture options" }).click();
    await page.getByRole("menuitem", { name: "Remove picture" }).click();
    await expect(page.getByText("Profile picture removed.")).toBeVisible();
    await friend.bringToFront();
    await expect(friendPhoto).toHaveCount(0);
    await friend.getByRole("navigation", { name: "Friend list" }).getByRole("link").first().click();
    await expect(friend).toHaveURL(/\/app\/friends\/.+/);
    await friend.getByRole("button", { name: "Settings" }).click();
    await expect(friend).toHaveURL(/\/app\/friends\/.+\/settings/);
    await friend.getByRole("button", { name: /^Remove / }).click();
    await expect(
      friend.getByRole("alertdialog", { name: /^Remove .+\?$/ }),
    ).toBeVisible();
    await friend.getByRole("button", { name: "Remove friend" }).click();
    await expect(friend).toHaveURL(/\/app\/friends$/);
    await expect(friend.getByText(/^No friends yet\./)).toBeVisible({ timeout: 10000 });
  } finally {
    await peer.close();
  }

  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
});

test("cancels and confirms deleting a solo group", async ({ page }, testInfo) => {
  const user = "solo_" + testInfo.project.name + "_" + Date.now().toString(36);
  await registerAndOnboard(page, user + "@example.com", "Solo Test", user);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Temporary trip");
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settings" })
    .click();
  const remove = page.getByRole("button", { name: "Delete group", exact: true });
  await expect(page.getByRole("button", { name: "Archive group", exact: true })).toBeVisible();
  await remove.press("Enter");
  const dialog = page.getByRole("alertdialog", { name: "Delete Temporary trip?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await waitForOverlayDismissal(page);
  await remove.click();
  await expect(dialog).toContainText("all group records and pictures are permanently deleted");
  await dialog.getByRole("button", { name: "Delete group" }).click();
  await expect(page).toHaveURL(/\/app\/groups$/);
  await page.reload();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByText("Personal", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Temporary trip")).toHaveCount(0);
});

test("a former member can cancel then confirm removing a group", async ({ page }, testInfo) => {
  const user = "past_" + testInfo.project.name + "_" + Date.now().toString(36);
  await registerAndOnboard(page, user + "@example.com", "Former Test", user);
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Finished trip");
  const created = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/createGroup"));
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const { group } = (await (await created).json()).result;
  await expect(page.getByRole("heading", { name: "Finished trip" })).toBeVisible();
  const env = await initializeTestEnvironment({
    projectId: "demo-billmates", firestore: { host: "127.0.0.1", port: 8080 },
  });
  try {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, "groups", group.groupId, "members", group.createdBy), {
        status: "former", leftAt: new Date().toISOString(),
      });
      await updateDoc(doc(db, "groups", group.groupId), {
        archived: true, activeMemberUids: [], memberCount: 0,
      });
    });
  } finally {
    await env.cleanup();
  }
  const remove = page.getByRole("button", { name: "Remove from list" });
  await remove.press("Enter");
  const dialog = page.getByRole("alertdialog", { name: "Remove Finished trip from your list?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await waitForOverlayDismissal(page);
  await remove.click();
  await dialog.getByRole("button", { name: "Remove from list" }).click();
  await expect(page).toHaveURL(/\/app\/groups$/);
  await page.reload();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByText("Personal", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Finished trip")).toHaveCount(0);
});

test("adds and removes the last guest from the Friends directory", async ({ page }, testInfo) => {
  const user = "guest_" + testInfo.project.name + "_" + Date.now().toString(36);
  await registerAndOnboard(page, user + "@example.com", "Guest Test", user);
  // The discovery test covers the link. Start directly on the guest form.
  await page.goto("/app/friends/add");
  const search = page.getByRole("combobox", { name: "Search for a friend or guest" });
  await search.focus();
  await search.fill("Temp Guest");
  await expect(search).toHaveValue("Temp Guest");
  await page.getByRole("option", { name: /Temp Guest.*guest/i }).click();
  await expect(page).toHaveURL(/\/app\/friends$/);
  await page.getByRole("button", { name: "Guests", exact: true }).click();
  await expect(page.getByText("Temp Guest")).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Remove Temp Guest" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Remove Temp Guest?" });
  await dialog.getByRole("button", { name: "Remove guest" }).click();
  await expect(page.getByText("No guests yet.")).toBeVisible({ timeout: 10000 });
});

test("supports Phase 4 expense panels, personal expense, edits, soft deletion, settlements, undo, archive and QR invites", async ({
  browser,
}, testInfo) => {
  test.setTimeout(60_000);

  const unique = `p4_${testInfo.project.name}_${Date.now().toString(36)}`;
  const email = `e2e.${unique}@example.com`;
  const username = `u_${unique}`;

  const context = await browser.newContext({
    locale: "en-IN",
  });
  const page = await context.newPage();

  await page.goto("/auth?mode=register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("StrongPass123!");
  await page
    .locator("form")
    .getByRole("button", { name: "Create account" })
    .click();

  await expect(page).toHaveURL(/\/verify-email/);
  await verifyEmailInEmulator(email);
  await page.getByRole("button", { name: "I’ve verified my email" }).click();
  await expect(page).toHaveURL(/\/onboarding/);

  await page.getByLabel("Display name").fill("Anay P4");
  await page.getByLabel("Unique username").fill(username);
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app\/home/);

  // 1. Create a group with Priya & Dev.
  await page.goto("/app/groups?create=1");
  await page.getByLabel("Group name").fill("Phase 4 Trip");
  await page
    .getByRole("button", { name: "+ Add Priya & Dev (test members)" })
    .click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Phase 4 Trip" }),
  ).toBeVisible();

  // 2. Build an itemized split, return to the expense and save once.
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Add expense" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add expense" });
  await dialog.getByLabel("Description").fill("Group feast");
  await dialog.getByRole("button", { name: /^Split/ }).click();
  await dialog.getByRole("button", { name: "Itemized" }).click();
  await expect(dialog.getByText("Items", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Line items")).toHaveCount(0);
  await dialog.getByLabel("Item 1 description").fill("Pasta");
  await dialog.getByLabel("Item 1 amount").fill("600");
  await dialog.getByRole("button", { name: "Add item" }).click();
  const removeItem1 = dialog.getByRole("button", { name: "Remove item 1" });
  await expect(removeItem1).toBeVisible();
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  for (const control of [
    dialog.getByLabel("Item 1 description"),
    dialog.getByLabel("Item 1 amount"),
    removeItem1,
  ]) {
    const fits = await control.evaluate((el) => {
      const card = el.closest("div.rounded-xl");
      if (!card) return false;
      const elRect = el.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      return elRect.left >= cardRect.left - 1 && elRect.right <= cardRect.right + 1;
    });
    expect(fits).toBe(true);
  }
  if (originalViewport) {
    await page.setViewportSize(originalViewport);
  }
  await dialog.getByRole("button", { name: "Remove item 2" }).click();
  await dialog.getByLabel("Tax", { exact: true }).fill("60");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText(/itemized split/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /Group feast ₹660/ })).toBeVisible();

  // 3. Edit Group feast description via ExpenseDetailModal and verify revision history.
  await page.getByRole("button", { name: /Group feast/ }).click();
  const detailDialog = page.getByRole("dialog", { name: /Group feast/ });
  await expect(detailDialog).toBeVisible();
  await detailDialog.getByRole("button", { name: "Edit expense" }).click();

  const editDialog = page.getByRole("dialog", { name: "Edit expense" });
  await editDialog
    .getByLabel("Description", { exact: true })
    .fill("Group feast edited");
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(editDialog).toBeHidden();
  await expect(
    page.getByText("Group feast edited", { exact: true }),
  ).toBeVisible();

  // 4. Record a repayment (via suggested settlements -> back -> custom) and undo/delete it.
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settle", exact: true })
    .click();
  const settleDialog = page.getByRole("dialog", { name: "Record settlement" });
  const suggested = settleDialog.getByRole("list", { name: "Suggested settlements" });
  await expect(suggested).toBeVisible();
  await suggested.getByRole("listitem").first().click();
  await expect(settleDialog.getByLabel("Amount")).not.toHaveValue("");
  await settleDialog.getByRole("button", { name: "Back to suggested settlements" }).click();
  await expect(suggested).toBeVisible();
  await settleDialog.getByRole("button", { name: /Custom settlement/i }).click();
  await expect(settleDialog.getByLabel("Amount")).toHaveValue("");
  await settleDialog.getByLabel("Amount").fill("100");
  await settleDialog
    .getByRole("button", { name: "Record settlement", exact: true })
    .click();
  await expect(settleDialog).toBeHidden();
  await expect(
    page
      .getByRole("status")
      .filter({ hasNotText: /^(Loaded |Partial history for |No entries for |Expense saved|Expense change undone)/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /paid/i }).first().click();
  const settleDetail = page.getByRole("dialog", { name: /paid/i });
  await settleDetail.getByRole("button", { name: "Delete", exact: true }).click();
  await settleDetail
    .getByRole("button", { name: "Confirm delete", exact: true })
    .click();
  await expect(settleDetail).toBeHidden();
  await page.getByRole("button", { name: "Filter ledger" }).click();
  await page.getByRole("checkbox", { name: /Show deleted/ }).click();
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("[Undone]").first()).toBeVisible();

  // 5. Soft-delete Group feast edited with confirmation dialog.
  await page.getByRole("button", { name: /Group feast edited/ }).click();
  await page
    .getByRole("dialog", { name: /Group feast edited/ })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  const confirmDel = page.getByRole("alertdialog", {
    name: /Delete "Group feast edited"\?/,
  });
  await expect(confirmDel).toBeVisible();
  await confirmDel
    .getByRole("button", { name: "Delete expense", exact: true })
    .click();
  await expect(page.getByText(/Group feast edited \[Deleted\]/)).toBeVisible();

  // 6. Archive & unarchive the group with confirmation dialog.
  await page
    .getByRole("region", { name: "Selected group details" })
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(page.getByRole("button", { name: "Delete group" })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Archive group", exact: true })
    .click();
  const confirmArchive = page.getByRole("alertdialog", {
    name: /Archive Phase 4 Trip\?/,
  });
  await confirmArchive
    .getByRole("button", { name: "Archive group", exact: true })
    .click();
  await expect(page.getByText("Archived (read-only)")).toBeVisible();
  await page.getByRole("button", { name: "Unarchive group" }).click();
  await expect(page.getByText("Archived (read-only)")).toBeHidden();

  // 7. Personal expense with custom category & tags + Friend QR invitation.
  await page.goto("/app/friends");
  await page.getByRole("link", { name: "Add friend" }).click();
  await expect(
    page.getByRole("button", { name: "Guest", exact: true }),
  ).toHaveCount(0);
  const guestSearch = page.getByRole("combobox", {
    name: "Search for a friend or guest",
  });
  await expect(guestSearch).toBeVisible();
  await guestSearch.focus();
  await guestSearch.fill("Dev Guest");
  await expect(guestSearch).toHaveValue("Dev Guest");
  await expect(
    page.getByRole("option", { name: /Dev Guest/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "QR invite", exact: true }).click();
  await expect(guestSearch).toHaveCount(0);
  await page.getByRole("button", { name: "Friend QR invite" }).click();
  await expect(
    page.getByRole("region", { name: "Friend QR invitation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Friend invite QR code" }),
  ).toBeVisible();

  await context.close();
});
