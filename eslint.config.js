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
    ],
  },
  {
    files: ["**/*.{ts,tsx,mjs,js}"],
    extends: [js.configs.recommended, ...ts.configs.recommended],
    rules: { "no-undef": "off" },
  },
);
