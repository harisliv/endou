import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {
    singleQuote: true,
    printWidth: 120,
    ignorePatterns: [
      // One theme or font per line reads better than the wrapped form.
      '**/story/themes.ts',
      '**/story/fonts.ts',
      'legacy/**',
      '**/routeTree.gen.ts',
      '**/convex/_generated/**',
      '**/*.md',
      '.claude/**',
      // The native projects Capacitor generates (apps/mobile): Xcode and Gradle own their formatting.
      'apps/mobile/ios/**',
      'apps/mobile/android/**',
    ],
  },
  lint: {
    ignorePatterns: [
      'legacy/**',
      '**/routeTree.gen.ts',
      '**/convex/_generated/**',
      'apps/mobile/ios/**',
      'apps/mobile/android/**',
    ],
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        // Remotion's Easing helpers are plain functions, not methods that need `this`.
        files: ['packages/story/**'],
        rules: { 'typescript/unbound-method': 'off' },
      },
      {
        // Domain logic stays plain TypeScript so a native app can share it.
        // DOM globals are kept out by packages/core/tsconfig.json (lib ES2023 only).
        files: ['packages/core/**'],
        rules: {
          'no-restricted-imports': [
            'error',
            {
              paths: ['react', 'react-dom', 'remotion'],
              patterns: ['@remotion/*', 'react-dom/*', '@endou/story', '@endou/story/*'],
            },
          ],
        },
      },
    ],
  },
  run: {
    cache: true,
  },
});
