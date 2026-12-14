#!/usr/bin/env node
// For sites whose sign-in can't be automated: opens a visible window, the user
// signs in to a TEST account and closes the window, and the session is saved for
// ui-sweep.mjs --storage-state. The file works like a password: delete it afterwards.
import { chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openBrowser } from './browser.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' }, project: { type: 'string' },
    timeout: { type: 'string', default: '600' }, headless: { type: 'boolean', default: false },
  },
});
if (!values.out || positionals.length !== 1 || !/^https?:\/\//.test(positionals[0])) {
  console.error('Usage: node save-login.mjs --out <state.json> [--project <dir>] [--timeout <seconds>] <full-url>');
  process.exit(2);
}

const out = resolve(values.out);
const browser = await openBrowser({ project: values.project, headless: values.headless });
const context = await browser.newContext();
const page = await context.newPage();
let saved = null;
// The session can't be read after the window closes, so keep the latest copy.
const save = async () => { try { saved = await context.storageState({ path: out }); } catch { /* closing */ } };
await page.goto(positionals[0]).catch((error) => console.error(error.message.split('\n')[0]));
console.log('Sign in to the test account in the window that opened, then close the window.');
const deadline = Date.now() + Number(values.timeout) * 1000;
while (browser.isConnected() && context.pages().length && Date.now() < deadline) {
  await save();
  await new Promise((done) => setTimeout(done, 1000));
}
await browser.close().catch(() => {});
const entries = saved ? saved.cookies.length + saved.origins.length : 0;
if (!entries) {
  console.error('No session was saved: the site set no cookies or local storage. It may keep the login in session storage, which can\'t be reused.');
  process.exit(1);
}
try { chmodSync(out, 0o600); } catch { /* Windows keeps the folder's permissions */ }
console.log(`Saved to ${out}. Delete it when the review is finished.`);
