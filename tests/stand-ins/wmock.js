// stand-in weather services. good = made up; others are faults
const http=require('http');let mode='good',hits=[];const H=36e5;
const grid=p=>{const buff=p.startsWith('40.537');const t0=Math.floor(Date.now()/H)*H,iso=t=>new Date(t).toISOString().replace('.000Z','+00:00');const day=t=>new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Denver'}),wd=t=>new Date(day(t)+'T12:00Z').getUTCDay();
const S=(f,n=1,len=190)=>({values:Array.from({length:Math.floor(len/n)},(_,i)=>({validTime:iso(t0+i*n*H)+'/PT'+n+'H',value:f(t0+i*n*H)}))});
return{properties:{temperature:S(t=>wd(t)===0?-2:-10),windChill:S(t=>wd(t)===0?null:-20),windGust:S(t=>wd(t)===0?16.09:64.36),snowfallAmount:S(t=>wd(t)===6&&buff?50.8:0,6,96)}}};
http.createServer((q,r)=>{const u=decodeURIComponent(q.url);if(u.startsWith('/mode/')){mode=u.slice(6);return r.end('ok')}if(u==='/hits'){const h=hits;hits=[];return r.end(JSON.stringify(h))}hits.push(u);const j=o=>r.end(typeof o==='string'?o:JSON.stringify(o));
if(mode==='down'||(mode==='nws'&&u.startsWith('/nws'))||(mode==='stations'&&!u.startsWith('/nws'))){r.statusCode=503;return r.end('no')}if(mode==='html')return r.end('<html>');
let m;if(m=/^\/nws\/points\/(.+)/.exec(u))return j({properties:{forecastGridData:mode==='evil'?'http://localhost:4040/x':`http://localhost:4060/nws/grid/${m[1]}`}});
if(m=/^\/nws\/grid\/(.+)/.exec(u))return j(grid(m[1]));
if(m=/^\/nws\/alerts\/active\?point=(.+)/.exec(u))return j({features:m[1].startsWith('40.537')?[{properties:{event:'Winter Storm Warning'}}]:[]});
if(u.startsWith('/snotel')){const at=h=>new Date(Date.now()-h*H-7*H).toISOString().slice(0,13).replace('T',' ')+':00';const s=(id,a,b,age=1)=>({stationTriplet:id,data:[{values:[{date:at(24+age),value:a},{date:at(age),value:b},{date:at(0),value:null}]}]});return j([s('825:CO:SNTL',40,46),s('709:CO:SNTL',24,23),s('467:CO:SNTL',20,20,30)])}
if(u.startsWith('/meteo'))return j(Array.from({length:5},(_,i)=>({daily:{snowfall_sum:[9,9,9,9,9,1,1,1,1,i]}})));r.statusCode=404;r.end()}).listen(4060);
