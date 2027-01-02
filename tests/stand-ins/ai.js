const http = require('http');
const fs = require('fs');
const out = {
  title: "Club Website launch plan and vision",
  summary: "Planning notes for the new club website: costs, pages, survey, and follow-ups with Nora, Omar and Felix.",
  area: "work",
  tags: ["website", "plan"],
  projects: [
    { name: "Club Website", isNew: true, area: "work", description: "The new club website" },
    { name: "Matches / events", isNew: true, area: "work", description: "Matches and open days" },
    { name: "Notes app", isNew: true, area: "personal", description: "Building this notes app" }
  ],
  items: [
    { type: "action", text: "Draft Omar one-sheeter on the plan for the new website", project: "Club Website", person: "Omar", due: "2027-01-08", priority: "high", sourceQuote: "Omar one sheeter" },
    { type: "action", text: "Build a value model: members, visits and fees", project: "Club Website", person: null, due: null, priority: "high", sourceQuote: "Calculate the value this would bring" },
    { type: "action", text: "Define the pages the first version needs", project: "Club Website", person: null, due: null, priority: "high", sourceQuote: "What does ready mean" },
    { type: "follow_up", text: "Ask Felix if he's interested in the booking project next year", project: "Club Website", person: "Felix", due: null, priority: "medium", sourceQuote: "Felix to see if he is interested" },
    { type: "follow_up", text: "Confirm with Nora what 'services' means and the timeline", project: "Club Website", person: "Nora", due: "2026-12-19", priority: "high", sourceQuote: "What does services mean" },
    { type: "follow_up", text: "Meet Ines's team in Jan about the price list", project: "Club Website", person: "Ines", due: null, priority: "medium", sourceQuote: "Chatted to Ines" },
    { type: "action", text: "Send short survey to members and coaches", project: "Club Website", person: null, due: null, priority: "medium", sourceQuote: "Send a survey" },
    { type: "idea", text: "Second-hand kit market for members", project: "Club Website", person: null, due: null, priority: "low", sourceQuote: "kit market" },
    { type: "idea", text: "Chat helper for new members", project: "Club Website", person: null, due: null, priority: "low", sourceQuote: "chat helper" },
    { type: "decision", text: "Name it 'Club Website' everywhere", project: "Club Website", person: "Nora", due: null, priority: "medium", sourceQuote: "Name it Club Api everywhere" },
    { type: "question", text: "Who looks after the website long term?", project: "Club Website", person: null, due: null, priority: "high", sourceQuote: "who looks after it" },
    { type: "action", text: "Roll out API key rotation", project: "Matches / events", person: null, due: null, priority: "medium", sourceQuote: "Api key rotation rollout" },
    { type: "action", text: "Rotate the API keys and tokens that were pasted in notes", project: "Notes app", person: null, due: "2026-12-18", priority: "high", sourceQuote: "API Key" }
  ],
  suggestions: [
    { kind: "calendar_event", title: "Sync with Nora: services and timeline", details: "Agenda: what 'services' means, pages, dates.", date: "2026-12-19", time: "10:00", durationMinutes: 30, to: null },
    { kind: "email_draft", title: "Booking project next year?", details: "Hi Felix,\n\nWould you be interested in leading the booking project next year.\n\nThanks,\nSean", date: null, time: null, durationMinutes: null, to: "Felix" }
  ]
};
let lastBody = null;
http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    if (/This is called Read image/.test(JSON.stringify(j.system||''))) {
      fs.appendFileSync(__dirname+'/image-calls','x'); fs.writeFileSync(__dirname+'/image-request.json',JSON.stringify(j));
      const f=__dirname+'/image.json', text=fs.existsSync(f)?fs.readFileSync(f,'utf8'):'{"text":""}';
      return setTimeout(()=>{ if (text==='fail') { res.writeHead(400,{'content-type':'application/json'}); return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"boom"}}'); }
      res.writeHead(200,{'content-type':'text/event-stream'}); const ev=(t,d)=>res.write('event: '+t+'\ndata: '+JSON.stringify({type:t,...d})+'\n\n');
      ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}}); ev('content_block_start',{index:0,content_block:{type:'text',text:''}}); ev('content_block_delta',{index:0,delta:{type:'text_delta',text}}); ev('content_block_stop',{index:0}); ev('message_delta',{delta:{stop_reason:'end_turn'},usage:{output_tokens:20}}); ev('message_stop',{}); res.end(); },700);
    }
    if (/This is called My week/.test(JSON.stringify(j.system||''))) {
      fs.appendFileSync(__dirname+'/week-calls','x'); fs.writeFileSync(__dirname+'/week-request.json',JSON.stringify(j));
      const wf=__dirname+'/week.json', text=fs.existsSync(wf)?fs.readFileSync(wf,'utf8'):'{"slots":[]}';
      if (text==='fail') { res.writeHead(400,{'content-type':'application/json'}); return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"boom"}}'); }
      res.writeHead(200,{'content-type':'text/event-stream'}); const ev=(t,d)=>res.write('event: '+t+'\ndata: '+JSON.stringify({type:t,...d})+'\n\n');
      ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}}); ev('content_block_start',{index:0,content_block:{type:'text',text:''}}); ev('content_block_delta',{index:0,delta:{type:'text_delta',text}}); ev('content_block_stop',{index:0}); ev('message_delta',{delta:{stop_reason:'end_turn'},usage:{output_tokens:20}}); ev('message_stop',{}); return res.end();
    }
    if (/This is called Heads up/.test(JSON.stringify(j.system||''))) {
      fs.appendFileSync(__dirname+'/heads-calls','x'); fs.writeFileSync(__dirname+'/heads-request.json',JSON.stringify(j));
      const hf=__dirname+'/heads.json'; let r={heads:[],open:[],learned:[]}; if(fs.existsSync(hf)){ if(fs.readFileSync(hf,'utf8')==='fail'){res.writeHead(400,{'content-type':'application/json'});return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"boom"}}')} r={open:[],...JSON.parse(fs.readFileSync(hf))};r.open=r.open.map(o=>({...o,id:(JSON.stringify(j.messages).match(new RegExp('(h\\d+): since [^|]*'+o.id))||[])[1]||'h99'})); const txt=JSON.stringify(j.messages); r.heads=r.heads.map(h=>({todo:null,subject:null,body:null,date:null,time:null,minutes:null,...h,todo:h.todo?((([...txt.matchAll(/\\n(t\d+): (.*?)(?=\\n)/g)].find(m=>m[2].includes(h.todo)))||[])[1]||'t999'):null})); }
      res.writeHead(200,{'content-type':'text/event-stream'}); const ev=(t,d)=>res.write('event: '+t+'\ndata: '+JSON.stringify({type:t,...d})+'\n\n'); ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}}); ev('content_block_start',{index:0,content_block:{type:'text',text:''}}); ev('content_block_delta',{index:0,delta:{type:'text_delta',text:JSON.stringify(r)}}); ev('content_block_stop',{index:0}); ev('message_delta',{delta:{stop_reason:'end_turn'},usage:{output_tokens:20}}); ev('message_stop',{}); return res.end();
    }
    fs.writeFileSync(__dirname + '/last-request.json', JSON.stringify({ url: req.url, headers: req.headers, body: j }, null, 2));
    // Ask with Drive: the question says which tools to use, in order, e.g. "tools: [["search_files",{"query":"cabin"}]]".
    if (j.stream && j.tools && !(j.output_config||{}).format) {
      const qi = j.messages.findLastIndex(m => m.role === 'user' && typeof m.content === 'string'), plan = (j.messages[qi].content.match(/tools: (\[\[.*\]\])/)||[])[1], round = (j.messages.length - 1 - qi) / 2, step = plan && JSON.parse(plan)[round];
      if (plan) {
        res.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (t, d) => res.write('event: '+t+'\ndata: '+JSON.stringify({ type: t, ...d })+'\n\n');
        ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
        if (step) { ev('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 'tu'+round, name: step[0], input: {} } }); ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(step[1]) } }); }
        else { ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'The deposit is **$300**, due January 5.\n\n- It comes from the cabin contract.' } }); }
        ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: step ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 20 } }); ev('message_stop', {}); return res.end();
      }
    }
    if (j.stream && !(j.output_config||{}).format) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
      ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (const w of ["Focus today:\n", "- Confirm services and timeline with Nora (due tomorrow)\n", "- Draft Omar's Q1 one-sheeter\n", "- Rotate the leaked keys"]) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: w } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } });
      ev('message_stop', {});
      return res.end();
    }
    if (process.env.FAIL_FLAG && fs.existsSync(process.env.FAIL_FLAG)) { fs.appendFileSync(process.env.FAIL_FLAG,'x'); res.writeHead(400,{'content-type':'application/json'}); return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"boom"}}'); }
    fs.appendFileSync(__dirname+'/process-calls','x');
    let reply = { ...out, updates: [], items: out.items.map(i => ({ existing: null, ...i })) };
    const nx = __dirname + '/next.json';
    if (fs.existsSync(nx)) {
      const n = JSON.parse(fs.readFileSync(nx)); const txt = JSON.stringify(j.messages); const ref = t => { const m = [...txt.matchAll(/\\n(t\d+): (.*?)(?=\\n)/g)].find(m => m[2].includes(t)); return m ? m[1] : 't999'; };
      reply = { ...out, title: n.title || 'Quick update', projects: n.projects || [out.projects[0]], suggestions: n.suggestions || [], items: (n.items || []).map(i => ({ ...out.items[1], ...i, existing: i.existing ? ref(i.existing) : null })), updates: (n.updates || []).map(u => ({ date: null, sure: true, quote: 'as said', ...u, id: ref(u.id) })) };
    }
    reply.suggestions = reply.suggestions.map(x => ({ location: null, to: null, ...x }));
    if (j.stream) { res.writeHead(200,{'content-type':'text/event-stream'}); const ev=(t,d)=>res.write('event: '+t+'\ndata: '+JSON.stringify({type:t,...d})+'\n\n'); ev('message_start',{message:{id:'m',type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}}); ev('content_block_start',{index:0,content_block:{type:'text',text:''}}); ev('content_block_delta',{index:0,delta:{type:'text_delta',text:JSON.stringify(reply)}}); ev('content_block_stop',{index:0}); ev('message_delta',{delta:{stop_reason:'end_turn'},usage:{output_tokens:20}}); ev('message_stop',{}); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg_2', type: 'message', role: 'assistant', model: j.model, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }));
  });
}).listen(4010, () => console.log('mock on 4010'));
