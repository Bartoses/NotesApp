const {chromium}=require('playwright'),{execSync}=require('child_process'),fs=require('fs');const B='http://localhost:3100';
const ok=(n,c)=>console.log(c?'PASS':'FAIL',n);const sql=q=>execSync(`psql -h /tmp/sbpg -p 5499 -U postgres -d neon -qAt`,{input:q}).toString().trim();
const h=(p,o={})=>fetch(B+'/api/health',{headers:{'x-sb-passcode':p,...o}});
(async()=>{const b=await chromium.launch();const errs=[];const c=await b.newContext({viewport:{width:390,height:844}});const p=await c.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.goto(B);await p.getByTitle('Settings').click();await p.getByPlaceholder('Passcode').fill('abcd');await p.getByText('Save & test').click();await p.getByText('Connected').first().waitFor();ok('4-letter phrase signs in',true);
await p.waitForTimeout(700);ok('right phrase costs no guess',sql('select used from sb.guesses')==='0');
// google
const conn=async(e,tamper)=>{const r=await p.evaluate(async()=>(await fetch('/api/google/start',{method:'POST',headers:{'x-sb-passcode':'abcd'}})).json());const g=new URL(r.url);const st=g.searchParams.get('state');if(!conn.n++)ok('reads, adds events, and makes its own files',g.searchParams.get('scope')==='openid email '+['calendar.readonly','calendar.events.owned','gmail.readonly','drive.readonly','drive.file'].map(x=>'https://www.googleapis.com/auth/'+x).join(' '));
 await p.goto(`${B}/api/google/callback?code=${encodeURIComponent(e)}&state=${tamper?st.slice(0,-1)+(st.endsWith('0')?'1':'0'):st}`)};conn.n=0;
await conn('evil@x.com',true);await p.getByText('timed out').waitFor();ok('forged sign-in rejected',sql('select count(*) from sb.google_accounts')==='0');
const x=await b.newContext();const xp=await x.newPage();const r=await p.evaluate(async()=>(await fetch('/api/google/start',{method:'POST',headers:{'x-sb-passcode':'abcd'}})).json());await xp.goto(`${B}/api/google/callback?code=evil@x.com&state=${new URL(r.url).searchParams.get('state')}`);ok('state useless in another browser',sql('select count(*) from sb.google_accounts')==='0');
await conn('me@x.com');await p.getByText('Dentist').first().waitFor();const pill=t=>p.locator('.chips .pill',{hasText:t}).first();ok('email tucked away',await p.locator('.schedule').count()===0);ok('events shown once',await p.locator('.day-box').getByText('Dentist').count()===1);ok('all-day multi-day event shown',await p.getByText('Ski trip').isVisible());ok('declined event hidden',await p.getByText('Declined one').count()===0);
await pill('Email').click();ok('one panel at a time',await p.locator('.schedule section').count()===1);ok('email shown',await p.getByText('Invoice question').isVisible());ok('login code hidden',await p.getByText('493817').count()===0);
await p.screenshot({path:__dirname+'/today.png'});
await p.getByLabel('Add as a follow-up').first().click();await p.waitForTimeout(2500);
await p.locator('.brand').click();await p.waitForTimeout(300);await p.screenshot({path:__dirname+'/ui/n2-google.png'});await p.getByRole('button',{name:'Ask',exact:true}).first().click();await p.getByText('Which emails need a reply?').click();await p.getByText('Focus today').waitFor();
const ask=fs.readFileSync(__dirname+'/mock/last-request.json','utf8');ok('entities decoded, code removed',/Tom & Jo/.test(ask)&&/code removed/.test(ask));ok('Ask sees schedule and email',/Dentist/.test(ask)&&/Invoice question/.test(ask)&&!/493817/.test(ask));
await c.setOffline(true);await p.getByRole('button',{name:'Today',exact:true}).first().click();ok('schedule works offline',await p.getByText('Dentist').first().isVisible());await c.setOffline(false);
await conn('half@x.com');await p.getByText('no access to Gmail').waitFor();ok('missing permission explained',true);
await conn('dead@x.com');await p.getByText('Connect it again').first().waitFor();ok('expired account explained, others still work',await p.getByText('Dentist').first().isVisible());
ok('tokens encrypted in database',!sql('select payload from sb.google_accounts').includes('REFRESH'));
await p.getByTitle('Settings').click();await p.locator('.row-between',{hasText:'me@x.com'}).getByText('Disconnect').click();await p.waitForTimeout(1500);ok('disconnect revokes and removes',sql("select count(*) from sb.google_accounts where email='me@x.com'")==='0'&&(await(await fetch('http://localhost:4030/revoked')).json()).revoked);
// lockout, parallel guesses
const rs=await Promise.all([...Array(60)].map((_,i)=>h('zz'+(10+i))));const n401=rs.filter(r=>r.status===401).length;ok('60 parallel guesses: '+n401+' tried, rest locked',n401===20&&rs.filter(r=>r.status===423).length===40);
ok('right phrase on new device blocked while locked',(await h('abcd')).status===423);ok('forged cookie blocked',(await h('abcd',{cookie:'sb_device='+'0'.repeat(64)})).status===423);
await p.reload();await p.getByTitle('Settings').click();await p.getByText('New devices are locked out').waitFor();ok('signed-in device still works',true);
await p.getByText('Allow new devices').click();await p.waitForTimeout(800);ok('unlock lets new device in',(await h('abcd')).status===200);
const un=await Promise.all(['/api/google','/api/google/feed','/api/drive'].map(u=>fetch(B+u)).concat(['/api/google/start','/api/drive/save','/api/week','/api/devices','/api/ask','/api/process','/api/sync'].map(u=>fetch(B+u,{method:'POST',body:'{}'}))));ok('every route refuses without phrase',un.every(r=>r.status===401));
ok('no page errors '+errs.join(),!errs.length);await b.close()})().catch(e=>{console.log('FAIL',e.message);process.exit(1)});
