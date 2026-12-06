// Isolated browser smoke test. No wallet funds, signatures or chain transactions.
// BROWSER_BIN=/path/to/chromium node scripts/test-usdc-browser.mjs
// Requires `npm ci` in app/. Uses Node's built-in CDP WebSocket client.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const browser = process.env.BROWSER_BIN || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
assert.ok(existsSync(browser), 'Set BROWSER_BIN to an installed Chromium/Chrome/Brave executable');
const profile = mkdtempSync(resolve(tmpdir(), 'polpal-usdc-browser-'));
const children = [];
let ws;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.ok) return r; } catch {}
    await sleep(150);
  }
  throw Error(`Timed out waiting for ${url}`);
}
try {
  for (const url of ['http://127.0.0.1:15173', 'http://127.0.0.1:19222/json/version']) {
    let occupied = false;
    try { occupied = (await fetch(url)).ok; } catch {}
    assert.ok(!occupied, `Test port already in use: ${url}`);
  }
  children.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '15173', '--strictPort', '--bypass-lock'], { cwd: resolve(root, 'app'), stdio: ['ignore', 'ignore', 'inherit'] }));
  await waitFor('http://127.0.0.1:15173');
  children.push(spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=19222', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' }));
  await waitFor('http://127.0.0.1:19222/json/version');
  const pages = await (await fetch('http://127.0.0.1:19222/json/list')).json();
  const page = pages.find(p => p.type === 'page');
  assert.ok(page, 'No browser page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); reject(Error(`CDP timeout: ${method}`)); }, 20_000);
    pending.set(n, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async expression => {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await call('Runtime.enable');
  await call('Page.navigate', { url: 'http://127.0.0.1:15173/#/' });
  for (let i = 0; i < 100; i++) {
    if (await evaluate(`document.body.innerText.includes('Connect wallet')`)) break;
    await sleep(150);
  }
  assert.ok(await evaluate(`document.body.innerText.includes('Use devnet USDC')`), 'USDC onboarding not rendered');
  const built = await evaluate(`(async () => {
    const {config}=await import('/src/lib/config.ts');
    const client=await import('/src/lib/client.ts');
    const credit=await import('/src/lib/credit.ts');
    const pk=config.usdcMint;
    const market={pmMarket:pk,listed:pk,pm:{yesMint:pk,noMint:pk,vault:pk,authority:pk}};
    const names=['open_position','deposit_collateral','borrow_credit','trade','repay_credit','repay_wallet','settle','withdraw','sweep_recovery'];
    const instructions=[];
    for(const name of names){const ixs=await credit.creditIxs(pk,market,1,name,pk,{amount:123n,direction:0,minimum:1n});instructions.push({name,keys:ixs.at(-1).keys.length,data:[...ixs.at(-1).data]});}
    return {mint:pk.toBase58(),pool:client.poolPda().toBase58(),instructions};
  })()`);
  assert.equal(built.mint, '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
  assert.equal(built.pool, '6rRD4mFX1CGDTPb2xidhXyRr8cYHb3G5nYB8c3dUUF2t');
  assert.equal(built.instructions.length, 9);
  assert.deepEqual(built.instructions.find(i => i.name === 'trade').data.slice(-8), [1,0,0,0,0,0,0,0]);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Connect wallet').click()`);
  await sleep(300);
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Devnet burner wallet')).click()`);
  await sleep(800);
  assert.ok(await evaluate(`document.body.innerText.includes('Bring your own devnet USDC')`), 'Connected-wallet funding instructions missing');
  const checkNoRequests = async () => {
    const ui = await evaluate(`({text:document.body.innerText,links:[...document.querySelectorAll('a')].map(a => a.href),buttons:[...document.querySelectorAll('button')].map(b => b.textContent)})`);
    assert.ok(!ui.links.some(h => /faucet\.circle|pm-amm-devnet.*faucet/.test(h)), 'USDC faucet link present');
    assert.ok(!ui.buttons.some(t => /claim.*USDC|request.*USDC|get.*Circle|1,000.*USDC/i.test(t)), 'USDC request button present');
    assert.ok(!ui.text.includes('mUSDC'), 'Legacy token label present');
  };
  await checkNoRequests();
  await evaluate(`document.querySelector('.wallet > button').click()`);
  await sleep(150);
  await checkNoRequests();
  for (const route of ['#/lend', '#/markets', '#/portfolio', '#/activity']) {
    await evaluate(`location.hash=${JSON.stringify(route)}`);
    await sleep(250);
    await checkNoRequests();
  }
  assert.deepEqual(exceptions, [], 'Unhandled browser exceptions');
  console.log('PASS: browser renders, connects an isolated burner, selects Circle USDC/new pool, encodes all nine credit actions, and exposes no USDC faucet/request controls. No transactions sent.');
} finally {
  ws?.close();
  for (const child of children.reverse()) {
    child.kill('SIGTERM');
    await Promise.race([new Promise(r => child.once('exit', r)), sleep(2000)]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  rmSync(profile, { recursive: true, force: true });
}
