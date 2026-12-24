const https=require('https'),fs=require('fs'),S=__dirname;const got=[];
https.createServer({key:fs.readFileSync(S+'/tls.key'),cert:fs.readFileSync(S+'/tls.pem')},(q,r)=>{const b=[];q.on('data',c=>b.push(c));q.on('end',()=>{if(q.url==='/got'){return r.end(JSON.stringify(got))}
if(q.url==='/gone'){r.statusCode=410;return r.end()} got.push({h:q.headers,b:Buffer.concat(b).toString('base64')});r.statusCode=201;r.end()})}).listen(4040);
