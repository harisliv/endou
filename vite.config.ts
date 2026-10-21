import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: [
      "legacy/**",
      "**/routeTree.gen.ts",
      "**/convex/_generated/**",
      "**/*.md",
      ".claude/**",
    ],
  },
  lint: {
    ignorePatterns: ["legacy/**", "**/routeTree.gen.ts", "**/convex/_generated/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
