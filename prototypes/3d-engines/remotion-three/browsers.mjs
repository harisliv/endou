// Playwright launchers. Chromium means the installed Google Chrome with the real GPU.
import { chromium, firefox, webkit } from 'playwright';

export const ENGINES = { chromium, firefox, webkit };

export function launch(name, { headless = true } = {}) {
  if (name === 'chromium')
    return chromium.launch({ channel: 'chrome', headless, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  return ENGINES[name].launch({ headless });
}
