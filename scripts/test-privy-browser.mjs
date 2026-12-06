// Production-build smoke test: npm run build --prefix app && node scripts/test-privy-browser.mjs
// Public Privy configuration only; never submits credentials or signs transactions.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { loadEnv } from '../app/node_modules/vite/dist/node/index.js';

const root = resolve(import.meta.dirname, '..');
const browser = process.env.BROWSER_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
assert.ok(existsSync(browser), 'Set BROWSER_BIN to a Chromium-compatible browser');
const port = process.env.TEST_PORT || '15174';
const origin = `http://localhost:${port}`;
const profile = mkdtempSync(resolve(tmpdir(), 'rugo-privy-test-'));
const children = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws;
async function waitFor(url) {
  for (let i = 0; i < 120; i++) {
    try { const response = await fetch(url); if (response.ok) return response; } catch {}
    await sleep(250);
  }
  throw Error(`Timed out waiting for ${url}`);
}
try {
  for (const url of [origin, 'http://127.0.0.1:19223/json/list']) {
    let occupied = false;
    try { occupied = (await fetch(url)).ok; } catch {}
    assert.ok(!occupied, `Test port already in use: ${url}`);
  }
  children.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', 'localhost', '--port', port, '--strictPort'], {
    cwd: resolve(root, 'app'), stdio: ['ignore', 'ignore', 'inherit'],
  }));
  await waitFor(origin);
  children.push(spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19223', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' }));
  const pages = await (await waitFor('http://127.0.0.1:19223/json/list')).json();
  ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
    if (message.id) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (entry) message.error ? entry.reject(message.error) : entry.resolve(message.result);
    }
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(n, { resolve: result => { clearTimeout(timer); resolve(result); }, reject: error => { clearTimeout(timer); reject(error); } });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const until = async expression => {
    for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await sleep(250); }
    throw Error(`Timed out: ${expression}\n${await evaluate('document.body.innerText.slice(-2500)')}`);
  };
  await call('Runtime.enable');
  await call('Page.navigate', { url: `${origin}/` });
  await until(`document.body.innerText.includes('Connect wallet')`);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Connect wallet').click()`);
  await until(`document.body.innerText.includes('Continue with email or social')`);
  assert.ok(await evaluate(`document.body.innerText.includes('Devnet burner wallet')`), 'Direct-wallet fallback missing');
  // Allow Privy initialization before clicking (the UI guards against early clicks).
  await sleep(5000);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Continue with email or social')).click()`);
  await until(`!!document.querySelector('#privy-modal-content input[type=email]')`);
  const state = await evaluate(`(() => {
    const input = document.querySelector('#privy-modal-content input[type=email]');
    const rect = input.getBoundingClientRect();
    return { visible: rect.width > 0 && rect.height > 0 && rect.top < innerHeight && rect.bottom > 0,
      buttons: [...document.querySelectorAll('#privy-modal-content button')].map(b => b.textContent.trim()) };
  })()`);
  assert.ok(state.visible, 'Production email input is not visible');
  const appId = loadEnv('production', resolve(root, 'app')).VITE_PRIVY_APP_ID;
  assert.ok(appId, 'Build with VITE_PRIVY_APP_ID configured');
  const response = await fetch(`https://auth.privy.io/api/v1/apps/${appId}`, { headers: { 'privy-app-id': appId } });
  assert.ok(response.ok, 'Could not read public Privy configuration');
  const dashboard = await response.json();
  if (!dashboard.google_oauth) assert.ok(!state.buttons.includes('Google'), 'Disabled Google OAuth rendered');
  if (!dashboard.twitter_oauth) assert.ok(!state.buttons.some(text => /^(Twitter|X)$/.test(text)), 'Disabled X OAuth rendered');
  await evaluate(`document.querySelector('#privy-dialog button[aria-label="close modal"]').click()`);
  await until(`!document.getElementById('privy-dialog')`);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Connect wallet').click()`);
  await until(`document.body.innerText.includes('Devnet burner wallet')`);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Devnet burner wallet')).click()`);
  await until(`!document.querySelector('.modal-backdrop')`);
  assert.ok(await evaluate(`!document.body.innerText.includes('Connect wallet')`), 'Fallback wallet did not connect');
  assert.deepEqual(exceptions, [], 'Unhandled browser exceptions');
  console.log('PASS: production Privy email UI, disabled OAuth filtering, cancellation, and burner fallback');
} finally {
  ws?.close();
  for (const child of children.reverse()) child.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
