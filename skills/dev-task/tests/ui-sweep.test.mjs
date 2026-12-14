import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, '..', 'scripts', 'ui-sweep.mjs');
const out = mkdtempSync(join(tmpdir(), 'ui-sweep-'));
let server;
let base;

before(async () => {
  server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    if (pathname === '/sign-in') { response.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'member=1; Path=/' }).end('<p>Signed in</p>'); return; }
    if (pathname === '/members') { response.writeHead(request.headers.cookie?.includes('member=1') ? 200 : 401, { 'content-type': 'text/html' }).end('<p>Members</p>'); return; }
    const file = join(here, 'fixtures', new URL(request.url, 'http://x').pathname.slice(1));
    if (!existsSync(file)) { response.writeHead(404).end('no'); return; }
    response.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); rmSync(out, { recursive: true, force: true }); });

// Run from an empty folder: the tool must work in a project without Playwright.
const run = (...args) => new Promise((done) => {
  const child = spawn(process.execPath, [script, ...args], { cwd: out });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  child.on('close', (code) => done({ code, output }));
});
const report = (name) => JSON.parse(readFileSync(join(out, name, 'report.json'), 'utf8'));

test('reports every planted fault', async () => {
  const { code, output } = await run('--out', join(out, 'broken'), '--viewports', 'phone', '--themes', 'light,dark', `${base}/broken.html`);
  assert.equal(code, 0, output);
  const [light, dark] = report('broken');
  for (const kind of ['page-scrolls-sideways', 'sticks-out-of-window', 'text-cut-off', 'text-shortened-with-ellipsis',
    'low-contrast', 'broken-image', 'control-without-name', 'small-tap-target', 'duplicate-id']) {
    assert.ok(light.findings[kind], `${kind} missing\n${output}`);
  }
  const raw = light.findings['raw-text'].examples.join('\n');
  for (const label of ['broken value', 'code-style name', 'machine timestamp', 'long unrounded number', 'translation key', 'unfilled template']) {
    assert.match(raw, new RegExp(label));
  }
  assert.match(light.consoleErrors.join('\n'), /planted console error[\s\S]*planted crash/);
  assert.match(light.failedRequests.join('\n'), /404 GET .*missing\.png/);
  assert.equal(dark.sameAs, 'light');
  assert.ok(light.screenshots.length > 1);
});

test('stays quiet on a healthy page', async () => {
  const { output } = await run('--out', join(out, 'clean'), `${base}/clean.html`);
  for (const result of report('clean')) {
    assert.deepEqual(result.findings, {}, output);
    assert.equal(result.sameAs, undefined);
  }
});

test('notices a page with no phone layout', async () => {
  await run('--out', join(out, 'desktop-only'), '--themes', 'light', `${base}/desktop-only.html`);
  const [desktop, phone] = report('desktop-only');
  assert.equal(desktop.findings['no-phone-layout'], undefined);
  assert.ok(phone.findings['no-phone-layout']);
});

test('photographs an app that scrolls inside a panel', async () => {
  await run('--out', join(out, 'panel'), '--viewports', 'desktop', '--themes', 'light', `${base}/panel.html`);
  assert.equal(report('panel')[0].screenshots.length, 3);
});

test('a page that does not open fails the run', async () => {
  assert.equal((await run('--out', join(out, 'gone'), '--viewports', 'phone', '--themes', 'light', `${base}/nope.html`)).code, 1);
  const wrong = await run('--out', join(out, 'bad'), '/market');
  assert.equal(wrong.code, 2);
  assert.match(wrong.output, /Not a full URL/);
});

test('a saved sign-in opens pages that need one', async () => {
  const saver = join(here, '..', 'scripts', 'save-login.mjs');
  const state = join(out, 'state.json');
  const save = (...args) => new Promise((done) => {
    spawn(process.execPath, [saver, '--headless', '--timeout', '2', ...args], { cwd: out, stdio: 'ignore' }).on('close', done);
  });
  const sweep = async (name, ...args) => (await run('--out', join(out, name), '--viewports', 'phone', '--themes', 'light', ...args, `${base}/members`)).code;
  assert.equal(await sweep('locked'), 1);
  assert.equal(await save('--out', state, `${base}/sign-in`), 0);
  assert.equal(await sweep('opened', '--storage-state', state), 0);
  assert.equal(await save('--out', join(out, 'none.json'), `${base}/clean.html`), 1);
});
