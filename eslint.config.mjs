import globals from "globals";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".next/**",
    "**/.pnpm-store/**",
    "out/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "data/**",
    "uploads/**",
    ".tailscale/**",
  ]),
  js.configs.recommended,
  { files: ["designs/**/*.js"], languageOptions: { globals: globals.browser } },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [ts.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
);
