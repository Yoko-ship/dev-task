#!/usr/bin/env node
// Opens pages at several sizes and themes, saves screenshots and the visible
// text, and lists mechanical problems. It finds candidates; a person or agent
// looking at the screenshots decides what they mean.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openBrowser } from './browser.mjs';
import { inspectPage, scrollTo } from './page-checks.mjs';

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const HELP = `Usage: node ui-sweep.mjs --out <dir> [options] <full-url> [<full-url> ...]

  --out <dir>             where screenshots, page text and report.json go (required)
  --viewports <list>      desktop,tablet,phone            (default desktop,phone)
  --themes <list>         light,dark                      (default light,dark)
  --screens <n>           screenshots per page, scrolling (default 4)
  --wait <ms>             extra settling time             (default 500)
  --storage-state <file>  Playwright storage state, for pages behind a login
  --init-script <file>    JS run before each page loads (set a theme, mark test traffic)
  --project <dir>         project whose Playwright to use (default current directory)

Exit code: 0 every page opened, 1 a page did not open, 2 wrong usage.
Findings do not change the exit code.`;

function readOptions() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        out: { type: 'string' }, viewports: { type: 'string', default: 'desktop,phone' },
        themes: { type: 'string', default: 'light,dark' }, screens: { type: 'string', default: '4' },
        wait: { type: 'string', default: '500' }, 'storage-state': { type: 'string' },
        'init-script': { type: 'string' }, project: { type: 'string', default: process.cwd() },
        help: { type: 'boolean', default: false },
      },
    });
    if (values.help) { console.log(HELP); process.exit(0); }
    const viewports = values.viewports.split(',');
    const themes = values.themes.split(',');
    const unknown = [...viewports.filter((v) => !VIEWPORTS[v]), ...themes.filter((t) => !['light', 'dark'].includes(t))];
    if (unknown.length) throw new Error(`Unknown viewport or theme: ${unknown.join(', ')}`);
    if (!values.out) throw new Error('--out is required');
    if (!positionals.length) throw new Error('Give at least one full URL');
    for (const url of positionals) {
      if (!/^(https?|file):\/\//.test(url)) throw new Error(`Not a full URL: ${url} (a bare path may have been rewritten by the shell)`);
    }
    const screens = Number(values.screens);
    const wait = Number(values.wait);
    if (!Number.isInteger(screens) || screens < 1 || !(wait >= 0)) throw new Error('--screens must be 1 or more and --wait 0 or more');
    return { ...values, viewports, themes, screens, wait, urls: positionals, out: resolve(values.out) };
  } catch (error) {
    console.error(`${error.message}\n\n${HELP}`);
    process.exit(2);
  }
}

const slug = (url) => {
  const { pathname, search, hash } = new URL(url);
  return (pathname + search + hash).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'home';
};

async function sweepPage(browser, options, url, index, viewport, theme) {
  const result = { url, viewport, theme, screenshots: [], consoleErrors: [], failedRequests: [], findings: {} };
  const context = await browser.newContext({
    ...VIEWPORTS[viewport], colorScheme: theme,
    ...(options['storage-state'] && { storageState: options['storage-state'] }),
  });
  try {
    if (options['init-script']) await context.addInitScript(readFileSync(options['init-script'], 'utf8'));
    const page = await context.newPage();
    const note = (list, text) => { if (!list.includes(text) && list.length < 15) list.push(text); };
    page.on('console', (m) => { if (m.type() === 'error') note(result.consoleErrors, m.text().slice(0, 300)); });
    page.on('pageerror', (e) => note(result.consoleErrors, `Uncaught: ${e.message.slice(0, 300)}`));
    page.on('response', (r) => { if (r.status() >= 400) note(result.failedRequests, `${r.status()} ${r.request().method()} ${r.url()}`); });
    page.on('requestfailed', (r) => {
      const reason = r.failure()?.errorText || '';
      if (!reason.includes('ERR_ABORTED')) note(result.failedRequests, `${reason} ${r.url()}`);
    });

    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    if (response && response.status() >= 400) result.error = `The page itself answered ${response.status()}`;
    // Live pages may never go quiet, so waiting for silence is best effort.
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => { result.neverIdle = true; });
    await page.waitForTimeout(options.wait);
    if (page.url() !== url) result.endedAt = page.url();

    const base = `${index + 1}-${slug(url)}-${viewport}-${theme}`;
    const hash = createHash('sha256');
    let { height, step } = await page.evaluate(scrollTo, 0);
    for (let screen = 0; screen < options.screens && (screen === 0 || screen * step < height - 4); screen += 1) {
      if (screen) {
        ({ height, step } = await page.evaluate(scrollTo, screen * step));
        await page.waitForTimeout(250);
      }
      const file = `${base}-${screen + 1}.png`;
      hash.update(await page.screenshot({ path: join(options.out, file), animations: 'disabled' }));
      result.screenshots.push(file);
    }
    result.screensInPage = Math.ceil(height / step);
    result.imageHash = hash.digest('hex');
    await page.evaluate(scrollTo, 0);

    const inspected = await page.evaluate(inspectPage, { phone: viewport === 'phone', limit: 8 });
    result.title = inspected.title;
    result.findings = inspected.findings;
    result.textFile = `${base}.txt`;
    writeFileSync(join(options.out, result.textFile), inspected.text);
  } catch (error) {
    result.error = String(error.message).split('\n')[0];
  } finally {
    await context.close();
  }
  return result;
}

function describe(result) {
  const lines = [`\n## ${result.url}  [${result.viewport}, ${result.theme}]`];
  if (result.error) lines.push(`  PAGE PROBLEM: ${result.error}`);
  if (result.endedAt) lines.push(`  redirected to: ${result.endedAt}`);
  if (result.screenshots.length) lines.push(`  screenshots: ${result.screenshots.join(', ')} (page is ${result.screensInPage} screens tall)`);
  if (result.sameAs) lines.push(`  looks identical to ${result.sameAs}: the site ignores the system theme, has one theme, or keeps it in its own setting`);
  for (const text of result.consoleErrors) lines.push(`  console: ${text}`);
  for (const text of result.failedRequests) lines.push(`  request: ${text}`);
  for (const [kind, { count, examples }] of Object.entries(result.findings)) {
    lines.push(`  ${kind} (${count}):`, ...examples.map((e) => `    - ${e}`));
  }
  return lines.join('\n');
}

const options = readOptions();
mkdirSync(options.out, { recursive: true });
let browser;
try {
  browser = await openBrowser({ project: options.project });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const results = [];
for (const [index, url] of options.urls.entries()) {
  for (const viewport of options.viewports) {
    let first;
    for (const theme of options.themes) {
      const result = await sweepPage(browser, options, url, index, viewport, theme);
      if (first?.imageHash && first.imageHash === result.imageHash) result.sameAs = first.theme;
      first ||= result;
      results.push(result);
      console.log(describe(result));
    }
  }
}
await browser.close();
writeFileSync(join(options.out, 'report.json'), JSON.stringify(results, null, 2));
console.log(`\nSaved to ${options.out} (report.json, screenshots, page text)`);
process.exitCode = results.some((r) => r.error) ? 1 : 0;
