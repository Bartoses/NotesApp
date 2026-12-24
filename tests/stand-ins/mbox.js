// stand-in mailbox, made-up cards only
const https=require('https'),fs=require('fs'),S=__dirname;let mode='good',hits=[];
const d=n=>new Date(Date.now()+n*864e5).toLocaleDateString('en-CA'),at=h=>new Date(Date.now()-h*36e5).toISOString(),A='https://claude.ai/artifact/sample-';
const good=()=>[
{id:'jobs',area:'work',title:'Job board',detail:'2 roles closing this week',value:'5 open',urgent:false,url:A+'jobs',updatedAt:at(3)},
{id:'desk',area:'personal',title:'Savings pot',detail:'Example pot is down since Monday',value:'-2.1%',tone:'bad',urgent:false,url:A+'desk',updatedAt:at(2)},
{id:'beach',area:'personal',title:'Beach flights',detail:'Fare dropped below your target',value:'$412',tone:'good',urgent:true,due:d(2),url:A+'beach',updatedAt:at(2)},
{id:'camp',area:'personal',title:'Camp gear',detail:'Boots still to buy',value:'6 of 9',urgent:false,url:A+'camp',updatedAt:at(50)},
{id:'sled',area:'personal',title:'Sled trip',detail:'Cabin deposit is due',value:'$300',urgent:true,due:d(0),url:'https://sled-trip-2027.vercel.app/',updatedAt:at(2)},
{id:'quiz',area:'personal',title:'Quiz board',detail:'1 pick waiting for you',urgent:true,url:A+'quiz',updatedAt:at(1)}];
const bad=()=>[null,5,'x',{},...[{url:'javascript:alert(1)'},{url:'https://claude.ai.evil.com/artifact/x'},{url:'https://claude.ai/artifact/../settings'},{url:'http://claude.ai/artifact/x'},{url:'https://u:p@claude.ai/artifact/x'},{url:'https://claude.ai/chat/x'},{area:'other'},{title:''},{urgent:'yes'},{updatedAt:'soon'},{updatedAt:at(-100)}].map((o,i)=>({...good()[0],id:'bad'+i,title:'BADCARD',...o})),
{...good()[0],id:'x1',title:'<img src=x onerror=window.hacked=1>'+'y'.repeat(200),detail:'a\nb\u202Ec',tone:'purple',due:'2026-02-31',value:'v'.repeat(300)},{...good()[0],id:'x1',title:'BADCARD duplicate'},...Array.from({length:20},(_,i)=>({...good()[0],id:'n'+i,title:'Filler '+i})),{...good()[0],id:'late',title:'Late but urgent',urgent:true}];
https.createServer({key:fs.readFileSync(S+'/tls.key'),cert:fs.readFileSync(S+'/tls.pem')},(q,r)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{if(q.url.startsWith('/mode/')){mode=q.url.slice(6);return r.end('ok')}if(q.url==='/hits'){const h=hits;hits=[];return r.end(JSON.stringify(h))}
hits.push({m:q.method,u:q.url,h:q.headers,b});if(mode==='down'){r.statusCode=503;return r.end('no')}if(mode==='slow')return;if(mode==='html')return r.end('<html>');if(mode==='object')return r.end('{"message":"x"}');if(mode==='redirect'){r.statusCode=307;r.setHeader('location','https://localhost:4040/stolen');return r.end()}
r.setHeader('content-type','application/json');r.end(JSON.stringify(mode==='good'?good():mode==='bad'?bad():[]))})}).listen(4050);
