// ESLint flat config for the whole monorepo: `npm run lint` from the root.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    ignores: [
      "**/node_modules/**", "**/dist/**", "coverage/**", "playwright-report/**", "test-results/**", "test-reports/**",
      "backend/.pgdata/**", "backend/uploads*/**", "ai-service/**", "docs/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // Leading underscore marks an intentionally unused parameter (e.g. Express `_req`, `_next`).
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
  { files: ["backend/**/*.ts", "e2e/**/*.ts", "*.ts", "**/*.mjs"], languageOptions: { globals: globals.node } },
  {
    files: ["frontend/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "warn" },
  },
);
