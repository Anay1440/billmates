import { createHash } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export async function connectAssistant(page: Page) {
  const codeVerifier = "e2e_verifier_abcdefghijklmnopqrstuvwxyz_0123456789";
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const redirectUri = new URL("/app/settings", page.url()).href;
  const regRes = await page.request.post("/oauth/register", {
    data: {
      client_name: "Playwright MCP",
      redirect_uris: [redirectUri],
    },
  });
  expect(regRes.status()).toBe(201);
  const { client_id: mcpClientId } = (await regRes.json()) as {
    client_id: string;
  };
  await page.goto(
    `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(mcpClientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&scope=mcp%3Aread%20mcp%3Awrite&state=e2e`,
  );
  await expect(
    page.getByRole("heading", { name: "Authorize assistant access" }),
  ).toBeVisible();
  await expect(
    page.getByText("Playwright MCP wants to connect to BillMates"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Approve access" }).click();
  await expect(page).toHaveURL(/\/app\/settings\?code=/);

  const authCode = new URL(page.url()).searchParams.get("code");
  expect(authCode).toBeTruthy();
  const tokenRes = await page.request.post("/oauth/token", {
    data: {
      grant_type: "authorization_code",
      code: authCode,
      redirect_uri: redirectUri,
      client_id: mcpClientId,
      code_verifier: codeVerifier,
    },
  });
  expect(tokenRes.status()).toBe(200);
  return ((await tokenRes.json()) as { access_token: string }).access_token;
}
