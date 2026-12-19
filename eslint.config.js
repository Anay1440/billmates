import js from "@eslint/js";
import ts from "typescript-eslint";

export default ts.config(
  {
    ignores: [
      "**/dist/**",
      "functions/lib/**",
      "playwright-report/**",
      "test-results/**",
      ".firebase/**",
      ".github/modernize/**",
    ],
  },
  {
    files: ["**/*.{ts,tsx,mjs,js}"],
    extends: [js.configs.recommended, ...ts.configs.recommended],
    rules: { "no-undef": "off" },
  },
  {
    files: ["**/*.{ts,tsx,mjs,js}"],
    ignores: [
      "tests/**",
      "**/*.test.*",
      "**/*.spec.*",
      "**/*.config.*",
      "**/vite.config.*",
      "**/playwright*.config.*",
      "eslint.config.js",
    ],
    rules: {
      "max-lines": [
        "warn",
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
    },
  },
);
