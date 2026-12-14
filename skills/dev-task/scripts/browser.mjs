// Opens a browser in any project: prefers the project's own Playwright, then the
// copy installed next to this file; prefers Playwright's Chromium, then the
// Chrome or Edge already on the machine.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PACKAGES = ['playwright', '@playwright/test', 'playwright-core'];

export function findPlaywright(project = process.cwd()) {
  for (const base of [resolve(project), join(resolve(project), 'frontend'), here]) {
    const require = createRequire(join(base, 'noop.js'));
    for (const name of PACKAGES) {
      try {
        const module = require(name);
        if (module.chromium) return { chromium: module.chromium, devices: module.devices, from: require.resolve(name) };
      } catch { /* not installed here */ }
    }
  }
  throw new Error(`Playwright not found. Install it once with: npm install --prefix "${here}"`);
}

export async function openBrowser({ project, headless = true, ...options } = {}) {
  const found = findPlaywright(project);
  const attempts = existsSync(found.chromium.executablePath()) ? [{}] : [];
  attempts.push({ channel: 'chrome' }, { channel: 'msedge' });
  const failures = [];
  for (const attempt of attempts) {
    try {
      return await found.chromium.launch({ headless, ...options, ...attempt });
    } catch (error) {
      failures.push(`${attempt.channel || 'chromium'}: ${String(error.message).split('\n')[0]}`);
    }
  }
  throw new Error(`No browser could start. Install one with "npx playwright install chromium".\n${failures.join('\n')}`);
}
