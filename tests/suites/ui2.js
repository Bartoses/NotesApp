const fs=require('fs');const {chromium,devices}=require('playwright'),{execSync}=require('child_process'),crypto=require('crypto'),S=__dirname;const ece=require(''+process.cwd()+'/node_modules/http_ece');
process.env.NODE_TLS_REJECT_UNAUTHORIZED='0';const B='http://localhost:3100';const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);const sql=q=>execSync('psql -h /tmp/sbpg -p 5499 -U postgres -d neon -qAt',{input:q}).toString().trim();
const H={'x-sb-passcode':'abcd','content-type':'application/json'};
(async()=>{const b=await chromium.launch();const errs=[];const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});const p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
// controllable speech
await c.addInitScript(()=>{class R{start(){window.__r=this;this.on=1}stop(){this.on=0;setTimeout(()=>this.onend&&this.onend(),10)}abort(){this.on=0;this.onend&&this.onend()}};window.webkitSpeechRecognition=R;window.SpeechRecognition=R;window.say=(t,f)=>{if(!window.__r.on)return;const r=[{transcript:t}];r.isFinal=f;window.__r.onresult({resultIndex:0,results:[r]})}});
const fresh=()=>p.goto(B);const all=s=>p.evaluate(s=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const q=o.result.transaction(s).objectStore(s).getAll();q.onsuccess=()=>{r(q.result);o.result.close()}}}),s);
const save=()=>p.getByRole('button',{name:'Save',exact:true}).click();
await fresh();ok('opens on the day',await p.locator('.home h1').waitFor().then(()=>true));
await p.getByTitle('Settings').click();await p.getByPlaceholder('Passcode').fill('abcd');await p.getByText('Save & test').click();await p.getByText('Connected').first().waitFor();await p.locator('.brand').click();
await p.locator('.write').click();await p.locator('textarea').fill('Plan the api launch');await save();await p.locator('.item').first().waitFor();await p.waitForTimeout(700);
await p.screenshot({path:S+'/ui/n-today.png'});
ok('a few to-dos, not all',await p.locator('.do-now-text, .do-then .item-text, .next-up .item-text').count().then(n=>n>=3&&n<=5));
// live themes
await p.locator('.write').click();const themes=()=>p.locator('.themes .theme').allInnerTexts();
await p.locator('textarea').fill('pick up milk and snacks for the kids');await p.waitForTimeout(200);let t=await themes();ok('unrelated note gets no guess: '+t.join('|'),!t.some(x=>/Club|Distribution|Brain/.test(x)));
await p.locator('textarea').fill('Ask Nora about the marketplace and fees for the Club Website');await p.waitForTimeout(200);t=await themes();ok('guesses while typing: '+t.join('|'),t.includes('Club Website')&&t.includes('Work')&&t.includes('@Nora'));
await p.screenshot({path:S+'/ui/n-compose.png'});
await p.getByRole('button',{name:'Close, keep draft'}).click();await p.waitForTimeout(300);await p.reload();ok('draft survives closing the app',await p.locator('.write').innerText().then(x=>/marketplace/.test(x)).catch(()=>false)||await p.locator('.write',{hasText:'marketplace'}).waitFor().then(()=>true));
await p.locator('.write').click();await p.getByRole('button',{name:'Project',exact:true}).click();await p.locator('.picker').getByText('Notes app').click();await p.locator('.themes .theme').first().click();
await c.setOffline(true);await save();await p.waitForTimeout(300);let n=(await all('notes')).find(x=>/marketplace/.test(x.body));const pr=await all('projects');const nm=i=>pr.find(x=>x.id===i)?.name;
ok('themed offline at once: '+n.projects.map(nm),n.projects.map(nm).includes('Notes app')&&n.projects.map(nm).includes('Club Website')&&n.status==='pending');
await c.setOffline(false);await p.evaluate(()=>window.dispatchEvent(new Event('online')));await p.waitForTimeout(2500);n=(await all('notes')).find(x=>x.id===n.id);
ok('hand-picked project stays first after AI',n.status==='processed'&&nm(n.projects[0])==='Notes app'&&n.area===n.pinned.area);
ok('AI is told the choice',/already filed this note under: Notes app/.test(require('fs').readFileSync(S+'/mock/last-request.json','utf8')));
// speech
await p.getByLabel('New voice note').click();await p.evaluate(()=>say('remember to call the plumber',true));await p.evaluate(()=>say('tomorrow mor',false));await p.waitForTimeout(150);await p.screenshot({path:S+'/ui/n-talk.png'});
await save();await p.waitForTimeout(100);await p.evaluate(()=>say('tomorrow morning',true));await p.waitForTimeout(600);const v=(await all('notes')).filter(x=>x.source==='dictated');ok('voice note keeps unfinished words: '+v[0]?.body,v.length===1&&v[0].body==='remember to call the plumber tomorrow mor');
ok('nothing leaks into next note',(await p.locator('.write').innerText())==='Write a note');
await p.getByLabel('New voice note').click();await p.evaluate(()=>window.__r.onerror({error:'not-allowed'}));ok('blocked mic explained',await p.getByText('microphone is blocked').waitFor().then(()=>true));await p.getByRole('button',{name:'Close, keep draft'}).click();
// search, dark, sizes
await p.getByTitle('Search notes').click();await p.getByLabel('Search',{exact:true}).fill('plumber');await p.waitForTimeout(200);ok('search',await p.locator('.notes .note-row').count()===1);await p.getByLabel('Search',{exact:true}).fill('zzz');ok('empty search',await p.getByText('Nothing matches').isVisible());
await p.getByRole('button',{name:'Browse',exact:true}).click();await p.waitForTimeout(200);await p.screenshot({path:S+'/ui/n-projects.png'});await p.locator('.tabs').getByText('Review').click();await p.waitForTimeout(200);await p.screenshot({path:S+'/ui/n-review.png'});
await p.getByTitle('Settings').click();await p.getByRole('button',{name:'Dark',exact:true}).click();await p.screenshot({path:S+'/ui/n-settings.png'});await p.reload();ok('dark mode remembered',await p.evaluate(()=>document.documentElement.dataset.theme)==='dark');await p.waitForTimeout(500);await p.screenshot({path:S+'/ui/n-dark.png'});
await p.setViewportSize({width:320,height:568});ok('no sideways scroll on a small phone',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await p.waitForTimeout(3500);
// brief
const recv=crypto.createECDH('prime256v1');recv.generateKeys();const auth=crypto.randomBytes(16);const keys={p256dh:recv.getPublicKey('base64url'),auth:auth.toString('base64url')};const H0=new Date().getUTCHours();const off=((7-H0+36)%24)-12;const tz=`Etc/GMT${off>0?'-':'+'}${Math.abs(off)}`;
const post=(e,z=tz)=>fetch(B+'/api/push',{method:'POST',headers:H,body:JSON.stringify({subscription:{endpoint:e,keys},tz:z})});
ok('other addresses refused',(await post('https://evil.example/x')).status===400&&(await post('https://localhost:4040/a','Bad/Zone')).status===400);
ok('turning on sends a preview',(await(await post('https://localhost:4040/a')).json()).ok);const got=async()=>(await fetch('https://localhost:4040/got')).json();
let g=await got();const msg=JSON.parse(ece.decrypt(Buffer.from(g[0].b,'base64'),{version:'aes128gcm',privateKey:recv,authSecret:auth}));console.log('   brief:',JSON.stringify(msg));ok('phone can read it',/Good morning/.test(msg.title)&&/•/.test(msg.body));
const cron=a=>fetch(B+'/api/cron/brief',{headers:a?{authorization:a}:{}});ok('only Vercel can trigger it',(await cron()).status===401&&(await cron('Bearer x')).status===401);
sql('delete from sb.heads_run');fs.writeFileSync(S+'/mock/heads.json',JSON.stringify({heads:[{kind:'waiting',area:'work',title:'Nora still owes you a reply',why:'x',action:'none'},{kind:'time',area:'personal',title:'SECRETSKI day',why:'x',action:'none'}],learned:[]}));ok('sent at 7am local',(await(await cron('Bearer cronsecret')).json()).sent===1);{const l=(await got()).at(-1);const m=JSON.parse(ece.decrypt(Buffer.from(l.b,'base64'),{version:'aes128gcm',privateKey:recv,authSecret:auth}));ok('7am brief looks ahead first and says so; personal one only counted',/1 personal heads-up in SB/.test(m.body)&&!/SECRETSKI/.test(m.body)&&/Heads up: Nora still owes you a reply/.test(m.body)&&/•/.test(m.body))}
{const pt=(body)=>fetch(B+'/api/push',{method:'PATCH',headers:{'x-sb-passcode':'abcd'},body:JSON.stringify({endpoint:'https://localhost:4040/a',...body})}).then(r=>r.json());ok('switch is off at first',(await pt({})).heads===false);const on=await pt({heads:true});ok('switch turns on, leaves the other alone',on.heads===true&&on.cards===false);sql("update sb.push set last_day=null");await cron('Bearer cronsecret');const l=(await got()).at(-1);const m=JSON.parse(ece.decrypt(Buffer.from(l.b,'base64'),{version:'aes128gcm',privateKey:recv,authSecret:auth}));ok('then spelled out',/Heads up: SECRETSKI day/.test(m.body))}
sql("update sb.push set last_day=null");sql('delete from sb.heads_run');fs.writeFileSync(S+'/mock/heads.json','fail');ok('brief still goes out if that fails',(await(await cron('Bearer cronsecret')).json()).sent===1);ok('only once a day',(await(await cron('Bearer cronsecret')).json()).sent===0);
sql("update sb.push set last_day=null, tz='Etc/GMT"+(off+1>0?'-':'+')+Math.abs(off+1)+"'");ok('not at other hours',(await(await cron('Bearer cronsecret')).json()).sent===0);
await post('https://localhost:4040/gone');ok('removed phones are forgotten',sql('select count(*) from sb.push')==='1');ok('stored encrypted',!sql('select payload from sb.push').includes('localhost'));
ok('no page errors '+errs.join(),!errs.length);await b.close()})().catch(e=>{console.log('FAIL',e.message);process.exit(1)});
