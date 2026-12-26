import { defineConfig } from "oxfmt";

export default defineConfig({
  printWidth: 100,
  semi: true,
  singleQuote: false,
  endOfLine: "lf",
  insertFinalNewline: true,
  ignorePatterns: [
    "dist/**",
    "playwright-report/**",
    "test-results/**",
    ".stryker-tmp/**",
    "reports/**",
    "node_modules/**",
    "package-lock.json",
  ],
  sortImports: {
    customGroups: [
      {
        groupName: "react",
        elementNamePattern: ["react", "react-dom", "react/**"],
      },
      {
        groupName: "tauri",
        elementNamePattern: ["@tauri-apps/**"],
      },
    ],
    groups: [
      "builtin",
      "react",
      "tauri",
      "external",
      ["internal", "subpath"],
      ["parent", "sibling", "index"],
      "style",
      "unknown",
    ],
    newlinesBetween: true,
    order: "asc",
    ignoreCase: true,
  },
  sortTailwindcss: {
    stylesheet: "./src/index.css",
    functions: ["clsx", "cn"],
  },
  sortPackageJson: {
    sortScripts: true,
  },
});
