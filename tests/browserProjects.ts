import { devices } from "@playwright/test";

export const projects = [
  {
    name: "phone",
    use: { ...devices["Pixel 5"], browserName: "chromium" as const },
  },
  {
    name: "ios",
    use: { ...devices["iPhone 13"], browserName: "webkit" as const },
  },
  { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
];
