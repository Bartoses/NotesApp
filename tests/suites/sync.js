const {chromium}=require('playwright'),fs=require('fs');const S=__dirname;
const calls=()=>fs.existsSync(S+'/mock/process-calls')?fs.readFileSync(S+'/mock/process-calls').length:0;
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);
(async()=>{const b=await chromium.launch();const errs=[];
const dev=async()=>{const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto('http://localhost:3100/');await p.getByTitle('Settings').click();await p.getByPlaceholder('Passcode').fill('abcd');await p.getByText('Save & test').click();await p.getByText('Connected').waitFor();await p.locator('.brand').click();return p};
const all=(p,s)=>p.evaluate(s=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const q=o.result.transaction(s).objectStore(s).getAll();q.onsuccess=()=>{r(q.result);o.result.close()}}}),s);
const put=(p,s,v)=>p.evaluate(([s,v])=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const t=o.result.transaction(s,'readwrite');t.objectStore(s).put(v);t.oncomplete=()=>{o.result.close();r()}}}),[s,v]);
const kick=async p=>{await p.evaluate(()=>window.dispatchEvent(new Event('online')));await p.waitForTimeout(1500)};
const A=await dev();
await A.locator('.write').click();await A.locator('textarea').fill('Plan the api launch\nhttps://docs.google.com/document/d/1Md7iBAVSIu58nD6rUIVsnNpC7TwsJDzizaBGa9q1pd0/edit\nQ1Planning2027');
await A.getByRole('button',{name:'Save',exact:true}).click();await A.locator('.item').first().waitFor();await kick(A);
let n=await all(A,'notes');ok('doc link and plain word kept',n[0].body.includes('1Md7iBAVSIu58nD6rUIVsnNpC7TwsJDzizaBGa9q1pd0')&&n[0].body.includes('Q1Planning2027'));
const B=await dev();await kick(B);
ok('second device gets notes and items',(await all(B,'notes')).length===1&&(await all(B,'items')).length===13);
ok('note organized once only ('+calls()+')',calls()===1);
// edit on B -> A
let it=(await all(B,'items'))[0];await put(B,'items',{...it,status:'done'});await kick(B);await kick(A);
ok('tick-off reaches first device',(await all(A,'items')).find(i=>i.id===it.id).status==='done');
// delete on A -> B
const it2=(await all(A,'items'))[1];await A.evaluate(id=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const t=o.result.transaction('items','readwrite');t.objectStore('items').delete(id);t.oncomplete=()=>{o.result.close();r()}}}),it2.id);
await kick(A);await kick(B);ok('deletion reaches second device',!(await all(B,'items')).some(i=>i.id===it2.id));
// conflict, both offline
await A.context().setOffline(true);await B.context().setOffline(true);
n=(await all(A,'notes'))[0];await put(A,'notes',{...n,body:'version A'});await put(B,'notes',{...n,body:'version B'});
await A.context().setOffline(false);await kick(A);await B.context().setOffline(false);await kick(B);await kick(A);
const f=x=>x.map(y=>y.body).sort().join('|');const na=f(await all(A,'notes')),nb=f(await all(B,'notes'));
ok('conflicting edits both kept, devices agree: '+na,na===nb&&na==='version A|version B');
// failures stop
fs.writeFileSync(S+'/fail','');await A.locator('.brand').click();await A.locator('.write').click();await A.locator('textarea').fill('this one fails');await A.getByRole('button',{name:'Save',exact:true}).click();
const later=()=>A.evaluate(()=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const t=o.result.transaction('notes','readwrite'),s=t.objectStore('notes'),q=s.getAll();q.onsuccess=()=>q.result.forEach(n=>n.retryAt&&s.put({...n,retryAt:1}));t.oncomplete=()=>{o.result.close();r()}}}));for(let i=0;i<6;i++){await later();await kick(A)}ok('failed note stops after 3 tries ('+fs.readFileSync(S+'/fail').length+')',fs.readFileSync(S+'/fail').length===3);
fs.unlinkSync(S+'/fail');await A.getByRole('button',{name:'Recent notes'}).click();await A.getByText('this one fails').first().click();await A.getByText('SB stopped trying').waitFor();await A.getByText('Organize now').click();await A.waitForTimeout(2000);
ok('manual retry works',(await all(A,'notes')).every(x=>x.status==='processed'));
ok('no page errors '+errs.join(),!errs.length);
await b.close()})().catch(e=>{console.log('FAIL',e.message);process.exit(1)});
