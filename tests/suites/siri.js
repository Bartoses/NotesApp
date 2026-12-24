const {chromium}=require('playwright'),{execSync}=require('child_process'),fs=require('fs'),S=__dirname;const B='http://localhost:3100';const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);const sql=q=>execSync('psql -h /tmp/sbpg -p 5499 -U postgres -d neon -qAt',{input:q}).toString().trim();const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async f=>{for(let i=0;i<40;i++){if(await f())return true;await wait(200)}return false};
const cap=(k,t,raw)=>fetch(B+'/api/capture',{method:'POST',headers:{authorization:'Bearer '+k},body:raw?t:JSON.stringify({text:t})});
const cron=()=>fetch(B+'/api/cron/brief',{headers:{authorization:'Bearer cronsecret'}});
(async()=>{const b=await chromium.launch();const errs=[];const p=await(await b.newContext({viewport:{width:390,height:844}})).newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.goto(B);await p.getByTitle('Settings').click();await p.getByPlaceholder('Passcode').fill('abcd');await p.getByText('Save & test').click();await p.getByText('Connected').first().waitFor();
await p.getByText('Set up Siri notes').click();const v=(await p.locator('code.block').nth(1).innerText()).trim();const key=v.replace('Bearer ','');ok('key created',/^sb_.{32}$/.test(key));await p.screenshot({path:S+'/ui/siri.png',fullPage:true});ok('fits phone',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
ok('key not stored readable',!sql('select * from sb.capture_key').includes(key));
ok('no key / wrong key refused',(await cap('','x')).status===401&&(await cap('sb_wrong','x')).status===401);
ok('key cannot read or sign in',(await Promise.all(['/api/health','/api/google/feed','/api/google'].map(u=>fetch(B+u,{headers:{authorization:'Bearer '+key,'x-sb-passcode':key}})))).every(r=>r.status===401));
ok('silence saves nothing',(await cap(key,'  ')).status===400);
const t0=Date.now();let r=await cap(key,'Call the plumber and ask Nora about the timeline. password: hunter2secret99');ok(`Siri answer in ${Date.now()-t0}ms: ${await r.clone().text()}`,r.status===200);
ok('organized on server',await until(()=>sql("select count(*) from sb.records where key like 'items:%'")==='13'&&sql('select count(*) from sb.inbox')==='0'));
const n=async()=>p.evaluate(()=>new Promise(r=>{const o=indexedDB.open('sean-brain');o.onsuccess=()=>{const q=o.result.transaction('notes').objectStore('notes').getAll();q.onsuccess=()=>{r(q.result);o.result.close()}}}));
const kick=async()=>{await p.evaluate(()=>window.dispatchEvent(new Event('online')));await wait(1500)};await kick();let notes=await n();ok('appears in app, sorted, password removed',notes.length===1&&notes[0].status==='processed'&&notes[0].projects.length>0&&!notes[0].body.includes('hunter2'));
ok('AI used once, not again by the phone',fs.readFileSync(S+'/mock/process-calls').length===1);
await cap(key,'second plain text note',true);await until(()=>sql('select count(*) from sb.inbox')==='0');ok('projects reused, not duplicated',sql("select count(*) from sb.records where key like 'projects:%'")==='3');
// AI down -> phone takes over
fs.writeFileSync(S+'/fail','');await cap(key,'ai is down note');ok('kept when AI fails',await until(()=>sql('select count(*) from sb.inbox')==='0'&&sql("select count(*) from sb.records where key like 'notes:%'")==='3'));fs.unlinkSync(S+'/fail');await kick();await kick();notes=await n();ok('phone finishes it',notes.length===3&&notes.every(x=>x.status==='processed'));
// interrupted run + concurrent runs
const before=+sql("select count(*) from sb.records where key like 'notes:%'");sql("create table sb.hold as select * from sb.inbox");
sql("create function sb.hold() returns trigger language plpgsql as $$begin new.leased_until=now()+interval '1 hour';return new;end$$;create trigger h before insert on sb.inbox for each row execute function sb.hold()");
await cap(key,'interrupted note');await wait(800);ok('waits safely after an interruption',sql('select count(*) from sb.inbox')==='1'&&!sql('select payload from sb.inbox').includes('interrupted'));
sql("drop trigger h on sb.inbox;update sb.inbox set leased_until=now()-interval '1 min'");await Promise.all([cron(),cron(),cron(),cron()]);ok('picked up later exactly once',sql('select count(*) from sb.inbox')==='0'&&+sql("select count(*) from sb.records where key like 'notes:%'")===before+1);
// storage error keeps the note
sql("alter function public.sb_sync rename to sb_sync_real;create function public.sb_sync(text,bigint,jsonb) returns jsonb language sql as $$select '{\"error\":\"storage_full\"}'::jsonb$$");await cap(key,'full disk');await wait(1500);ok('note kept if storage is full',sql('select count(*) from sb.inbox')==='1');sql("drop function public.sb_sync(text,bigint,jsonb);alter function public.sb_sync_real rename to sb_sync;update sb.inbox set leased_until=null");await cron();ok('and saved afterwards',sql('select count(*) from sb.inbox')==='0');
sql('update sb.capture_key set used=200');ok('daily limit',(await cap(key,'x')).status===429);sql("update sb.capture_key set day='2020-01-01'");ok('limit resets next day',(await cap(key,'y')).status===200);
await p.getByRole('button',{name:'Done',exact:true}).click();await p.getByText('Turn off',{exact:true}).click();await wait(600);ok('turned off',(await cap(key,'x')).status===401);
ok('no page errors '+errs.join(),!errs.length);await b.close()})().catch(e=>{console.log('FAIL',e.message);process.exit(1)});
