import { expect } from "@playwright/test";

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
