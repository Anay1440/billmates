import { expect, test } from "vitest";
import { ASSISTANT_DETAILS } from "../../apps/web/src/pages/assistantDetails";
import { assistantLinks } from "../../apps/web/src/pages/assistantLinks";
import { getRedirectMode } from "../../apps/web/src/components/AssistantSetupDialog";

test("every assistant link has instructions, supported, and not-supported details", () => {
  const links = assistantLinks("https://billmates.web.app");
  for (const link of links) {
    const detail = ASSISTANT_DETAILS[link.name];
    expect(detail, `Missing detail for ${link.name}`).toBeDefined();
    expect(detail.summary.length).toBeGreaterThan(0);
    expect(detail.instructions.length).toBeGreaterThan(0);
    expect(detail.supported.length).toBeGreaterThan(0);
    expect(detail.notSupported.length).toBeGreaterThan(0);
  }
});

test("getRedirectMode reports app or web setup per platform", () => {
  const desktop = assistantLinks("https://billmates.web.app");
  expect(getRedirectMode(desktop[0])).toBe("web"); // Gemini
  expect(getRedirectMode(desktop[1])).toBe("web"); // ChatGPT
  expect(getRedirectMode(desktop[2])).toBe("web"); // Claude
  expect(getRedirectMode(desktop[3])).toBe("web"); // Muse
  expect(getRedirectMode(desktop[4])).toBe("web"); // WhatsApp

  const android = assistantLinks("https://billmates.web.app", "Android Chrome/130");
  expect(getRedirectMode(android[0])).toBe("web"); // Gemini intent to Chrome
  expect(getRedirectMode(android[1])).toBe("web"); // ChatGPT intent to Chrome
  expect(getRedirectMode(android[2])).toBe("app"); // Claude intent to app
  expect(getRedirectMode(android[3])).toBe("web"); // Muse
  expect(getRedirectMode(android[4])).toBe("app"); // WhatsApp app

  const ios = assistantLinks("https://billmates.web.app", "iPhone", 5);
  expect(getRedirectMode(ios[0])).toBe("web");
  expect(getRedirectMode(ios[1])).toBe("web");
  expect(getRedirectMode(ios[2])).toBe("app");
  expect(getRedirectMode(ios[3])).toBe("web");
  expect(getRedirectMode(ios[4])).toBe("app");
});
