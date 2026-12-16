// Publish standalone documents alongside the SPA. The same file routes work in development.
// Only the build uses React's static markup writer. The documents ship without any JavaScript.
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin } from 'vite-plus';
import { Privacy } from './src/app/legal/Privacy';
import { Terms } from './src/app/legal/Terms';

export function legalPages(): Plugin {
  return {
    name: 'endou-legal-pages',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset') throw new Error('Missing SPA entry');
        const shell = String(index.source).replace(
          /\s*(?:<script\b[^>]*><\/script>|<link rel="modulepreload"[^>]*>)/g,
          '',
        );
        for (const [path, title, page] of [
          ['privacy', 'Privacy policy', <Privacy />],
          ['terms', 'Terms of service', <Terms />],
        ] as const) {
          this.emitFile({
            type: 'asset',
            fileName: `${path}/index.html`,
            source: shell
              .replace('<title>endou</title>', `<title>${title} · endou</title>`)
              .replace('<div id="root"></div>', () => renderToStaticMarkup(page)),
          });
        }
      },
    },
  };
}
