// OpenAI-Codex_acceptance: real built UI with a deterministic loopback backend.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('frontend/dist');
const root = process.env.MMDL_SPEECH_ROOT;
const peers = new Set();
let download, sequence = 0;
const json = (res, value) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(value));
};
function send(event) {
  for (const res of peers) res.write('data: ' + JSON.stringify({...event, operation_id: download.id}) + '\n\n');
}
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
const observations = new Set(['toast-region','toast-done','toast-request','toast-cancelled','tab-start','focus-stop']);
// Only transmit fixed labels. Observe the existing toast container before any
// terminal command is sent, so a transient toast cannot disappear unobserved.
function observeApp() {
  const signal = id => { void fetch('/fixture/observation/'+id,{method:'POST'}); };
  const find = () => {
    const region = document.querySelector('#app [role="status"][aria-relevant="additions"]');
    if (!region) { setTimeout(find,200); return; }
    signal('toast-region');
    // OpenAI-Codex_toast_acceptance: each label requires one complete toast.
    const toastSignals = new Map([
      ['Completed 1 of 1 items.', 'toast-done'],
      ['Stop requested. The current item may need time to finish.', 'toast-request'],
      ['Stopped: 0 completed, 0 failed, 1 skipped (of 1).', 'toast-cancelled'],
    ]);
    new MutationObserver(() => {
      for (const toast of region.children) {
        if (toast.tagName !== 'DIV') continue;
        const label = toastSignals.get(toast.textContent.trim());
        if (label) signal(label);
      }
    }).observe(region,{childList:true,subtree:true,characterData:true});
    const video=document.querySelector('#panel-video');
    video.addEventListener('keydown', e => {
      if(e.isTrusted && e.key==='Tab' && e.target.tagName==='BUTTON' &&
          e.target.getAttribute('aria-disabled')==='true' && e.target.textContent.includes('Start Download')) signal('tab-start');
    },true);
    video.addEventListener('focusin', e => {
      if(e.target.tagName==='BUTTON' && /\bStop\s*$/.test(e.target.textContent)) signal('focus-stop');
    },true);
  };
  find();
}
// Independent browser-to-screen-reader control, outside the application mount.
// It never changes app state, moves focus or sends any app announcement.
const ariaControl = '<div id="speech-control" role="status" aria-live="polite" aria-atomic="true"></div>' +
  '<script>async function checkSpeechControl(){' +
  'if(await (await fetch("/fixture/aria-control",{cache:"no-store"})).json())' +
  '{document.getElementById("speech-control").textContent="Amber garden beacon";}' +
  'else{setTimeout(checkSpeechControl,400);}}checkSpeechControl();(' + observeApp.toString() + ')();</script>';
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.headers.host !== '127.0.0.1:' + server.address().port) {
      res.writeHead(403).end(); return;
    }
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
      res.writeHead(403).end(); return;
    }
    if (url.pathname === '/fixture/aria-control') return json(res, fs.existsSync(path.join(root,'aria-control-request')));
    if (req.method === 'POST' && url.pathname.startsWith('/fixture/observation/')) {
      const label=url.pathname.slice('/fixture/observation/'.length);
      if (!observations.has(label)) { res.writeHead(400).end(); return; }
      fs.writeFileSync(path.join(root,label),'');
      res.writeHead(204).end(); return;
    }
    if (url.pathname === '/events') {
      res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      const connected = path.join(root,'events-connected');
      res.write('data: {"type":"heartbeat"}\n\n'); peers.add(res);
      fs.writeFileSync(connected,'');
      const heartbeat=setInterval(() => res.write('data: {"type":"heartbeat"}\n\n'),10000);
      res.on('close', () => {
        clearInterval(heartbeat); peers.delete(res);
        if (!peers.size) fs.rmSync(connected,{force:true});
      }); return;
    }
    if (url.pathname === '/api/formats') {
      fs.writeFileSync(path.join(root,'formats-requested'),'');
      return json(res, {video:['mp4'],audio:['mp3'],quality:['best'],browsers:['none'],video_encoders:['software'],hardware_video_formats:[]});
    }
    if (url.pathname === '/api/uploads/config') return json(res, {enabled:false,reason:'disabled'});
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 8192) throw Error(); }
      const input = JSON.parse(body);
      switch (url.pathname) {
        case '/api/operations':
          return json(res, {operation_id:'nvda-'+(++sequence),instance_id:'speech-test',command:'download',expires_in:120});
        case '/api/operations/release': return json(res, {released:true});
        case '/api/download':
          if (download || input.urls?.length !== 1 || input.urls[0] !== 'http://' + req.headers.host + '/sample.mp4') throw Error();
          download = {res, id:input.operation_id, url:input.urls[0], stopped:false};
          send({type:'item_start',index:1,total:1,url:download.url});
          fs.writeFileSync(path.join(root,'active-'+sequence),''); return;
        case '/api/stop':
          if (!download || input.operation_id !== download.id) throw Error();
          download.stopped = true;
          res.once('finish',()=>fs.writeFileSync(path.join(root,'reply-stop'),''));
          return json(res,{stopping:true});
        default: res.writeHead(404).end(); return;
      }
    }
    const file = path.resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(dist+path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile()) {
      res.writeHead(404).end(); return;
    }
    res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Content-Security-Policy',"connect-src 'self'");
    if (file === path.join(dist,'index.html')) {
      return res.end(fs.readFileSync(file,'utf8').replace('</body>',ariaControl+'</body>'));
    }
    fs.createReadStream(file).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
server.listen(0,'127.0.0.1',()=>fs.writeFileSync(path.join(root,'port'),String(server.address().port)));
const command = path.join(root,'command');
setInterval(()=>{
  if (!download || !fs.existsSync(command)) return;
  const op = fs.readFileSync(command,'utf8').trim(); fs.unlinkSync(command);
  if (['25','26','50','75'].includes(op)) {
    send({type:'progress',pct:Number(op),speed:'2 MiB/s',eta:'00:03'}); return;
  }
  const cancelled = op === 'cancel';
  if (!(op === 'success' || cancelled && download.stopped)) throw Error('Unexpected test transition');
  download.res.once('finish',()=>fs.writeFileSync(path.join(root,'reply-'+op),''));
  json(download.res,{results:cancelled?[]:[[download.url,true,'']],summary:{total:1,succeeded:Number(!cancelled),failed:0,skipped:Number(cancelled),cancelled}});
  download = undefined;
},80);
