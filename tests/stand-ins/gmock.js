const http=require('http');const log=[];let revoked=false;
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return d};const at=(n,h)=>{const d=day(n);d.setHours(h,0,0,0);return d.toISOString()};const ymd=n=>day(n).toLocaleDateString('sv');
http.createServer((q,r)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{const u=new URL(q.url,'http://x');const J=(o,s=200)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
const p=u.pathname,f=new URLSearchParams(b);
if(p==='/token'){if(f.get('grant_type')==='authorization_code'){const e=f.get('code');return J({access_token:'at',expires_in:3600,refresh_token:'REFRESH-'+e,scope:'openid https://www.googleapis.com/auth/calendar.readonly'+(e==='half@x.com'?'':' https://www.googleapis.com/auth/gmail.readonly'),id_token:'x.'+Buffer.from(JSON.stringify({email:e})).toString('base64url')+'.y'})}
 return f.get('refresh_token').includes('dead')?J({error:'invalid_grant'},400):J({access_token:'at',expires_in:3600})}
if(p==='/revoke'){revoked=true;return J({})} if(p==='/revoked')return J({revoked});
if(q.headers.authorization!=='Bearer at')return J({error:{message:'bad auth'}},401);
if(p.endsWith('/calendarList'))return J({items:[{id:'me@x.com',primary:true},{id:'team#1',selected:true},{id:'hidden'}]});
if(p.includes('/events'))return J({items:[{id:'1',iCalUID:'dup',summary:'Dentist',location:'Main St',start:{dateTime:at(0,23)},end:{dateTime:at(0,23.5)}},{id:'2',summary:'Ski trip',start:{date:ymd(0)},end:{date:ymd(2)}},{id:'3',summary:'Declined one',start:{dateTime:at(0,22)},end:{dateTime:at(0,23)},attendees:[{self:true,responseStatus:'declined'}]}]});
if(p.endsWith('/messages'))return J({messages:[{id:'m1'},{id:'m2'}]});
const m={m1:['Sam Lee <sam@x.com>','Invoice question','Can you confirm by Friday? Tom &amp; Jo'],m2:['Bank <b@x.com>','Your verification code','Your code is 493817']}[p.split('/').pop()];
J({id:p.split('/').pop(),threadId:'t'+p.split('/').pop(),snippet:m[2],internalDate:String(Date.now()),labelIds:['UNREAD'],payload:{headers:[{name:'From',value:m[0]},{name:'Subject',value:m[1]}]}})})}).listen(4030);
