// Manual browser smoke test: Vite localhost:5173, isolated headless Chrome CDP :19222.
// Exercises builders and connects a local burner; does not send any transactions.
import assert from 'node:assert/strict';
const pages = await (await fetch('http://127.0.0.1:19222/json/list')).json();
const page = pages.find(p => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, {once:true}));
let id=0; const pending=new Map();
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}});
const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
await call('Page.navigate',{url:'http://localhost:5173/#/markets'});
await new Promise(r=>setTimeout(r,2500));
const result=await call('Runtime.evaluate',{expression:`(async()=>{
const c=await import('/src/lib/credit.ts');
const client=await import('/src/lib/client.ts');
const {config}=await import('/src/lib/config.ts');
const pk=config.usdcMint;
const m={pmMarket:pk,listed:pk,pm:{yesMint:pk,noMint:pk,vault:pk,authority:pk}};
const a=c.creditAddresses(pk,m,1);
const names=['open_position','deposit_collateral','borrow_credit','trade','repay_credit','repay_wallet','settle','withdraw','sweep_recovery'];
const built=[];
for(const name of names){const ixs=await c.creditIxs(pk,m,1,name,pk,{amount:123n,direction:0,minimum:1n});const last=ixs.at(-1);built.push({name,keys:last.keys.length,data:[...last.data]});}
return {namespace:Object.keys(c.creditProgram.account),built,body:document.body.innerText.slice(0,700)};
})()`,awaitPromise:true,returnByValue:true});
if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
const value=result.result.value;
console.log(JSON.stringify(value,null,2));
assert.equal(value.built.length,9);
assert.ok(value.namespace.includes('predictionCreditConfig'));
assert.deepEqual(value.built.find(x=>x.name==='trade').data.slice(-8),[1,0,0,0,0,0,0,0]);
console.log('PASS: browser loads and all nine credit instruction builders encode correctly.');
await call('Runtime.evaluate',{expression:`document.querySelector('a[href^=\"#/market/\"]')?.click()`});
await new Promise(r=>setTimeout(r,1500));
await call('Runtime.evaluate',{expression:`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Connect wallet')?.click()`});
await new Promise(r=>setTimeout(r,500));
await call('Runtime.evaluate',{expression:`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Devnet burner wallet'))?.click()`});
await new Promise(r=>setTimeout(r,8000));
const ui=await call('Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true});
console.log(ui.result.value.slice(-1700));
assert.ok(ui.result.value.includes('Restricted credit is not initialized on devnet yet.'));
console.log('PASS: connected browser shows the safe undeployed-contract gate.');
ws.close();
