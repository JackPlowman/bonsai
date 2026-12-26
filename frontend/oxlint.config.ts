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
  ignorePatterns: [
    "dist/**",
    "playwright-report/**",
    "test-results/**",
    ".stryker-tmp/**",
    "reports/**",
    "node_modules/**",
  ],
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
          {
            name: "@tauri-apps/api/event",
            message:
              "Import Tauri event wrappers from '@/api/client' instead of '@tauri-apps/api/event'.",
          },
          {
            name: "@tauri-apps/plugin-dialog",
            message:
              "Import native dialog helpers from '@/api/client' instead of '@tauri-apps/plugin-dialog'.",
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
