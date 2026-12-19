import { expect, type Page } from "@playwright/test";

const authBase = "http://127.0.0.1:9099";
type Verification = { email: string; oobCode: string; requestType: string };

export async function verifyEmailInEmulator(email: string) {
  // The verification screen can render before Auth finishes sending the email.
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(
          authBase + "/emulator/v1/projects/demo-billmates/oobCodes",
        );
        const { oobCodes } = (await response.json()) as {
          oobCodes: Verification[];
        };
        code = oobCodes
          .reverse()
          .find(
            (entry) =>
              entry.email.toLowerCase() === email.toLowerCase() &&
              entry.requestType === "VERIFY_EMAIL",
          )?.oobCode;
        return Boolean(code);
      },
      { message: "Waiting for Auth emulator verification email" },
    )
    .toBe(true);

  const result = await fetch(
    authBase + "/identitytoolkit.googleapis.com/v1/accounts:update?key=demo",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oobCode: code }),
    },
  );
  expect(result.ok, "Auth emulator accepted the verification code").toBe(true);
}

export async function registerAndOnboard(
  page: Page,
  email: string,
  displayName: string,
  username: string,
  currency: "INR" | "EUR" = "INR",
) {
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
  await page.getByLabel("Display name").fill(displayName);
  await page.getByLabel("Unique username").fill(username);
  await page.getByLabel("Default currency").click();
  await page.getByRole("option", { name: new RegExp("^" + currency) }).click();
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/app\/home/);
}
