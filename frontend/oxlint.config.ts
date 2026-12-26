import { defineConfig } from "oxlint";

export default defineConfig({
  options: {
    typeAware: true,
  },
  plugins: ["typescript", "react", "jsx-a11y", "import"],
  categories: {
    correctness: "error",
    suspicious: "warn",
  },
  ignorePatterns: ["dist/**", "playwright-report/**", "test-results/**", "node_modules/**"],
  rules: {
    "typescript/no-floating-promises": "error",
    "typescript/no-misused-promises": "error",
    "react/react-in-jsx-scope": "off",
    "react/rules-of-hooks": "error",
    "react/exhaustive-deps": "error",
    "no-underscore-dangle": [
      "warn",
      {
        allow: ["__BONSAI_MOCK_IPC__", "__TAURI_INTERNALS__"],
      },
    ],
    "no-restricted-imports": [
      "error",
      {
        paths: [
          {
            name: "@tauri-apps/api/core",
            message:
              "Import Tauri IPC wrappers from '@/api/client' instead of '@tauri-apps/api/core'.",
          },
        ],
      },
    ],
  },
  overrides: [
    {
      files: ["src/api/**"],
      rules: {
        "no-restricted-imports": "off",
      },
    },
    {
      files: ["src/main.tsx", "src/test/setup.ts"],
      rules: {
        "import/no-unassigned-import": "off",
      },
    },
  ],
});
